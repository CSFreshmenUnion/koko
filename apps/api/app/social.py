"""Organization-scoped account feeds, private likes and one-way follows."""

from typing import Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import Connection, text

from app.access import Database, OrganizationId, UserId
from app.api_errors import MEMBER_ERRORS, ApiError
from app.members import MEMBER_COLUMNS, NOT_FOUND, MemberSummary, get_member
from app.posts import POST_COLUMNS, POST_SELECT, PageLimit, Post, PostPage, find_post

router = APIRouter(prefix="/api/v1", tags=["social"], responses={**MEMBER_ERRORS, **NOT_FOUND})


def invalid_cursor() -> None:
    raise ApiError(400, "VALIDATION_ERROR", "カーソルが無効です。先頭から読み直してください。")


@router.get("/members/{member_id}/posts")
def member_posts(
    member_id: UUID, user_id: UserId, organization_id: OrganizationId, connection: Database,
    kind: Literal["posts", "replies"] = "posts", cursor: UUID | None = None, limit: PageLimit = 20,
) -> PostPage:
    get_member(member_id, user_id, organization_id, connection)
    params = {"org": organization_id, "viewer": user_id, "author": member_id, "limit": limit + 1}
    scope = "p.root_post_id IS NULL" if kind == "posts" else "p.root_post_id IS NOT NULL"
    filters = ""
    if cursor is not None:
        anchor = find_post(connection, organization_id, cursor)
        if anchor.author.id != member_id or (anchor.rootPostId is None) != (kind == "posts"):
            invalid_cursor()
        params.update({"time": anchor.createdAt, "cursor": anchor.id})
        filters = " AND (p.created_at, p.id) < (:time, :cursor)"
    rows = connection.execute(text(
        POST_SELECT + f" AND p.author_id = :author AND {scope} AND p.deleted_at IS NULL{filters}"
        " ORDER BY p.created_at DESC, p.id DESC LIMIT :limit"
    ), params).mappings().all()
    items = [Post.model_validate(row) for row in rows[:limit]]
    return PostPage(items=items, nextCursor=items[-1].id if len(rows) > limit else None)


@router.get("/me/likes")
def my_likes(
    user_id: UserId, organization_id: OrganizationId, connection: Database,
    cursor: UUID | None = None, limit: PageLimit = 20,
) -> PostPage:
    # The viewer always comes from the verified token, never a request user ID.
    params = {"org": organization_id, "viewer": user_id, "limit": limit + 1}
    filters = ""
    if cursor is not None:
        find_post(connection, organization_id, cursor)
        anchor = connection.execute(text("""
            SELECT l.created_at FROM feed_post_likes l JOIN feed_posts p ON p.id = l.post_id
            WHERE l.user_id = :viewer AND l.post_id = :cursor AND p.organization_id = :org
        """), {**params, "cursor": cursor}).scalar_one_or_none()
        if anchor is None:
            invalid_cursor()
        params.update({"time": anchor, "cursor": cursor})
        filters = " AND (l.created_at, l.post_id) < (:time, :cursor)"
    rows = connection.execute(text(POST_COLUMNS + """
        FROM feed_post_likes l JOIN feed_posts p ON p.id = l.post_id
        JOIN organization_profiles u ON u.user_id = p.author_id AND u.organization_id = :org
        WHERE p.organization_id = :org AND p.deleted_at IS NULL AND l.user_id = :viewer
    """ + filters + " ORDER BY l.created_at DESC, p.id DESC LIMIT :limit"), params).mappings().all()
    items = [Post.model_validate(row) for row in rows[:limit]]
    return PostPage(items=items, nextCursor=items[-1].id if len(rows) > limit else None)


class FollowState(BaseModel):
    following: bool


class MemberPage(BaseModel):
    items: list[MemberSummary]
    nextCursor: UUID | None


def lock_follow_target(connection: Connection, organization_id: UUID, member_id: UUID, allow_hidden: bool = False) -> None:
    row = connection.execute(text("""
        SELECT m.status, u.visibility FROM memberships m JOIN organization_profiles u ON u.user_id = m.user_id AND u.organization_id = :org
        WHERE m.organization_id = :org AND m.user_id = :target FOR SHARE OF m, u
    """), {"org": organization_id, "target": member_id}).mappings().one_or_none()
    if row is None or (not allow_hidden and (row["status"] != "active" or row["visibility"] != "org")):
        raise ApiError(404, "NOT_FOUND", "メンバーが見つかりません。")


@router.get("/members/{member_id}/follow")
def follow_state(member_id: UUID, user_id: UserId, organization_id: OrganizationId, connection: Database) -> FollowState:
    get_member(member_id, user_id, organization_id, connection)
    following = connection.execute(text("""
        SELECT EXISTS (SELECT 1 FROM member_follows
            WHERE organization_id = :org AND follower_id = :viewer AND followed_id = :target)
    """), {"org": organization_id, "viewer": user_id, "target": member_id}).scalar_one()
    return FollowState(following=following)


@router.put("/members/{member_id}/follow")
def follow_member(member_id: UUID, user_id: UserId, organization_id: OrganizationId, connection: Database) -> FollowState:
    if member_id == user_id:
        raise ApiError(400, "VALIDATION_ERROR", "自分自身はフォローできません。")
    lock_follow_target(connection, organization_id, member_id)
    connection.execute(text("""
        INSERT INTO member_follows (organization_id, follower_id, followed_id)
        VALUES (:org, :viewer, :target) ON CONFLICT DO NOTHING
    """), {"org": organization_id, "viewer": user_id, "target": member_id})
    return FollowState(following=True)


@router.delete("/members/{member_id}/follow")
def unfollow_member(member_id: UUID, user_id: UserId, organization_id: OrganizationId, connection: Database) -> FollowState:
    # Allow removal even if a previously followed member has become private or left.
    lock_follow_target(connection, organization_id, member_id, allow_hidden=True)
    connection.execute(text("""
        DELETE FROM member_follows WHERE organization_id = :org AND follower_id = :viewer AND followed_id = :target
    """), {"org": organization_id, "viewer": user_id, "target": member_id})
    return FollowState(following=False)


def follow_page(
    connection: Connection, viewer: UUID, org: UUID, target: UUID,
    direction: Literal["following", "followers"], cursor: UUID | None, limit: int,
) -> MemberPage:
    get_member(target, viewer, org, connection)
    # direction is an internal constant from the two routes, not SQL from user input.
    owner, subject = ("follower_id", "followed_id") if direction == "following" else ("followed_id", "follower_id")
    base = f"""
        FROM member_follows f
        JOIN memberships m ON m.organization_id = f.organization_id AND m.user_id = f.{subject}
        JOIN organization_profiles u ON u.user_id = m.user_id AND u.organization_id = :org
        WHERE f.organization_id = :org AND f.{owner} = :target
          AND m.status = 'active' AND u.visibility = 'org'
    """
    params = {"org": org, "target": target, "limit": limit + 1}
    filters = ""
    if cursor is not None:
        anchor = connection.execute(text("SELECT f.created_at " + base + " AND u.user_id = :cursor"),
                                    {**params, "cursor": cursor}).scalar_one_or_none()
        if anchor is None:
            invalid_cursor()
        params.update({"time": anchor, "cursor": cursor})
        filters = " AND (f.created_at, u.user_id) < (:time, :cursor)"
    rows = connection.execute(text("SELECT " + MEMBER_COLUMNS + base + filters
                                   + " ORDER BY f.created_at DESC, u.user_id DESC LIMIT :limit"), params).mappings().all()
    items = [MemberSummary.model_validate(row) for row in rows[:limit]]
    return MemberPage(items=items, nextCursor=items[-1].id if len(rows) > limit else None)


@router.get("/members/{member_id}/following")
def list_following(
    member_id: UUID, user_id: UserId, organization_id: OrganizationId, connection: Database,
    cursor: UUID | None = None, limit: PageLimit = 20,
) -> MemberPage:
    return follow_page(connection, user_id, organization_id, member_id, "following", cursor, limit)


@router.get("/members/{member_id}/followers")
def list_followers(
    member_id: UUID, user_id: UserId, organization_id: OrganizationId, connection: Database,
    cursor: UUID | None = None, limit: PageLimit = 20,
) -> MemberPage:
    return follow_page(connection, user_id, organization_id, member_id, "followers", cursor, limit)
