from typing import Annotated, Literal, Self, get_args
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sqlalchemy import Connection, Engine, text

from app.access import Database, OrganizationId, UserId, resolve_organization, request_organization
from app.api_errors import ApiError, AUTH_ERRORS, MEMBER_ERRORS, VALIDATION_ERRORS, error_description
from app.auth import get_authenticated_user_id
from app.db import apply_request_timeouts, get_db_engine
from app.invitations import hash_invite_code
from app.tags import check_storable, normalize_tag, unique_tags

router = APIRouter(prefix="/api/v1", responses=AUTH_ERRORS)

TagKind = Literal["hobby", "interest", "skill", "learning"]
Visibility = Literal["org", "private"]
MAX_TAGS = 30


class OrganizationSummary(BaseModel):
    id: UUID
    name: str


class ProfileTag(BaseModel):
    name: str
    kind: TagKind
    visibility: Visibility


class Me(BaseModel):
    id: UUID
    displayName: str
    avatarUrl: str | None
    bio: str
    tags: list[ProfileTag]
    visibility: Visibility
    organization: OrganizationSummary | None
    profileCompleted: bool


def ensure_user(connection: Connection, user_id: UUID) -> None:
    connection.execute(
            text("INSERT INTO users (id, display_name) VALUES (:id, :name) ON CONFLICT (id) DO NOTHING"),
            {"id": user_id, "name": "メンバー"},
    )


def read_me(connection: Connection, user_id: UUID, organization_id: UUID | None = None) -> Me:
    if organization_id is None:
        memberships = connection.execute(text("SELECT organization_id FROM memberships WHERE user_id=:id AND status='active'"), {"id":user_id}).scalars().all()
        if len(memberships)>1:
            raise ApiError(409,"ORGANIZATION_REQUIRED","団体を選択してください。")
        organization_id = memberships[0] if memberships else None
    if organization_id is not None:
        return read_org_me(connection,user_id,organization_id)

    row = connection.execute(
            text("""
                SELECT u.display_name, u.avatar_url, u.bio, u.visibility, u.profile_completed,
                       o.id AS organization_id, o.name AS organization_name,
                       COALESCE((
                           SELECT jsonb_agg(
                               jsonb_build_object('name', t.name, 'kind', ut.kind, 'visibility', ut.visibility)
                               ORDER BY ut.kind, t.name)
                           FROM user_tags ut JOIN tags t ON t.id = ut.tag_id
                           WHERE ut.organization_id = m.organization_id AND ut.user_id = u.id
                       ), '[]') AS tags
                FROM users AS u
                LEFT JOIN memberships AS m ON m.user_id = u.id AND m.status = 'active'
                LEFT JOIN organizations AS o ON o.id = m.organization_id
                WHERE u.id = :id
            """),
            {"id": user_id},
    ).mappings().one()

    organization = None
    if row["organization_id"] is not None:
        organization = OrganizationSummary(id=row["organization_id"], name=row["organization_name"])
    return Me(
        id=user_id,
        displayName=row["display_name"],
        avatarUrl=row["avatar_url"],
        bio=row["bio"],
        tags=row["tags"],
        visibility=row["visibility"],
        organization=organization,
        profileCompleted=row["profile_completed"],
    )


@router.get("/me")
def get_me(
    user_id: Annotated[UUID, Depends(get_authenticated_user_id)],
    engine: Annotated[Engine, Depends(get_db_engine)],
    request: Request,
) -> Me:
    with engine.begin() as connection:
        apply_request_timeouts(connection)
        ensure_user(connection, user_id)
        explicit=request_organization(request)
        if explicit is not None:
            resolve_organization(connection,user_id,explicit)
        return read_me(connection, user_id, explicit)


class JoinOrganizationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    inviteCode: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1), AfterValidator(check_storable)
    ]


def validate_tag_name(value: str) -> str:
    name = normalize_tag(check_storable(value))
    if not 1 <= len(name) <= 20:
        raise ValueError("tag name must have 1 to 20 characters")
    return name


class TagInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: Annotated[str, AfterValidator(validate_tag_name), Field(description="NFKCで正規化後に1〜20字")]
    kind: TagKind
    visibility: Visibility = "org"


def limit_tags(tags: list[TagInput]) -> list[TagInput]:
    count = sum(len(unique_tags(tag.name for tag in tags if tag.kind == kind)) for kind in get_args(TagKind))
    if count > MAX_TAGS:
        raise ValueError("too many tags")
    return tags


class ProfileUpdate(BaseModel):
    """Omitted fields stay None and keep their stored value; an explicit null is invalid."""

    model_config = ConfigDict(extra="forbid", json_schema_extra={"minProperties": 1})
    displayName: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30), AfterValidator(check_storable)
    ] = Field(default_factory=lambda: None)
    bio: Annotated[
        str, StringConstraints(strip_whitespace=True, max_length=500), AfterValidator(check_storable)
    ] = Field(default_factory=lambda: None)
    tags: Annotated[list[TagInput], AfterValidator(limit_tags)] = Field(
        default_factory=lambda: None, description="指定時は全置換。同じ種類の重複をまとめて最大30件"
    )
    visibility: Visibility = Field(default_factory=lambda: None)

    @model_validator(mode="after")
    def require_a_field(self) -> Self:
        if not self.model_fields_set:
            raise ValueError("at least one field is required")
        return self


def replace_tags(connection: Connection, organization_id: UUID, user_id: UUID, tags: list[TagInput]) -> None:
    """Replace a member's tags. The caller must hold the lock on the user's row."""
    # A fixed insertion order prevents deadlocks between members registering the same new tags.
    connection.execute(
        text("""
            INSERT INTO tags (name)
            SELECT name FROM unnest(CAST(:names AS text[])) AS name ORDER BY lower(name) COLLATE "C"
            ON CONFLICT DO NOTHING
        """),
        {"names": unique_tags(tag.name for tag in tags)},
    )
    connection.execute(
        text("DELETE FROM user_tags WHERE organization_id = :org AND user_id = :id"),
        {"org": organization_id, "id": user_id},
    )
    # max() keeps a duplicated tag private when either copy is private.
    connection.execute(
        text("""
            INSERT INTO user_tags (organization_id, user_id, tag_id, kind, visibility)
            SELECT :org, :id, t.id, input.kind, max(input.visibility COLLATE "C")
            FROM unnest(CAST(:names AS text[]), CAST(:kinds AS text[]), CAST(:visibilities AS text[]))
                AS input (name, kind, visibility)
            JOIN tags t ON lower(t.name) = lower(input.name)
            GROUP BY t.id, input.kind
        """),
        {
            "org": organization_id,
            "id": user_id,
            "names": [tag.name for tag in tags],
            "kinds": [tag.kind for tag in tags],
            "visibilities": [tag.visibility for tag in tags],
        },
    )


@router.patch("/me", responses=MEMBER_ERRORS)
def update_profile(
    payload: ProfileUpdate, user_id: UserId, organization_id: OrganizationId, connection: Database
) -> Me:
    connection.execute(
        text("""
            UPDATE organization_profiles
            SET display_name = COALESCE(CAST(:name AS text), display_name),
                bio = COALESCE(CAST(:bio AS text), bio),
                visibility = COALESCE(CAST(:visibility AS text), visibility),
                profile_completed = profile_completed OR CAST(:name AS text) IS NOT NULL,
                updated_at = now()
            WHERE user_id = :id AND organization_id = :org
        """),
        {"org": organization_id, "id": user_id, "name": payload.displayName, "bio": payload.bio, "visibility": payload.visibility},
    )
    if payload.tags is not None:
        replace_tags(connection, organization_id, user_id, payload.tags)
    return read_me(connection, user_id, organization_id)


def record_invite_attempt(connection: Connection, user_id: UUID) -> int | None:
    """Return seconds until retry when the current minute's limit is reached."""
    return connection.execute(
        text("""
            WITH attempt AS (
                INSERT INTO invite_attempts (user_id, window_start, attempts)
                VALUES (:id, date_trunc('minute', statement_timestamp()), 1)
                ON CONFLICT (user_id) DO UPDATE
                SET window_start = EXCLUDED.window_start,
                    attempts = CASE
                        WHEN invite_attempts.window_start = EXCLUDED.window_start
                        THEN invite_attempts.attempts + 1 ELSE 1 END
                WHERE invite_attempts.window_start < EXCLUDED.window_start
                   OR (invite_attempts.window_start = EXCLUDED.window_start
                       AND invite_attempts.attempts < 10)
                RETURNING user_id
            )
            SELECT CEIL(EXTRACT(EPOCH FROM
                date_trunc('minute', statement_timestamp()) + INTERVAL '1 minute'
                - statement_timestamp()))::integer
            WHERE NOT EXISTS (SELECT 1 FROM attempt)
        """),
        {"id": user_id},
    ).scalar_one_or_none()


@router.post(
    "/organizations/join",
    response_model=Me,
    responses={
        **VALIDATION_ERRORS,
        404: error_description("Invalid invite code", "INVALID_INVITE_CODE", "招待コードが無効です。"),
        409: error_description("Already joined", "ALREADY_JOINED", "団体への参加記録があります。"),
        429: {
            **error_description("Too many attempts", "RATE_LIMITED", "時間をおいて再試行してください。"),
            "headers": {"Retry-After": {"schema": {"type": "integer"}, "description": "Seconds until retry"}},
        },
    },
)
def join_organization(
    payload: JoinOrganizationRequest,
    user_id: Annotated[UUID, Depends(get_authenticated_user_id)],
    engine: Annotated[Engine, Depends(get_db_engine)],
) -> Me | JSONResponse:
    code_hash = hash_invite_code(payload.inviteCode)
    with engine.begin() as connection:
        apply_request_timeouts(connection)
        ensure_user(connection, user_id)
        connection.execute(text("SELECT id FROM users WHERE id=:id FOR UPDATE"), {"id": user_id})
        retry_after = record_invite_attempt(connection, user_id)
        if retry_after is not None:
            return JSONResponse(
                status_code=429,
                headers={"Retry-After": str(retry_after)},
                content={"error": {"code": "RATE_LIMITED", "message": "時間をおいて再試行してください。"}},
            )

        organization_id = connection.execute(
            text("SELECT id FROM organizations WHERE invite_code_hash = :hash FOR SHARE"),
            {"hash": code_hash},
        ).scalar_one_or_none()
        if organization_id is None:
            return JSONResponse(
                status_code=404,
                content={"error": {"code": "INVALID_INVITE_CODE", "message": "招待コードが無効です。"}},
            )

        if connection.execute(text("SELECT 1 FROM memberships WHERE user_id=:id LIMIT 1"), {"id":user_id}).first():
            return JSONResponse(status_code=409,content={"error":{"code":"ALREADY_JOINED","message":"団体への参加記録があります。"}})
        joined = connection.execute(
            text("""
                INSERT INTO memberships (organization_id, user_id)
                VALUES (:organization_id, :user_id)
                ON CONFLICT (organization_id,user_id) DO NOTHING
                RETURNING user_id
            """),
            {"organization_id": organization_id, "user_id": user_id},
        ).scalar_one_or_none()
        if joined is None:
            return JSONResponse(
                status_code=409,
                content={"error": {"code": "ALREADY_JOINED", "message": "団体への参加記録があります。"}},
            )
        return read_me(connection, user_id)


def read_org_me(connection: Connection, user_id: UUID, organization_id: UUID) -> Me:
    row=connection.execute(text("""
        SELECT p.user_id AS id,p.display_name AS "displayName",p.avatar_url AS "avatarUrl",p.bio,p.visibility,
               p.profile_completed AS "profileCompleted",jsonb_build_object('id',o.id,'name',o.name) AS organization,
               COALESCE((SELECT jsonb_agg(jsonb_build_object('name',t.name,'kind',ut.kind,'visibility',ut.visibility) ORDER BY ut.kind,t.name)
                 FROM user_tags ut JOIN tags t ON t.id=ut.tag_id WHERE ut.organization_id=p.organization_id AND ut.user_id=p.user_id),'[]') AS tags
        FROM organization_profiles p JOIN organizations o ON o.id=p.organization_id
        WHERE p.organization_id=:org AND p.user_id=:id
    """),{"org":organization_id,"id":user_id}).mappings().one()
    return Me.model_validate(row)
