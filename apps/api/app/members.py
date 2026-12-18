from datetime import date, datetime, timedelta, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import AfterValidator, BaseModel, StringConstraints
from sqlalchemy import text

from app.access import Database, OrganizationId, UserId
from app.api_errors import MEMBER_ERRORS, ApiError, error_description
from app.me import ProfileTag
from app.tags import check_storable, normalize_tag

router = APIRouter(prefix="/api/v1", tags=["members"], responses=MEMBER_ERRORS)
NOT_FOUND = {404: error_description("Member not found", "NOT_FOUND", "メンバーが見つかりません。")}
JAPAN_TIME = timezone(timedelta(hours=9))
REASONS = {3: "{}を教えてもらえるかも", 2: "{}を教えられるかも", 1: "{}に興味がある"}


class MemberSummary(BaseModel):
    id: UUID
    displayName: str
    avatarUrl: str | None
    tags: list[ProfileTag]


class Member(MemberSummary):
    bio: str


class MemberRecommendation(BaseModel):
    member: MemberSummary
    reasons: list[str]


MEMBER_COLUMNS = """
    u.user_id AS id, u.display_name AS "displayName", u.avatar_url AS "avatarUrl", u.bio,
    COALESCE((
        SELECT jsonb_agg(
            jsonb_build_object('name', t.name, 'kind', ut.kind, 'visibility', ut.visibility)
            ORDER BY ut.kind, t.name)
        FROM user_tags ut JOIN tags t ON t.id = ut.tag_id
        WHERE ut.organization_id = m.organization_id AND ut.user_id = u.user_id AND ut.visibility = 'org'
    ), '[]') AS tags
"""
# Private members are visible only to themselves.
MEMBER_SELECT = f"""
    SELECT {MEMBER_COLUMNS}
    FROM memberships m JOIN organization_profiles u ON u.user_id = m.user_id AND u.organization_id = :org
    WHERE m.organization_id = :org AND m.status = 'active' AND (u.visibility = 'org' OR u.user_id = :viewer)
"""
PUBLIC_TAG_MATCHES = """
    EXISTS (
        SELECT 1 FROM user_tags ut JOIN tags t ON t.id = ut.tag_id
        WHERE ut.organization_id = m.organization_id AND ut.user_id = u.user_id AND ut.visibility = 'org'
          AND strpos(lower(t.name), lower(:{})) > 0
    )
"""

SearchText = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=50), AfterValidator(check_storable), Query()
]


@router.get("/tags")
def list_tags(organization_id: OrganizationId, connection: Database) -> list[str]:
    return list(connection.execute(
        text("""
            SELECT DISTINCT t.name
            FROM user_tags ut
            JOIN tags t ON t.id = ut.tag_id
            JOIN memberships m ON m.organization_id = ut.organization_id AND m.user_id = ut.user_id
            JOIN organization_profiles u ON u.user_id = ut.user_id AND u.organization_id = :org
            WHERE ut.organization_id = :org AND ut.visibility = 'org'
              AND m.status = 'active' AND u.visibility = 'org'
            ORDER BY t.name
        """),
        {"org": organization_id},
    ).scalars())


@router.get("/members")
def list_members(
    user_id: UserId, organization_id: OrganizationId, connection: Database,
    q: SearchText = "", tag: SearchText = "",
) -> list[MemberSummary]:
    conditions = ""
    if q:
        conditions += f"""
            AND (strpos(lower(u.display_name), lower(:q)) > 0 OR {PUBLIC_TAG_MATCHES.format("q_tag")})
        """
    if tag:
        conditions += f" AND {PUBLIC_TAG_MATCHES.format('tag')}"
    rows = connection.execute(
        text(MEMBER_SELECT + conditions + " ORDER BY u.display_name, u.user_id"),
        {"org": organization_id, "viewer": user_id, "q": q, "q_tag": normalize_tag(q), "tag": normalize_tag(tag)},
    ).mappings()
    return [MemberSummary.model_validate(row) for row in rows]


@router.get("/members/{member_id}", responses=NOT_FOUND)
def get_member(member_id: UUID, user_id: UserId, organization_id: OrganizationId, connection: Database) -> Member:
    row = connection.execute(
        text(MEMBER_SELECT + " AND u.user_id = :id"), {"org": organization_id, "viewer": user_id, "id": member_id}
    ).mappings().one_or_none()
    if row is None:
        raise ApiError(404, "NOT_FOUND", "メンバーが見つかりません。")
    return Member.model_validate(row)


def today() -> date:
    return datetime.now(JAPAN_TIME).date()


@router.get("/recommendations/members")
def recommend_members(
    user_id: UserId, organization_id: OrganizationId, connection: Database
) -> list[MemberRecommendation]:
    # Only the viewer's public tags are used. Hashing the date rotates members with equal scores daily.
    rows = connection.execute(
        text(f"""
            WITH matches AS (
                SELECT DISTINCT theirs.user_id, theirs.tag_id,
                    CASE WHEN mine.kind = 'learning' AND theirs.kind = 'skill' THEN 3
                         WHEN mine.kind = 'skill' AND theirs.kind = 'learning' THEN 2
                         WHEN mine.kind IN ('hobby', 'interest') AND theirs.kind IN ('hobby', 'interest') THEN 1
                    END AS points
                FROM user_tags mine
                JOIN user_tags theirs
                  ON theirs.organization_id = mine.organization_id AND theirs.tag_id = mine.tag_id
                WHERE mine.organization_id = :org AND mine.user_id = :viewer AND theirs.user_id <> :viewer
                  AND mine.visibility = 'org' AND theirs.visibility = 'org'
            ), scores AS (
                SELECT matches.user_id, sum(points) AS score,
                       jsonb_agg(jsonb_build_array(points, t.name) ORDER BY points DESC, t.name) AS reasons
                FROM matches JOIN tags t ON t.id = matches.tag_id
                WHERE points IS NOT NULL
                GROUP BY matches.user_id
            )
            SELECT {MEMBER_COLUMNS}, scores.reasons
            FROM scores
            JOIN memberships m ON m.organization_id = :org AND m.user_id = scores.user_id
            JOIN organization_profiles u ON u.user_id = m.user_id AND u.organization_id = :org
            WHERE m.status = 'active' AND u.visibility = 'org'
            ORDER BY scores.score DESC, md5(concat(CAST(:day AS text), CAST(:viewer AS text), u.user_id)), u.user_id
            LIMIT 5
        """),
        {"org": organization_id, "viewer": user_id, "day": today().isoformat()},
    ).mappings()
    return [
        MemberRecommendation(
            member=MemberSummary.model_validate(row),
            reasons=[REASONS[points].format(name) for points, name in row["reasons"][:2]],
        )
        for row in rows
    ]
