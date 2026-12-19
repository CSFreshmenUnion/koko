from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sqlalchemy import Connection, text

from app.access import Database, OrganizationId, UserId
from app.api_errors import MEMBER_ERRORS, ApiError, error_description
from app.matching import (
    RELATED_THRESHOLD,
    MatchScore,
    PostSignal,
    compute_idf,
    prepare_signal,
    score_pair,
    build_clusters,
)
from app.tags import check_storable, normalize_tag, unique_tags

router = APIRouter(prefix="/api/v1/posts", tags=["posts"], responses=MEMBER_ERRORS)
NOT_FOUND = {404: error_description("Post not found", "NOT_FOUND", "投稿が見つかりません。")}
MAX_TAGS = 3
MAX_TAG_LENGTH = 30


def check_tag(value: str) -> str:
    tag = normalize_tag(check_storable(value))
    if not 1 <= len(tag) <= MAX_TAG_LENGTH:
        raise ValueError(f"tags must have 1 to {MAX_TAG_LENGTH} characters")
    return tag


def check_tags(values: list[str]) -> list[str]:
    tags = unique_tags(values)
    if len(tags) > MAX_TAGS:
        raise ValueError(f"at most {MAX_TAGS} tags are allowed")
    return tags


def text_input(max_length: int) -> StringConstraints:
    return StringConstraints(strip_whitespace=True, min_length=1, max_length=max_length)


TitleText = Annotated[str, text_input(100), AfterValidator(check_storable)]
BodyText = Annotated[str, text_input(1000), AfterValidator(check_storable)]
SearchText = Annotated[str, text_input(50), AfterValidator(check_storable)]
TagText = Annotated[str, AfterValidator(check_tag)]


class PostInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: TitleText | None = Field(default=None, description="元投稿だけに指定できる。")
    body: BodyText
    replyToId: UUID | None = None
    tags: Annotated[list[TagText], AfterValidator(check_tags)] = Field(
        default_factory=list, description="正規化・重複除去後に最大3件、各1〜30字。"
    )

    @model_validator(mode="after")
    def reject_reply_title(self) -> "PostInput":
        if self.replyToId is not None and self.title is not None:
            raise ValueError("replies cannot have a title")
        return self


class Author(BaseModel):
    id: UUID
    displayName: str
    avatarUrl: str | None


class Post(BaseModel):
    id: UUID
    title: str | None
    body: str
    author: Author
    createdAt: datetime
    updatedAt: datetime | None = Field(default=None, description="最後の編集/削除日時。未編集はnull。")
    isDeleted: bool = Field(default=False, description="削除済みは空本文の印として会話内に残る。")
    replyToId: UUID | None
    rootPostId: UUID | None
    tags: list[str]
    replyCount: int = Field(description="元投稿は会話全体、返信は直接の返信のうち削除されていない件数。")
    likeCount: int
    likedByMe: bool


class PostPage(BaseModel):
    items: list[Post]
    nextCursor: UUID | None


class RelatedReason(BaseModel):
    commonTags: list[str]
    crossMatchedTags: list[str] = Field(default_factory=list)
    matchedKeywords: list[str] = Field(default_factory=list)
    sharedTopics: list[str] = Field(default_factory=list)
    summary: str = ""


class RelatedPost(BaseModel):
    post: Post
    score: int = Field(default=0, ge=0, le=100)
    reason: RelatedReason


class PostEdge(BaseModel):
    sourceId: UUID
    targetId: UUID
    score: int = Field(ge=0, le=100)
    reason: RelatedReason


class PostCluster(BaseModel):
    id: str
    label: str
    primaryTag: str | None
    tags: list[str]
    keywords: list[str]
    postCount: int
    memberCount: int
    activityCount: int
    posts: list[Post]
    edges: list[PostEdge]


class FieldResponse(BaseModel):
    clusters: list[PostCluster]
    isolated: list[Post]
    bridgeEdges: list[PostEdge]


POST_COLUMNS = """
    SELECT p.id, p.title, p.body, p.created_at AS "createdAt", p.reply_to_id AS "replyToId",
           p.updated_at AS "updatedAt", (p.deleted_at IS NOT NULL) AS "isDeleted",
           p.root_post_id AS "rootPostId",
           jsonb_build_object('id', u.user_id, 'displayName', u.display_name, 'avatarUrl', u.avatar_url) AS author,
           ARRAY(SELECT t.tag FROM feed_post_tags t WHERE t.post_id = p.id ORDER BY t.tag) AS tags,
           CASE WHEN p.root_post_id IS NULL
                THEN (SELECT count(*) FROM feed_posts r
                      WHERE r.organization_id = p.organization_id AND r.root_post_id = p.id AND r.deleted_at IS NULL)
                ELSE (SELECT count(*) FROM feed_posts r WHERE r.reply_to_id = p.id AND r.deleted_at IS NULL)
           END AS "replyCount",
           (SELECT count(*) FROM feed_post_likes l WHERE l.post_id = p.id) AS "likeCount",
           EXISTS (SELECT 1 FROM feed_post_likes l WHERE l.post_id = p.id AND l.user_id = :viewer) AS "likedByMe"
"""
POST_SELECT = POST_COLUMNS + """
    FROM feed_posts p JOIN organization_profiles u ON u.user_id = p.author_id AND u.organization_id = :org
    WHERE p.organization_id = :org
"""


def find_post(connection: Connection, organization_id: UUID, post_id: UUID, viewer_id: UUID | None = None) -> Post:
    """Read a post. Without viewer_id, likedByMe is always false."""
    row = connection.execute(
        text(POST_SELECT + " AND p.id = :id"), {"org": organization_id, "id": post_id, "viewer": viewer_id}
    ).mappings().one_or_none()
    if row is None:
        raise ApiError(404, "NOT_FOUND", "投稿が見つかりません。")
    return Post.model_validate(row)


def lock_post(connection: Connection, organization_id: UUID, post_id: UUID) -> dict:
    row = connection.execute(text("""
        SELECT author_id, reply_to_id, deleted_at FROM feed_posts
        WHERE organization_id = :org AND id = :id FOR UPDATE
    """), {"org": organization_id, "id": post_id}).mappings().one_or_none()
    if row is None:
        raise ApiError(404, "NOT_FOUND", "投稿が見つかりません。")
    return dict(row)


@router.post("", status_code=201, responses=NOT_FOUND)
def create_post(payload: PostInput, user_id: UserId, organization_id: OrganizationId, connection: Database) -> Post:
    root_id = None
    if payload.replyToId is not None:
        parent_row = lock_post(connection, organization_id, payload.replyToId)
        if parent_row["deleted_at"] is not None:
            raise ApiError(404, "NOT_FOUND", "投稿が見つかりません。")
        parent = find_post(connection, organization_id, payload.replyToId)
        root_id = parent.rootPostId or parent.id
    post_id = connection.execute(
        text("""
            INSERT INTO feed_posts (organization_id, author_id, title, body, reply_to_id, root_post_id)
            VALUES (:org, :author, :title, :body, :parent, :root) RETURNING id
        """),
        {
            "org": organization_id, "author": user_id, "title": payload.title, "body": payload.body,
            "parent": payload.replyToId, "root": root_id,
        },
    ).scalar_one()
    if payload.tags:
        connection.execute(
            text("INSERT INTO feed_post_tags (post_id, tag) VALUES (:id, :tag)"),
            [{"id": post_id, "tag": tag} for tag in payload.tags],
        )
    return find_post(connection, organization_id, post_id, user_id)


def read_page(
    connection: Connection, viewer_id: UUID, organization_id: UUID, root_id: UUID | None,
    cursor: UUID | None, limit: int, q: str | None = None, tag: str | None = None,
) -> PostPage:
    if root_id is not None and find_post(connection, organization_id, root_id).rootPostId is not None:
        raise ApiError(404, "NOT_FOUND", "元投稿が見つかりません。")

    scope = "p.root_post_id IS NULL" if root_id is None else "p.root_post_id = :root"
    order, comparator = ("DESC", "<") if root_id is None else ("ASC", ">")
    params = {"org": organization_id, "viewer": viewer_id, "root": root_id, "limit": limit + 1}
    # Conversation pages retain tombstones so replies still have their context.
    filters = " AND p.deleted_at IS NULL" if root_id is None else ""
    if q is not None:
        # strpos keeps %, _ and \ literal.
        filters += """
            AND (
                strpos(normalize(lower(coalesce(p.title, '')), NFKC), normalize(lower(:q), NFKC)) > 0
                OR strpos(normalize(lower(p.body), NFKC), normalize(lower(:q), NFKC)) > 0
                OR EXISTS (
                    SELECT 1 FROM feed_post_tags search_tag
                    WHERE search_tag.post_id = p.id
                      AND strpos(normalize(lower(search_tag.tag), NFKC), normalize(lower(:q), NFKC)) > 0
                )
            )
        """
        params["q"] = normalize_tag(q)
    if tag is not None:
        filters += " AND EXISTS (SELECT 1 FROM feed_post_tags t WHERE t.post_id = p.id AND lower(t.tag) = lower(:tag))"
        params["tag"] = tag
    if cursor is not None:
        anchor = find_post(connection, organization_id, cursor)
        if anchor.rootPostId != root_id:
            raise ApiError(400, "VALIDATION_ERROR", "カーソルが無効です。")
        params.update({"cursor_time": anchor.createdAt, "cursor_id": anchor.id})
        filters += f" AND (p.created_at, p.id) {comparator} (:cursor_time, :cursor_id)"
    rows = connection.execute(
        text(POST_SELECT + f" AND {scope}{filters} ORDER BY p.created_at {order}, p.id {order} LIMIT :limit"),
        params,
    ).mappings().all()
    items = [Post.model_validate(row) for row in rows[:limit]]
    return PostPage(items=items, nextCursor=items[-1].id if len(rows) > limit else None)


PageLimit = Annotated[int, Query(ge=1, le=100)]


@router.get("", responses=NOT_FOUND)
def list_posts(
    user_id: UserId, organization_id: OrganizationId, connection: Database,
    q: Annotated[SearchText | None, Query(description="タイトル・本文・タグのNFKC正規化後の部分一致。大文字小文字を区別しない。")] = None,
    tag: Annotated[TagText | None, Query(description="タグの一致。大文字小文字を区別しない。正規化後1〜30字。")] = None,
    cursor: UUID | None = None, limit: PageLimit = 20,
) -> PostPage:
    return read_page(connection, user_id, organization_id, None, cursor, limit, q, tag)


def _load_author_tags(connection: Connection, organization_id: UUID, author_ids: set[UUID]) -> dict[UUID, frozenset[str]]:
    if not author_ids:
        return {}
    rows = connection.execute(
        text("""
            SELECT ut.user_id, lower(t.name) AS tag
            FROM user_tags ut
            JOIN tags t ON t.id = ut.tag_id
            WHERE ut.organization_id = :org AND ut.user_id = ANY(:ids) AND ut.visibility = 'org'
        """),
        {"org": organization_id, "ids": list(author_ids)},
    ).mappings()
    grouped: dict[UUID, set[str]] = {}
    for row in rows:
        grouped.setdefault(row["user_id"], set()).add(row["tag"])
    return {uid: frozenset(values) for uid, values in grouped.items()}


def _to_reason(match: MatchScore) -> RelatedReason:
    return RelatedReason(
        commonTags=match.common_tags,
        crossMatchedTags=match.cross_matched_tags,
        matchedKeywords=match.matched_keywords,
        sharedTopics=match.shared_topics,
        summary=match.summary,
    )


def _to_signal(post: Post, author_tags: dict[UUID, frozenset[str]]) -> PostSignal:
    return PostSignal(
        id=post.id,
        author_id=post.author.id,
        title=post.title,
        body=post.body,
        tags=post.tags,
        created_at=post.createdAt,
        author_tags=author_tags.get(post.author.id, frozenset()),
        activity_count=post.likeCount + post.replyCount,
    )


@router.get("/field")
def get_field_clusters(
    user_id: UserId,
    organization_id: OrganizationId,
    connection: Database,
    limit: Annotated[int, Query(ge=1, le=100)] = 60,
) -> FieldResponse:
    rows = connection.execute(
        text(POST_SELECT + """
            AND p.root_post_id IS NULL AND p.deleted_at IS NULL
            ORDER BY p.created_at DESC, p.id DESC
            LIMIT :limit
        """),
        {"org": organization_id, "viewer": user_id, "limit": limit},
    ).mappings().all()
    posts = [Post.model_validate(row) for row in rows]
    if not posts:
        return FieldResponse(clusters=[], isolated=[], bridgeEdges=[])

    author_tags = _load_author_tags(connection, organization_id, {post.author.id for post in posts})
    by_id = {post.id: post for post in posts}
    field = build_clusters([_to_signal(post, author_tags) for post in posts])
    return FieldResponse(
        clusters=[
            PostCluster(
                id=cluster.id,
                label=cluster.label,
                primaryTag=cluster.primary_tag,
                tags=cluster.tags,
                keywords=cluster.keywords,
                postCount=len(cluster.post_ids),
                memberCount=cluster.member_count,
                activityCount=cluster.activity_count,
                posts=[by_id[pid] for pid in cluster.post_ids],
                edges=[
                    PostEdge(sourceId=edge.source_id, targetId=edge.target_id, score=edge.match.score, reason=_to_reason(edge.match))
                    for edge in cluster.edges
                ],
            )
            for cluster in field.clusters
        ],
        isolated=[by_id[pid] for pid in field.isolated_ids],
        bridgeEdges=[
            PostEdge(sourceId=edge.source_id, targetId=edge.target_id, score=edge.match.score, reason=_to_reason(edge.match))
            for edge in field.bridge_edges
        ],
    )


@router.get("/{post_id}", responses=NOT_FOUND)
def get_post(post_id: UUID, user_id: UserId, organization_id: OrganizationId, connection: Database) -> Post:
    return find_post(connection, organization_id, post_id, user_id)


@router.get("/{post_id}/replies", responses=NOT_FOUND)
def list_replies(
    post_id: UUID, user_id: UserId, organization_id: OrganizationId, connection: Database,
    cursor: UUID | None = None, limit: PageLimit = 20,
) -> PostPage:
    return read_page(connection, user_id, organization_id, post_id, cursor, limit)


RelatedLimit = Annotated[int, Query(ge=1, le=3)]


@router.get("/{post_id}/related", responses=NOT_FOUND)
def list_related_posts(
    post_id: UUID, user_id: UserId, organization_id: OrganizationId, connection: Database,
    limit: RelatedLimit = 3,
) -> list[RelatedPost]:
    source = find_post(connection, organization_id, post_id, user_id)
    if source.isDeleted:
        return []
    rows = connection.execute(
        text("""
            WITH candidate_roots AS (
                SELECT root.id
                FROM feed_posts root
                WHERE root.organization_id = :org AND root.root_post_id IS NULL
                  AND root.deleted_at IS NULL AND root.id <> :source_root
                  AND (
                      root.author_id <> :viewer
                      OR EXISTS (
                          SELECT 1 FROM feed_posts visible_reply
                          WHERE visible_reply.organization_id = :org
                            AND visible_reply.root_post_id = root.id
                            AND visible_reply.deleted_at IS NULL
                            AND visible_reply.author_id <> :viewer
                      )
                  )
                ORDER BY root.created_at DESC, root.id DESC
                LIMIT 100
            ), candidate_replies AS (
                SELECT reply.id
                FROM feed_posts reply
                JOIN candidate_roots root ON root.id = reply.root_post_id
                WHERE reply.organization_id = :org AND reply.deleted_at IS NULL
                  AND reply.author_id <> :viewer
                ORDER BY reply.created_at DESC, reply.id DESC
                LIMIT 100
            ), candidate_ids AS (
                SELECT id FROM candidate_roots
                UNION ALL
                SELECT id FROM candidate_replies
            )
        """ + POST_SELECT + """
            AND p.deleted_at IS NULL
            AND p.id IN (SELECT id FROM candidate_ids)
            AND COALESCE(p.root_post_id, p.id) <> :source_root
            AND p.author_id <> :viewer
            ORDER BY p.created_at DESC, p.id DESC
        """),
        {"org": organization_id, "viewer": user_id, "source_root": source.rootPostId or source.id},
    ).mappings().all()
    candidates = [Post.model_validate(row) for row in rows]
    if not candidates:
        return []

    author_tags = _load_author_tags(
        connection, organization_id, {source.author.id, *(post.author.id for post in candidates)}
    )
    all_signals = [_to_signal(source, author_tags), *(_to_signal(post, author_tags) for post in candidates)]
    prepared = [prepare_signal(item) for item in all_signals]
    idf = compute_idf(prepared)
    source_prepared = prepared[0]

    scored: list[tuple[Post, MatchScore]] = []
    for post, candidate_prepared in zip(candidates, prepared[1:]):
        match = score_pair(source_prepared, candidate_prepared, idf)
        if match.score >= RELATED_THRESHOLD:
            scored.append((post, match))

    scored.sort(
        key=lambda item: (
            item[1].score,
            len(item[1].common_tags),
            item[0].createdAt,
            str(item[0].id),
        ),
        reverse=True,
    )
    return [
        RelatedPost(post=post, score=match.score, reason=_to_reason(match))
        for post, match in scored[:limit]
    ]


class PostPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: TitleText | None = None
    body: BodyText | None = None
    tags: Annotated[list[TagText], AfterValidator(check_tags)] | None = None

    @model_validator(mode="after")
    def check_fields(self) -> "PostPatch":
        if not self.model_fields_set:
            raise ValueError("at least one field is required")
        if any(getattr(self, key) is None for key in self.model_fields_set - {"title"}):
            raise ValueError("body and tags cannot be null")
        return self


OWNER_ERRORS = {**NOT_FOUND, 403: error_description("Only the author may change a post", "FORBIDDEN", "本人の投稿のみ変更できます。")}


@router.patch("/{post_id}", responses=OWNER_ERRORS)
def edit_post(
    post_id: UUID, payload: PostPatch, user_id: UserId, organization_id: OrganizationId, connection: Database,
) -> Post:
    row = lock_post(connection, organization_id, post_id)
    if row["author_id"] != user_id:
        raise ApiError(403, "FORBIDDEN", "本人の投稿のみ変更できます。")
    if row["deleted_at"] is not None:
        raise ApiError(404, "NOT_FOUND", "投稿が見つかりません。")
    if row["reply_to_id"] is not None and "title" in payload.model_fields_set:
        raise ApiError(400, "VALIDATION_ERROR", "返信にタイトルは付けられません。")
    assignments = ["updated_at = clock_timestamp()"]
    params = {"id": post_id}
    for key in ("body", "title"):
        if key in payload.model_fields_set:
            assignments.append(f"{key} = :{key}")
            params[key] = getattr(payload, key)
    connection.execute(text("UPDATE feed_posts SET " + ", ".join(assignments) + " WHERE id = :id"), params)
    if "tags" in payload.model_fields_set:
        connection.execute(text("DELETE FROM feed_post_tags WHERE post_id = :id"), {"id": post_id})
        if payload.tags:
            connection.execute(text("INSERT INTO feed_post_tags (post_id, tag) VALUES (:id, :tag)"),
                               [{"id": post_id, "tag": tag} for tag in payload.tags])
    return find_post(connection, organization_id, post_id, user_id)


@router.delete("/{post_id}", status_code=204, responses=OWNER_ERRORS)
def delete_post(post_id: UUID, user_id: UserId, organization_id: OrganizationId, connection: Database) -> Response:
    row = lock_post(connection, organization_id, post_id)
    if row["author_id"] != user_id:
        raise ApiError(403, "FORBIDDEN", "本人の投稿のみ変更できます。")
    if row["deleted_at"] is None:
        connection.execute(text("""
            UPDATE feed_posts SET body = '', title = NULL, deleted_at = clock_timestamp(),
                updated_at = clock_timestamp() WHERE id = :id
        """), {"id": post_id})
        connection.execute(text("DELETE FROM feed_post_tags WHERE post_id = :id"), {"id": post_id})
        connection.execute(text("DELETE FROM feed_post_likes WHERE post_id = :id"), {"id": post_id})
    return Response(status_code=204)
