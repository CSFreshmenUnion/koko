import json
import uuid
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db import get_db
from app.errors import ApiError
from app.routers.members import _tag_id, normalize_tag
from app.security import Member, current_member
from app.views import summary

router = APIRouter(prefix="/api/v1")

ActivityStatus = Literal["open", "in_progress", "completed", "cancelled"]
TRANSITIONS = {"open": {"in_progress", "cancelled"}, "in_progress": {"completed", "cancelled"}}


class ActivityIn(BaseModel):
    title: str = Field(min_length=1, max_length=50)
    description: str = Field(min_length=1, max_length=1000)
    capacity: int = Field(ge=2, le=100)
    durationMinutes: int = Field(ge=5, le=15)
    tags: list[str] = Field(default_factory=list, max_length=10)

    @field_validator("title", "description")
    @classmethod
    def _strip(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("入力してください")
        return v.strip()

    @field_validator("tags")
    @classmethod
    def _tags(cls, v: list[str]) -> list[str]:
        out = []
        for name in v:
            n = normalize_tag(name)
            if not 1 <= len(n) <= 20:
                raise ValueError("タグは1〜20文字です")
            if n.lower() not in [o.lower() for o in out]:
                out.append(n)
        return out


class StatusIn(BaseModel):
    status: ActivityStatus


class ParticipationIn(BaseModel):
    joined: bool


class InvitationIn(BaseModel):
    userIds: list[uuid.UUID] = Field(min_length=1, max_length=20)


class PostIn(BaseModel):
    kind: Literal["result", "question", "impression"]
    content: str = Field(min_length=1, max_length=2000)

    @field_validator("content")
    @classmethod
    def _strip(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("入力してください")
        return v.strip()


def _notify(db: Session, org, user_id, type_: str, payload: dict) -> None:
    db.execute(text("insert into notifications (organization_id, user_id, type, payload) values (:o, :u, :t, cast(:p as jsonb))"),
               {"o": org, "u": user_id, "t": type_, "p": json.dumps(payload, ensure_ascii=False)})


def _name(db: Session, user_id) -> str:
    return db.execute(text("select display_name from users where id = :u"), {"u": user_id}).scalar()


def _load(db: Session, org, activity_id, lock: bool = False):
    row = db.execute(
        text("select * from activities where id = :a and organization_id = :o and kind = 'activity'"
             + (" for update" if lock else "")), {"a": activity_id, "o": org}).first()
    if not row:
        raise ApiError(404, "NOT_FOUND", "活動が見つかりません")
    return row


def _view(db: Session, row) -> dict:
    tags = db.execute(text("select t.name from activity_tags at join tags t on t.id = at.tag_id where at.activity_id = :a order by t.name"),
                      {"a": row.id}).scalars().all()
    members = db.execute(text("select user_id, status from activity_members where activity_id = :a order by joined_at nulls last, user_id"),
                         {"a": row.id}).all()
    return {
        "id": str(row.id), "creator": summary(db, row.creator_id), "title": row.title, "description": row.description,
        "capacity": row.capacity, "durationMinutes": row.duration_minutes, "tags": list(tags), "status": row.status,
        "startedAt": row.started_at.isoformat() if row.started_at else None,
        "members": [{"user": summary(db, r.user_id), "status": r.status} for r in members],
    }


def _member_status(db: Session, activity_id, user_id):
    return db.execute(text("select status from activity_members where activity_id = :a and user_id = :u"),
                      {"a": activity_id, "u": user_id}).scalar()


def _others_to_notify(db: Session, row, actor):
    return db.execute(text("select user_id from activity_members where activity_id = :a and status = 'joined' and user_id <> :u"),
                      {"a": row.id, "u": actor}).scalars().all()


@router.get("/activities")
def list_activities(status: ActivityStatus | None = None, m: Member = Depends(current_member), db: Session = Depends(get_db)):
    rows = db.execute(text("select * from activities where organization_id = :o and kind = 'activity' "
                           "and (cast(:s as text) is null or status = :s) order by created_at desc"),
                      {"o": m.org_id, "s": status}).all()
    return [_view(db, r) for r in rows]


@router.post("/activities", status_code=201)
def create_activity(body: ActivityIn, m: Member = Depends(current_member), db: Session = Depends(get_db)):
    row = db.execute(text("insert into activities (organization_id, creator_id, title, description, capacity, duration_minutes) "
                          "values (:o, :u, :t, :d, :c, :m) returning *"),
                     {"o": m.org_id, "u": m.user_id, "t": body.title, "d": body.description, "c": body.capacity,
                      "m": body.durationMinutes}).one()
    db.execute(text("insert into activity_members (activity_id, user_id, status, joined_at) values (:a, :u, 'joined', now())"),
               {"a": row.id, "u": m.user_id})
    for name in body.tags:
        db.execute(text("insert into activity_tags (activity_id, tag_id) values (:a, :t) on conflict do nothing"),
                   {"a": row.id, "t": _tag_id(db, name)})
    db.commit()
    return _view(db, row)


@router.get("/activities/{activity_id}")
def get_activity(activity_id: uuid.UUID, m: Member = Depends(current_member), db: Session = Depends(get_db)):
    return _view(db, _load(db, m.org_id, activity_id))


@router.patch("/activities/{activity_id}")
def update_activity(activity_id: uuid.UUID, body: StatusIn, m: Member = Depends(current_member), db: Session = Depends(get_db)):
    row = _load(db, m.org_id, activity_id, lock=True)
    if str(row.creator_id) != str(m.user_id):
        raise ApiError(403, "FORBIDDEN", "作成者だけが状態を変更できます")
    if body.status not in TRANSITIONS.get(row.status, set()):
        raise ApiError(409, "INVALID_STATE", "この状態には変更できません")
    row = db.execute(text("update activities set status = :s, started_at = case when :s = 'in_progress' then now() else started_at end "
                          "where id = :a returning *"), {"s": body.status, "a": row.id}).one()
    actor = _name(db, m.user_id)
    for uid in _others_to_notify(db, row, m.user_id):
        _notify(db, m.org_id, uid, "activity_updated", {"activityId": str(row.id), "actorName": actor})
    db.commit()
    return _view(db, row)


@router.put("/activities/{activity_id}/participation")
def participate(activity_id: uuid.UUID, body: ParticipationIn, m: Member = Depends(current_member), db: Session = Depends(get_db)):
    row = _load(db, m.org_id, activity_id, lock=True)
    current = _member_status(db, row.id, m.user_id)
    if body.joined:
        if row.status != "open":
            raise ApiError(409, "INVALID_STATE", "募集中の活動ではありません")
        if current == "joined":
            raise ApiError(409, "ALREADY_JOINED", "すでに参加しています")
        count = db.execute(text("select count(*) from activity_members where activity_id = :a and status = 'joined'"),
                           {"a": row.id}).scalar()
        if count >= row.capacity:
            raise ApiError(409, "ACTIVITY_FULL", "定員に達しています")
        db.execute(text("insert into activity_members (activity_id, user_id, status, joined_at) values (:a, :u, 'joined', now()) "
                        "on conflict (activity_id, user_id) do update set status = 'joined', joined_at = now()"),
                   {"a": row.id, "u": m.user_id})
    else:
        if str(row.creator_id) == str(m.user_id):
            raise ApiError(409, "INVALID_STATE", "作成者は辞退できません。中止を使ってください")
        if row.status not in ("open", "in_progress"):
            raise ApiError(409, "INVALID_STATE", "終了した活動です")
        if current not in ("joined", "invited"):
            raise ApiError(409, "INVALID_STATE", "参加していません")
        db.execute(text("update activity_members set status = 'declined', joined_at = null where activity_id = :a and user_id = :u"),
                   {"a": row.id, "u": m.user_id})
    db.commit()
    return _view(db, row)


@router.post("/activities/{activity_id}/invitations")
def invite(activity_id: uuid.UUID, body: InvitationIn, m: Member = Depends(current_member), db: Session = Depends(get_db)):
    row = _load(db, m.org_id, activity_id, lock=True)
    if _member_status(db, row.id, m.user_id) != "joined":
        raise ApiError(403, "FORBIDDEN", "参加者だけが招待できます")
    if row.status != "open":
        raise ApiError(409, "INVALID_STATE", "募集中の活動ではありません")
    actor = _name(db, m.user_id)
    for uid in dict.fromkeys(body.userIds):
        ok = db.execute(text("select 1 from memberships where user_id = :u and organization_id = :o and status = 'active'"),
                        {"u": uid, "o": m.org_id}).first()
        if not ok:
            raise ApiError(404, "NOT_FOUND", "メンバーが見つかりません")
        if _member_status(db, row.id, uid) in ("joined", "invited"):
            continue
        db.execute(text("insert into activity_members (activity_id, user_id, status) values (:a, :u, 'invited') "
                        "on conflict (activity_id, user_id) do update set status = 'invited', joined_at = null"),
                   {"a": row.id, "u": uid})
        _notify(db, m.org_id, uid, "invitation", {"activityId": str(row.id), "actorName": actor})
    db.commit()
    return _view(db, row)


def _post_view(db: Session, r) -> dict:
    return {"id": str(r.id), "author": summary(db, r.author_id), "kind": r.kind, "content": r.content,
            "createdAt": r.created_at.isoformat()}


@router.get("/activities/{activity_id}/posts")
def list_posts(activity_id: uuid.UUID, m: Member = Depends(current_member), db: Session = Depends(get_db)):
    row = _load(db, m.org_id, activity_id)
    if _member_status(db, row.id, m.user_id) != "joined":
        raise ApiError(403, "FORBIDDEN", "参加者だけが見られます")
    rows = db.execute(text("select * from activity_posts where activity_id = :a order by created_at, id"), {"a": row.id}).all()
    return [_post_view(db, r) for r in rows]


@router.post("/activities/{activity_id}/posts", status_code=201)
def create_post(activity_id: uuid.UUID, body: PostIn, m: Member = Depends(current_member), db: Session = Depends(get_db)):
    row = _load(db, m.org_id, activity_id)
    if _member_status(db, row.id, m.user_id) != "joined":
        raise ApiError(403, "FORBIDDEN", "参加者だけが投稿できます")
    if row.status in ("completed", "cancelled"):
        raise ApiError(409, "INVALID_STATE", "終了した活動には投稿できません")
    r = db.execute(text("insert into activity_posts (activity_id, author_id, kind, content) values (:a, :u, :k, :c) returning *"),
                   {"a": row.id, "u": m.user_id, "k": body.kind, "c": body.content}).one()
    db.commit()
    return _post_view(db, r)
