from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import Connection, text

from app.access import Database, OrganizationId, UserId
from app.api_errors import MEMBER_ERRORS, ApiError, error_description

router = APIRouter(
    prefix="/api/v1/posts",
    tags=["likes"],
    responses={**MEMBER_ERRORS, 404: error_description("Post not found", "NOT_FOUND", "投稿が見つかりません。")},
)


class LikeState(BaseModel):
    likeCount: int
    likedByMe: bool


def require_post(connection: Connection, organization_id: UUID, post_id: UUID) -> None:
    found = connection.execute(
        text("SELECT 1 FROM feed_posts WHERE organization_id = :org AND id = :post"),
        {"org": organization_id, "post": post_id},
    ).scalar_one_or_none()
    if found is None:
        raise ApiError(404, "NOT_FOUND", "投稿が見つかりません。")


def read_like_state(connection: Connection, post_id: UUID, user_id: UUID) -> LikeState:
    row = connection.execute(
        text("""
            SELECT count(*) AS "likeCount", coalesce(bool_or(user_id = :user), false) AS "likedByMe"
            FROM feed_post_likes WHERE post_id = :post
        """),
        {"post": post_id, "user": user_id},
    ).mappings().one()
    return LikeState.model_validate(row)


@router.put("/{post_id}/like")
def like_post(post_id: UUID, user_id: UserId, organization_id: OrganizationId, connection: Database) -> LikeState:
    require_post(connection, organization_id, post_id)
    connection.execute(
        text("INSERT INTO feed_post_likes (post_id, user_id) VALUES (:post, :user) ON CONFLICT DO NOTHING"),
        {"post": post_id, "user": user_id},
    )
    return read_like_state(connection, post_id, user_id)


@router.delete("/{post_id}/like")
def unlike_post(post_id: UUID, user_id: UserId, organization_id: OrganizationId, connection: Database) -> LikeState:
    require_post(connection, organization_id, post_id)
    connection.execute(
        text("DELETE FROM feed_post_likes WHERE post_id = :post AND user_id = :user"),
        {"post": post_id, "user": user_id},
    )
    return read_like_state(connection, post_id, user_id)
