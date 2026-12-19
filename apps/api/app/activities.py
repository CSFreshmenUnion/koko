from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import Connection, RowMapping, text

from app.access import Database, OrganizationId, UserId
from app.api_errors import MEMBER_ERRORS, ApiError, error_description
from app.tags import check_storable, unique_tags

router = APIRouter(prefix="/api/v1/activities", tags=["activities"], responses=MEMBER_ERRORS)
NOT_FOUND = {404: error_description("Activity not found", "NOT_FOUND", "活動が見つかりません。")}

ActivityStatus = Literal["open", "in_progress", "completed", "cancelled"]
TRANSITIONS = {"open": {"in_progress", "cancelled"}, "in_progress": {"completed", "cancelled"}}


def validate_tags(values: list[str]) -> list[str]:
    tags = unique_tags(values)
    if len(tags) > 3 or any(not 1 <= len(tag) <= 20 for tag in tags):
        raise ValueError("Use at most 3 tags of 1 to 20 characters")
    return tags


STORABLE = AfterValidator(check_storable)


class ActivityInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50), STORABLE]
    description: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000), STORABLE]
    capacity: int = Field(ge=2, le=100)
    durationMinutes: int = Field(ge=5, le=15)
    tags: Annotated[list[Annotated[str, STORABLE]], AfterValidator(validate_tags)] = Field(default_factory=list)


class StatusInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: ActivityStatus


class InvitationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    userIds: list[UUID] = Field(min_length=1, max_length=100)


class ParticipationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    joined: bool


class ActivityUser(BaseModel):
    id: UUID
    displayName: str
    avatarUrl: str | None


class ActivityMember(BaseModel):
    user: ActivityUser
    status: Literal["invited", "joined", "declined"]


class Activity(BaseModel):
    id: UUID
    creator: ActivityUser
    title: str
    description: str
    capacity: int
    durationMinutes: int
    tags: list[str]
    status: ActivityStatus
    startedAt: datetime | None
    members: list[ActivityMember]


ACTIVITY_SELECT = """
    SELECT a.id, a.title, a.description, a.capacity, a.duration_minutes AS "durationMinutes",
           a.status, a.started_at AS "startedAt",
           jsonb_build_object('id', c.user_id, 'displayName', c.display_name, 'avatarUrl', c.avatar_url) AS creator,
           ARRAY(
               SELECT t.name FROM activity_tags at JOIN tags t ON t.id = at.tag_id
               WHERE at.activity_id = a.id ORDER BY t.name
           ) AS tags,
           (
               SELECT jsonb_agg(
                   jsonb_build_object(
                       'user', jsonb_build_object(
                           'id', u.user_id, 'displayName', u.display_name, 'avatarUrl', u.avatar_url
                       ),
                       'status', m.status
                   ) ORDER BY u.user_id <> a.creator_id, m.joined_at NULLS LAST, u.user_id
               )
               FROM activity_members m JOIN organization_profiles u ON u.user_id = m.user_id AND u.organization_id = :org
               WHERE m.activity_id = a.id
           ) AS members
    FROM activities a JOIN organization_profiles c ON c.user_id = a.creator_id AND c.organization_id = :org
    WHERE a.organization_id = :org
"""


def find_activity(connection: Connection, organization_id: UUID, activity_id: UUID) -> Activity:
    row = connection.execute(
        text(ACTIVITY_SELECT + " AND a.id = :id"), {"org": organization_id, "id": activity_id}
    ).mappings().one_or_none()
    if row is None:
        raise ApiError(404, "NOT_FOUND", "活動が見つかりません。")
    return Activity.model_validate(row)


def lock_activity(connection: Connection, organization_id: UUID, activity_id: UUID) -> RowMapping:
    """Serialize changes to one activity until the transaction ends."""
    row = connection.execute(
        text("""
            SELECT creator_id, capacity, status FROM activities
            WHERE organization_id = :org AND id = :id FOR UPDATE
        """),
        {"org": organization_id, "id": activity_id},
    ).mappings().one_or_none()
    if row is None:
        raise ApiError(404, "NOT_FOUND", "活動が見つかりません。")
    return row


def require_active(activity: RowMapping) -> None:
    if activity["status"] not in ("open", "in_progress"):
        raise ApiError(409, "INVALID_STATE", "終了した活動は変更できません。")


def find_member_status(connection: Connection, activity_id: UUID, user_id: UUID) -> str | None:
    return connection.execute(
        text("SELECT status FROM activity_members WHERE activity_id = :id AND user_id = :user"),
        {"id": activity_id, "user": user_id},
    ).scalar_one_or_none()


def save_tags(connection: Connection, activity_id: UUID, tags: list[str]) -> None:
    # A fixed order prevents deadlocks between requests that register the same new tags.
    for tag in sorted(tags, key=str.lower):
        connection.execute(text("INSERT INTO tags (name) VALUES (:name) ON CONFLICT DO NOTHING"), {"name": tag})
        connection.execute(
            text("""
                INSERT INTO activity_tags (activity_id, tag_id)
                SELECT :id, id FROM tags WHERE lower(name) = lower(:name)
                ON CONFLICT DO NOTHING
            """),
            {"id": activity_id, "name": tag},
        )


def save_joined(connection: Connection, organization_id: UUID, activity_id: UUID, user_id: UUID) -> None:
    connection.execute(
        text("""
            INSERT INTO activity_members (organization_id, activity_id, user_id, status, joined_at)
            VALUES (:org, :id, :user, 'joined', now())
            ON CONFLICT (activity_id, user_id) DO UPDATE SET status = 'joined', joined_at = now()
        """),
        {"org": organization_id, "id": activity_id, "user": user_id},
    )


@router.post("", status_code=201)
def create_activity(
    payload: ActivityInput, user_id: UserId, organization_id: OrganizationId, connection: Database
) -> Activity:
    activity_id = connection.execute(
        text("""
            INSERT INTO activities (organization_id, creator_id, title, description, capacity, duration_minutes)
            VALUES (:org, :creator, :title, :description, :capacity, :duration) RETURNING id
        """),
        {
            "org": organization_id, "creator": user_id, "title": payload.title,
            "description": payload.description, "capacity": payload.capacity, "duration": payload.durationMinutes,
        },
    ).scalar_one()
    save_joined(connection, organization_id, activity_id, user_id)
    save_tags(connection, activity_id, payload.tags)
    return find_activity(connection, organization_id, activity_id)


@router.get("")
def list_activities(
    organization_id: OrganizationId, connection: Database, status: ActivityStatus | None = None
) -> list[Activity]:
    status_clause = "" if status is None else "AND a.status = :status"
    rows = connection.execute(
        text(ACTIVITY_SELECT + f" {status_clause} ORDER BY a.created_at DESC, a.id DESC"),
        {"org": organization_id, "status": status},
    ).mappings()
    return [Activity.model_validate(row) for row in rows]


@router.get("/{activity_id}", responses=NOT_FOUND)
def get_activity(activity_id: UUID, organization_id: OrganizationId, connection: Database) -> Activity:
    return find_activity(connection, organization_id, activity_id)


@router.patch(
    "/{activity_id}",
    responses={
        **NOT_FOUND,
        403: error_description(
            "Not an organization member (NOT_MEMBER) or not the creator (FORBIDDEN)",
            "FORBIDDEN", "作成者だけが状態を変更できます。",
        ),
        409: error_description("Invalid transition", "INVALID_STATE", "この状態には変更できません。"),
    },
)
def change_status(
    activity_id: UUID, payload: StatusInput, user_id: UserId, organization_id: OrganizationId, connection: Database
) -> Activity:
    activity = lock_activity(connection, organization_id, activity_id)
    if activity["creator_id"] != user_id:
        raise ApiError(403, "FORBIDDEN", "作成者だけが状態を変更できます。")
    if payload.status not in TRANSITIONS.get(activity["status"], set()):
        raise ApiError(409, "INVALID_STATE", "この状態には変更できません。")
    started_at = ", started_at = now()" if payload.status == "in_progress" else ""
    connection.execute(
        text(f"UPDATE activities SET status = :status{started_at} WHERE id = :id"),
        {"status": payload.status, "id": activity_id},
    )
    return find_activity(connection, organization_id, activity_id)


@router.post(
    "/{activity_id}/invitations",
    status_code=200,
    responses={
        403: error_description(
            "Not an organization member (NOT_MEMBER) or not a participant (FORBIDDEN)",
            "FORBIDDEN", "参加者だけが招待できます。",
        ),
        404: error_description("Activity or invited member not found", "NOT_FOUND", "メンバーが見つかりません。"),
        409: error_description("Activity has ended", "INVALID_STATE", "終了した活動は変更できません。"),
    },
)
def invite_members(
    activity_id: UUID, payload: InvitationInput, user_id: UserId, organization_id: OrganizationId, connection: Database
) -> Activity:
    activity = lock_activity(connection, organization_id, activity_id)
    if find_member_status(connection, activity_id, user_id) != "joined":
        raise ApiError(403, "FORBIDDEN", "参加者だけが招待できます。")
    require_active(activity)

    invited = set(payload.userIds)
    found = connection.execute(
        text("""
            SELECT m.user_id FROM memberships m
            JOIN organization_profiles p ON p.organization_id = m.organization_id AND p.user_id = m.user_id
            WHERE m.organization_id = :org AND m.status = 'active' AND p.visibility = 'org'
              AND m.user_id = ANY(:users)
            ORDER BY m.user_id FOR SHARE OF m
        """),
        {"org": organization_id, "users": list(invited)},
    ).scalars().all()
    if len(found) != len(invited):
        raise ApiError(404, "NOT_FOUND", "メンバーが見つかりません。")
    connection.execute(
        text("""
            INSERT INTO activity_members (organization_id, activity_id, user_id, status)
            SELECT :org, :id, unnest(CAST(:users AS uuid[])), 'invited'
            ON CONFLICT (activity_id, user_id) DO UPDATE SET status = 'invited'
            WHERE activity_members.status = 'declined'
        """),
        {"org": organization_id, "id": activity_id, "users": found},
    )
    return find_activity(connection, organization_id, activity_id)


@router.put(
    "/{activity_id}/participation",
    responses={
        **NOT_FOUND,
        409: error_description(
            "Capacity reached (ACTIVITY_FULL), or the activity or member state does not allow it (INVALID_STATE)",
            "ACTIVITY_FULL", "定員に達しています。",
        ),
    },
)
def change_participation(
    activity_id: UUID, payload: ParticipationInput, user_id: UserId, organization_id: OrganizationId,
    connection: Database,
) -> Activity:
    activity = lock_activity(connection, organization_id, activity_id)
    require_active(activity)
    member_status = find_member_status(connection, activity_id, user_id)

    if payload.joined and member_status != "joined":
        joined_count = connection.execute(
            text("SELECT count(*) FROM activity_members WHERE activity_id = :id AND status = 'joined'"),
            {"id": activity_id},
        ).scalar_one()
        if joined_count >= activity["capacity"]:
            raise ApiError(409, "ACTIVITY_FULL", "定員に達しています。")
        save_joined(connection, organization_id, activity_id, user_id)
    elif not payload.joined:
        if activity["creator_id"] == user_id:
            raise ApiError(409, "INVALID_STATE", "作成者は辞退できません。活動を中止してください。")
        if member_status is None:
            raise ApiError(409, "INVALID_STATE", "招待も参加もしていない活動は辞退できません。")
        connection.execute(
            text("""
                UPDATE activity_members SET status = 'declined', joined_at = NULL
                WHERE activity_id = :id AND user_id = :user
            """),
            {"id": activity_id, "user": user_id},
        )
    return find_activity(connection, organization_id, activity_id)
