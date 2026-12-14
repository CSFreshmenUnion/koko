import time
import uuid
from collections import defaultdict, deque

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db import get_db
from app.errors import ApiError
from app.security import Member, current_member

router = APIRouter(prefix="/api/v1")

RATE_LIMIT, RATE_WINDOW = 10, 60.0
_calls: dict[str, deque] = defaultdict(deque)


class SuggestIn(BaseModel):
    userIds: list[uuid.UUID] = Field(min_length=1, max_length=5)


def _rate_limit(user_id) -> None:
    now, q = time.monotonic(), _calls[str(user_id)]
    while q and now - q[0] > RATE_WINDOW:
        q.popleft()
    if len(q) >= RATE_LIMIT:
        raise ApiError(429, "RATE_LIMITED", "少し時間をおいてから試してください")
    q.append(now)


def rule_suggestions(skills: dict[str, set], wants: dict[str, set], size: int) -> list[dict]:
    """skills/wants: tag -> set of user names. Pure function so it can be swapped for AI output later."""
    out: list[dict] = []
    for tag in sorted(set(skills) & set(wants)):
        teachers = sorted(skills[tag])
        learners = sorted(wants[tag] - skills[tag])
        if teachers and learners:
            out.append({"title": f"{tag}ミニ勉強会", "description": f"{teachers[0]}さんが{tag}のコツを紹介し、みんなで手を動かします。",
                        "reason": f"{'・'.join(learners)}さんが{tag}に興味を持っています", "durationMinutes": 15, "capacity": max(size, 2)})
    shared = [t for t in sorted(set(skills) | set(wants)) if len(skills.get(t, set()) | wants.get(t, set())) >= 2]
    for tag in shared:
        if len(out) >= 3:
            break
        if any(s["title"].startswith(tag) for s in out):
            continue
        out.append({"title": f"{tag}トーク", "description": f"{tag}について最近のお気に入りや悩みを1人2分ずつ話します。",
                    "reason": f"{len(skills.get(tag, set()) | wants.get(tag, set()))}人が{tag}に関心があります",
                    "durationMinutes": 10, "capacity": max(size, 2)})
    out.append({"title": "自己紹介ビンゴ", "description": "プロフィールのタグでビンゴを作り、当てはまる人を探して話しかけます。",
                "reason": "共通点がまだ少なくても始めやすい活動です", "durationMinutes": 10, "capacity": max(size, 2)})
    return out[:3]


@router.post("/recommendations/activities")
def suggest(body: SuggestIn, m: Member = Depends(current_member), db: Session = Depends(get_db)):
    user_ids = list(dict.fromkeys([m.user_id, *body.userIds]))
    found = db.execute(text("select user_id from memberships where organization_id = :o and status = 'active' and user_id = any(:u)"),
                       {"o": m.org_id, "u": [str(u) for u in user_ids]}).scalars().all()
    if len(found) != len(user_ids):
        raise ApiError(400, "VALIDATION_ERROR", "団体のメンバーを選んでください")
    _rate_limit(m.user_id)
    rows = db.execute(text("select u.display_name, t.name, ut.kind from user_tags ut join tags t on t.id = ut.tag_id "
                           "join users u on u.id = ut.user_id where ut.user_id = any(:u) and ut.visibility = 'org'"),
                      {"u": [str(u) for u in user_ids]}).all()
    skills: dict[str, set] = defaultdict(set)
    wants: dict[str, set] = defaultdict(set)
    for r in rows:
        (skills if r.kind == "skill" else wants)[r.name].add(r.display_name)
    return {"source": "rule", "suggestions": rule_suggestions(skills, wants, len(user_ids))}
