from hashlib import sha256
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel, StringConstraints
from sqlalchemy import Connection, Engine, text

from app.api_errors import AUTH_ERRORS, VALIDATION_ERRORS, error_description
from app.auth import get_authenticated_user_id
from app.db import get_db_engine

router = APIRouter(prefix="/api/v1", responses=AUTH_ERRORS)


class OrganizationSummary(BaseModel):
    id: UUID
    name: str


class ProfileTag(BaseModel):
    name: str
    kind: Literal["hobby", "interest", "skill", "learning"]
    visibility: Literal["org", "private"]


class Me(BaseModel):
    id: UUID
    displayName: str
    avatarUrl: str | None
    bio: str
    tags: list[ProfileTag]
    organization: OrganizationSummary | None
    profileCompleted: bool


def ensure_user(connection: Connection, user_id: UUID) -> None:
    connection.execute(
            text("INSERT INTO users (id, display_name) VALUES (:id, :name) ON CONFLICT (id) DO NOTHING"),
            {"id": user_id, "name": "メンバー"},
    )


def read_me(connection: Connection, user_id: UUID) -> Me:
    row = connection.execute(
            text("""
                SELECT u.display_name, u.avatar_url, u.bio, u.profile_completed,
                       o.id AS organization_id, o.name AS organization_name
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
        tags=[],
        organization=organization,
        profileCompleted=row["profile_completed"],
    )


@router.get("/me")
def get_me(
    user_id: Annotated[UUID, Depends(get_authenticated_user_id)],
    engine: Annotated[Engine, Depends(get_db_engine)],
) -> Me:
    with engine.begin() as connection:
        ensure_user(connection, user_id)
        return read_me(connection, user_id)


class JoinOrganizationRequest(BaseModel):
    inviteCode: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class InitialProfileRequest(BaseModel):
    displayName: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30)]


@router.patch(
    "/me",
    response_model=Me,
    responses={
        **VALIDATION_ERRORS,
        403: error_description("Organization membership required", "NOT_MEMBER", "団体に参加してください。"),
    },
)
def complete_profile(
    payload: InitialProfileRequest,
    user_id: Annotated[UUID, Depends(get_authenticated_user_id)],
    engine: Annotated[Engine, Depends(get_db_engine)],
) -> Me | JSONResponse:
    with engine.begin() as connection:
        membership = connection.execute(
            text("SELECT organization_id FROM memberships WHERE user_id = :id AND status = 'active' FOR SHARE"),
            {"id": user_id},
        ).scalar_one_or_none()
        if membership is None:
            return JSONResponse(
                status_code=403,
                content={"error": {"code": "NOT_MEMBER", "message": "団体に参加してください。"}},
            )
        connection.execute(
            text("UPDATE users SET display_name = :name, profile_completed = true WHERE id = :id"),
            {"id": user_id, "name": payload.displayName},
        )
        return read_me(connection, user_id)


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
    code_hash = sha256(payload.inviteCode.casefold().encode("utf-8")).hexdigest()
    with engine.begin() as connection:
        ensure_user(connection, user_id)
        retry_after = record_invite_attempt(connection, user_id)
        if retry_after is not None:
            return JSONResponse(
                status_code=429,
                headers={"Retry-After": str(retry_after)},
                content={"error": {"code": "RATE_LIMITED", "message": "時間をおいて再試行してください。"}},
            )

        organization_id = connection.execute(
            text("SELECT id FROM organizations WHERE invite_code_hash = :hash"),
            {"hash": code_hash},
        ).scalar_one_or_none()
        if organization_id is None:
            return JSONResponse(
                status_code=404,
                content={"error": {"code": "INVALID_INVITE_CODE", "message": "招待コードが無効です。"}},
            )

        joined = connection.execute(
            text("""
                INSERT INTO memberships (organization_id, user_id)
                VALUES (:organization_id, :user_id)
                ON CONFLICT (user_id) DO NOTHING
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
