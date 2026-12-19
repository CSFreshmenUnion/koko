from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import BaseModel
from sqlalchemy import Connection, text

from app.access import Database, OrganizationId, UserId
from app.api_errors import MEMBER_ERRORS, error_description

router = APIRouter(
    prefix="/api/v1",
    tags=["activity ranking"],
    responses={
        **MEMBER_ERRORS,
        404: error_description("Organization not found", "NOT_FOUND", "団体が見つかりません。"),
        409: error_description("Organization selection required", "ORGANIZATION_REQUIRED", "団体を選択してください。"),
    },
)

RankingPeriod = Literal["day", "month", "year"]
JAPAN_TIME = timezone(timedelta(hours=9))


class ActivityRankingEntry(BaseModel):
    rank: int
    memberId: UUID
    displayName: str
    avatarUrl: str | None
    postCount: int
    replyCount: int
    receivedLikeCount: int
    activityCount: int


def japan_now() -> datetime:
    return datetime.now(JAPAN_TIME)


def period_start(period: RankingPeriod, now: datetime | None = None) -> datetime:
    current = (now or japan_now()).astimezone(JAPAN_TIME)
    if period == "day":
        return current.replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "month":
        return current.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    return current.replace(month=1, day=1, hour=0, minute=0, second=0, microsecond=0)


def database_now(connection: Connection) -> datetime:
    return connection.execute(text("SELECT clock_timestamp()")).scalar_one()


@router.get("/activity-ranking", response_model=list[ActivityRankingEntry])
def get_activity_ranking(
    user_id: UserId,
    organization_id: OrganizationId,
    connection: Database,
    period: Annotated[RankingPeriod, Query(description="集計期間: day / month / year")] = "day",
) -> list[ActivityRankingEntry]:
    now = database_now(connection)
    start = period_start(period, now)
    rows = connection.execute(
        text("""
            WITH eligible_members AS (
                SELECT m.user_id, profile.display_name, profile.avatar_url
                FROM memberships m
                JOIN organization_profiles profile
                  ON profile.user_id = m.user_id AND profile.organization_id = m.organization_id
                WHERE m.organization_id = :org AND m.status = 'active'
                  AND (profile.visibility = 'org' OR m.user_id = :viewer)
            ), post_counts AS (
                SELECT author_id,
                    count(*) FILTER (WHERE root_post_id IS NULL) AS post_count,
                    count(*) FILTER (WHERE root_post_id IS NOT NULL) AS reply_count
                FROM feed_posts
                WHERE organization_id = :org AND deleted_at IS NULL
                  AND created_at >= :start
                GROUP BY author_id
            ), received_likes AS (
                SELECT post.author_id, count(*) AS received_like_count
                FROM feed_post_likes liked
                JOIN feed_posts post ON post.id = liked.post_id
                WHERE post.organization_id = :org AND post.deleted_at IS NULL
                  AND liked.created_at >= :start AND liked.user_id <> post.author_id
                GROUP BY post.author_id
            ), totals AS (
                SELECT member.user_id AS "memberId",
                    member.display_name AS "displayName",
                    member.avatar_url AS "avatarUrl",
                    coalesce(posts.post_count, 0) AS "postCount",
                    coalesce(posts.reply_count, 0) AS "replyCount",
                    coalesce(likes.received_like_count, 0) AS "receivedLikeCount",
                    coalesce(posts.post_count, 0) + coalesce(posts.reply_count, 0)
                        + coalesce(likes.received_like_count, 0) AS "activityCount"
                FROM eligible_members member
                LEFT JOIN post_counts posts ON posts.author_id = member.user_id
                LEFT JOIN received_likes likes ON likes.author_id = member.user_id
            )
            SELECT rank() OVER (ORDER BY "activityCount" DESC) AS "rank",
                "memberId", "displayName", "avatarUrl", "postCount", "replyCount",
                "receivedLikeCount", "activityCount"
            FROM totals
            WHERE "activityCount" > 0
            ORDER BY "activityCount" DESC, "displayName", "memberId"
        """),
        {"org": organization_id, "viewer": user_id, "start": start},
    ).mappings()
    return [ActivityRankingEntry.model_validate(row) for row in rows]
