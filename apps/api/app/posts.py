from collections.abc import Iterator
from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import Connection, Engine, text

from app.api_errors import AUTH_ERRORS, VALIDATION_ERRORS, error_description
from app.auth import get_authenticated_user_id
from app.db import get_db_engine

router = APIRouter(
    prefix="/api/v1/posts",
    tags=["posts"],
    responses={
        **AUTH_ERRORS,
        **VALIDATION_ERRORS,
        403: error_description("Organization membership required", "NOT_MEMBER", "団体に参加してください。"),
    },
)
NOT_FOUND = {404: error_description("Post not found", "NOT_FOUND", "投稿が見つかりません。")}
NonEmptyText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class PostError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        self.status = status
        self.code = code
        self.message = message


class PostInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    body: NonEmptyText
    replyToId: UUID | None = None
    tags: list[NonEmptyText] = Field(default_factory=list)


class Author(BaseModel):
    id: UUID
    displayName: str
    avatarUrl: str | None


class Post(BaseModel):
    id: UUID
    body: str
    author: Author
    createdAt: datetime
    replyToId: UUID | None
    rootPostId: UUID | None
    tags: list[str]


class PostPage(BaseModel):
    items: list[Post]
    nextCursor: UUID | None


class RelatedReason(BaseModel):
    commonTags: list[str]


class RelatedPost(BaseModel):
    post: Post
    reason: RelatedReason


def get_connection(engine: Annotated[Engine, Depends(get_db_engine)]) -> Iterator[Connection]:
    with engine.begin() as connection:
        yield connection


Database = Annotated[Connection, Depends(get_connection, scope="function")]
UserId = Annotated[UUID, Depends(get_authenticated_user_id)]


def get_organization_id(user_id: UserId, connection: Database) -> UUID:
    organization_id = connection.execute(
        text("SELECT organization_id FROM memberships WHERE user_id = :id AND status = 'active' FOR SHARE"),
        {"id": user_id},
    ).scalar_one_or_none()
    if organization_id is None:
        raise PostError(403, "NOT_MEMBER", "団体に参加してください。")
    return organization_id


OrganizationId = Annotated[UUID, Depends(get_organization_id)]

POST_COLUMNS = """
    SELECT p.id, p.body, p.created_at AS "createdAt", p.reply_to_id AS "replyToId",
           p.root_post_id AS "rootPostId",
           jsonb_build_object('id', u.id, 'displayName', u.display_name, 'avatarUrl', u.avatar_url) AS author,
           ARRAY(SELECT t.tag FROM feed_post_tags t WHERE t.post_id = p.id ORDER BY t.tag) AS tags
"""
POST_SELECT = POST_COLUMNS + """
    FROM feed_posts p JOIN users u ON u.id = p.author_id
    WHERE p.organization_id = :org
"""


def find_post(connection: Connection, organization_id: UUID, post_id: UUID) -> Post:
    row = connection.execute(
        text(POST_SELECT + " AND p.id = :id"), {"org": organization_id, "id": post_id}
    ).mappings().one_or_none()
    if row is None:
        raise PostError(404, "NOT_FOUND", "投稿が見つかりません。")
    return Post.model_validate(row)


@router.post("", status_code=201, responses=NOT_FOUND)
def create_post(payload: PostInput, user_id: UserId, organization_id: OrganizationId, connection: Database) -> Post:
    root_id = None
    if payload.replyToId is not None:
        parent = find_post(connection, organization_id, payload.replyToId)
        root_id = parent.rootPostId or parent.id
    post_id = connection.execute(
        text("""
            INSERT INTO feed_posts (organization_id, author_id, body, reply_to_id, root_post_id)
            VALUES (:org, :author, :body, :parent, :root) RETURNING id
        """),
        {"org": organization_id, "author": user_id, "body": payload.body, "parent": payload.replyToId, "root": root_id},
    ).scalar_one()
    if payload.tags:
        connection.execute(
            text("INSERT INTO feed_post_tags (post_id, tag) VALUES (:id, :tag)"),
            [{"id": post_id, "tag": tag} for tag in dict.fromkeys(payload.tags)],
        )
    return find_post(connection, organization_id, post_id)


def read_page(
    connection: Connection, organization_id: UUID, root_id: UUID | None, cursor: UUID | None, limit: int
) -> PostPage:
    if root_id is not None and find_post(connection, organization_id, root_id).rootPostId is not None:
        raise PostError(404, "NOT_FOUND", "元投稿が見つかりません。")

    scope = "p.root_post_id IS NULL" if root_id is None else "p.root_post_id = :root"
    order, comparator = ("DESC", "<") if root_id is None else ("ASC", ">")
    params = {"org": organization_id, "root": root_id, "limit": limit + 1}
    cursor_clause = ""
    if cursor is not None:
        anchor = find_post(connection, organization_id, cursor)
        if anchor.rootPostId != root_id:
            raise PostError(400, "VALIDATION_ERROR", "カーソルが無効です。")
        params.update({"cursor_time": anchor.createdAt, "cursor_id": anchor.id})
        cursor_clause = f"AND (p.created_at, p.id) {comparator} (:cursor_time, :cursor_id)"
    rows = connection.execute(
        text(POST_SELECT + f" AND {scope} {cursor_clause} ORDER BY p.created_at {order}, p.id {order} LIMIT :limit"),
        params,
    ).mappings().all()
    items = [Post.model_validate(row) for row in rows[:limit]]
    return PostPage(items=items, nextCursor=items[-1].id if len(rows) > limit else None)


PageLimit = Annotated[int, Query(ge=1, le=100)]


@router.get("", responses=NOT_FOUND)
def list_posts(
    organization_id: OrganizationId, connection: Database, cursor: UUID | None = None, limit: PageLimit = 20
) -> PostPage:
    return read_page(connection, organization_id, None, cursor, limit)


@router.get("/{post_id}", responses=NOT_FOUND)
def get_post(post_id: UUID, organization_id: OrganizationId, connection: Database) -> Post:
    return find_post(connection, organization_id, post_id)


@router.get("/{post_id}/replies", responses=NOT_FOUND)
def list_replies(
    post_id: UUID, organization_id: OrganizationId, connection: Database,
    cursor: UUID | None = None, limit: PageLimit = 20,
) -> PostPage:
    return read_page(connection, organization_id, post_id, cursor, limit)


RelatedLimit = Annotated[int, Query(ge=1, le=3)]


@router.get("/{post_id}/related", responses=NOT_FOUND)
def list_related_posts(
    post_id: UUID, user_id: UserId, organization_id: OrganizationId, connection: Database,
    limit: RelatedLimit = 3,
) -> list[RelatedPost]:
    source = find_post(connection, organization_id, post_id)
    if not source.tags:
        return []

    rows = connection.execute(
        text(POST_COLUMNS + """
            , matching.common_tags
            FROM feed_posts p
            JOIN users u ON u.id = p.author_id
            JOIN LATERAL (
                SELECT array_agg(t.tag ORDER BY t.tag) AS common_tags
                FROM feed_post_tags t
                WHERE t.post_id = p.id AND t.tag = ANY(:tags)
            ) matching ON matching.common_tags IS NOT NULL
            WHERE p.organization_id = :org AND p.id <> :source AND p.author_id <> :viewer
            ORDER BY cardinality(matching.common_tags) DESC, p.created_at DESC, p.id DESC
            LIMIT :limit
        """),
        {"org": organization_id, "source": post_id, "viewer": user_id, "tags": source.tags, "limit": limit},
    ).mappings()
    return [
        RelatedPost(post=Post.model_validate(row), reason=RelatedReason(commonTags=row["common_tags"]))
        for row in rows
    ]
