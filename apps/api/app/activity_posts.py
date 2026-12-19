from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import AfterValidator, BaseModel, ConfigDict, StringConstraints
from sqlalchemy import Connection, text

from app.access import Database, OrganizationId, UserId
from app.api_errors import MEMBER_ERRORS, ApiError, ErrorResponse, error_description
from app.posts import Author
from app.tags import check_storable

router = APIRouter(prefix="/api/v1/activities", tags=["activity-posts"], responses=MEMBER_ERRORS)
ACTIVITY_ERRORS = {
    403: {
        "model": ErrorResponse,
        "description": "Organization membership or participation required",
        "content": {"application/json": {"examples": {
            code: {"value": {"error": {"code": code, "message": message}}}
            for code, message in (
                ("NOT_MEMBER", "団体に参加してください。"),
                ("NOT_PARTICIPANT", "この活動の参加者ではありません。"),
            )
        }}},
    },
    404: error_description("Activity not found", "NOT_FOUND", "活動が見つかりません。"),
}
INVALID_STATE = {409: error_description("Activity is closed", "INVALID_STATE", "終了した活動には投稿できません。")}

PostKind = Literal["result", "question", "impression"]
# PostgreSQL text cannot contain NUL.
Content = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=2000, pattern=r"^[^\x00]*$"),
    AfterValidator(check_storable),
]


class ActivityPostInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: PostKind
    content: Content


class ActivityPost(BaseModel):
    id: UUID
    author: Author
    kind: PostKind
    content: str
    createdAt: datetime


POST_COLUMNS = """
    SELECT p.id, p.kind, p.content, p.created_at AS "createdAt",
           jsonb_build_object('id', u.user_id, 'displayName', u.display_name, 'avatarUrl', u.avatar_url) AS author
"""


def read_status(connection: Connection, organization_id: UUID, activity_id: UUID, lock: str = "") -> str:
    status = connection.execute(
        text(f"SELECT status FROM activities WHERE organization_id = :org AND id = :id {lock}"),
        {"org": organization_id, "id": activity_id},
    ).scalar_one_or_none()
    if status is None:
        raise ApiError(404, "NOT_FOUND", "活動が見つかりません。")
    return status


def require_participant(connection: Connection, activity_id: UUID, user_id: UUID) -> None:
    participates = connection.execute(
        text("""
            SELECT EXISTS (SELECT 1 FROM activities WHERE id = :activity AND creator_id = :user)
                OR EXISTS (SELECT 1 FROM activity_members
                           WHERE activity_id = :activity AND user_id = :user AND status = 'joined')
        """),
        {"activity": activity_id, "user": user_id},
    ).scalar_one()
    if not participates:
        raise ApiError(403, "NOT_PARTICIPANT", "この活動の参加者ではありません。")


@router.post("/{activity_id}/posts", status_code=201, responses={**ACTIVITY_ERRORS, **INVALID_STATE})
def create_activity_post(
    activity_id: UUID, payload: ActivityPostInput,
    user_id: UserId, organization_id: OrganizationId, connection: Database,
) -> ActivityPost:
    # The shared lock waits for a status change but lets participants post at the same time.
    # Participation is read in a later statement so that it reflects changes made while waiting.
    status = read_status(connection, organization_id, activity_id, lock="FOR SHARE")
    require_participant(connection, activity_id, user_id)
    if status not in ("open", "in_progress"):
        raise ApiError(409, "INVALID_STATE", "終了した活動には投稿できません。")
    row = connection.execute(
        text("""
            WITH p AS (
                INSERT INTO activity_posts (activity_id, author_id, kind, content)
                VALUES (:activity, :author, :kind, :content) RETURNING *
            )
        """ + POST_COLUMNS + "FROM p JOIN organization_profiles u ON u.user_id = p.author_id AND u.organization_id = :org"),
        {"org": organization_id, "activity": activity_id, "author": user_id, "kind": payload.kind, "content": payload.content},
    ).mappings().one()
    return ActivityPost.model_validate(row)


@router.get("/{activity_id}/posts", responses=ACTIVITY_ERRORS)
def list_activity_posts(
    activity_id: UUID, user_id: UserId, organization_id: OrganizationId, connection: Database
) -> list[ActivityPost]:
    if read_status(connection, organization_id, activity_id) != "completed":
        require_participant(connection, activity_id, user_id)
    rows = connection.execute(
        text(POST_COLUMNS + """
            FROM activity_posts p JOIN organization_profiles u ON u.user_id = p.author_id AND u.organization_id = :org
            WHERE p.activity_id = :activity
            ORDER BY p.created_at, p.id
        """),
        {"org": organization_id, "activity": activity_id},
    ).mappings()
    return [ActivityPost.model_validate(row) for row in rows]
