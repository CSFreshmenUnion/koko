import hashlib
import unicodedata
import uuid
from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db import get_db
from app.errors import ApiError
from app.security import Member, current_member, current_user_id
from app.views import connection_view, me_view, summary, tags_of

router = APIRouter(prefix="/api/v1")

TagKind = Literal["hobby", "interest", "skill", "learning"]


def normalize_tag(name: str) -> str:
    return unicodedata.normalize("NFKC", name).strip()


class TagIn(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    kind: TagKind
    visibility: Literal["org", "private"] = "org"

    @field_validator("name")
    @classmethod
    def _norm(cls, v: str) -> str:
        v = normalize_tag(v)
        if not 1 <= len(v) <= 20:
            raise ValueError("タグは1〜20文字です")
        return v


class MeIn(BaseModel):
    displayName: str | None = Field(default=None, min_length=1, max_length=30)
    bio: str | None = Field(default=None, max_length=500)
    avatarUrl: str | None = Field(default=None, max_length=500)
    tags: list[TagIn] | None = Field(default=None, max_length=30)

    @field_validator("displayName")
    @classmethod
    def _strip(cls, v):
        if v is not None and not v.strip():
            raise ValueError("表示名を入力してください")
        return v.strip() if v else v


def _tag_id(db: Session, name: str):
    existing = db.execute(text("select id from tags where lower(name) = lower(:n)"), {"n": name}).scalar()
    if existing:
        return existing
    return db.execute(text("insert into tags (name) values (:n) on conflict (name) do update set name = excluded.name returning id"),
                      {"n": name}).scalar()


@router.patch("/me")
def update_me(body: MeIn, m: Member = Depends(current_member), db: Session = Depends(get_db)):
    fields = {"display_name": body.displayName, "bio": body.bio, "avatar_url": body.avatarUrl}
    for column, value in fields.items():
        if value is not None:
            db.execute(text(f"update users set {column} = :v where id = :u"), {"v": value, "u": m.user_id})
    if body.displayName is not None:
        db.execute(text("update users set profile_completed = true where id = :u"), {"u": m.user_id})
    if body.tags is not None:
        db.execute(text("delete from user_tags where user_id = :u and organization_id = :o"), {"u": m.user_id, "o": m.org_id})
        seen = set()
        for tag in body.tags:
            tid = _tag_id(db, tag.name)
            if (tid, tag.kind) in seen:
                continue
            seen.add((tid, tag.kind))
            db.execute(text("insert into user_tags (organization_id, user_id, tag_id, kind, visibility) values (:o, :u, :t, :k, :v)"),
                       {"o": m.org_id, "u": m.user_id, "t": tid, "k": tag.kind, "v": tag.visibility})
    db.commit()
    return me_view(db, m.user_id)


@router.get("/tags")
def list_tags(m: Member = Depends(current_member), db: Session = Depends(get_db)):
    return db.execute(text("select distinct t.name from tags t join user_tags ut on ut.tag_id = t.id "
                           "where ut.organization_id = :o and ut.visibility = 'org' order by t.name"), {"o": m.org_id}).scalars().all()


def _member_ids(db: Session, org) -> list:
    return db.execute(text("select user_id from memberships where organization_id = :o and status = 'active'"), {"o": org}).scalars().all()


@router.get("/members")
def search_members(q: str | None = Query(default=None, max_length=50), tag: str | None = Query(default=None, max_length=40),
                   m: Member = Depends(current_member), db: Session = Depends(get_db)):
    rows = db.execute(text("""
        select u.id from users u join memberships ms on ms.user_id = u.id and ms.organization_id = :o and ms.status = 'active'
        where (cast(:q as text) is null or u.display_name ilike '%' || :q || '%' or exists (
                 select 1 from user_tags ut join tags t on t.id = ut.tag_id
                 where ut.user_id = u.id and ut.organization_id = :o and ut.visibility = 'org' and t.name ilike '%' || :q || '%'))
          and (cast(:tag as text) is null or exists (
                 select 1 from user_tags ut join tags t on t.id = ut.tag_id
                 where ut.user_id = u.id and ut.organization_id = :o and ut.visibility = 'org' and lower(t.name) = lower(:tag)))
        order by u.display_name"""),
        {"o": m.org_id, "q": q.strip() if q and q.strip() else None, "tag": normalize_tag(tag) if tag else None})
    return [summary(db, r.id) for r in rows]


def _require_member(db: Session, org, user_id) -> None:
    ok = db.execute(text("select 1 from memberships where organization_id = :o and user_id = :u and status = 'active'"),
                    {"o": org, "u": user_id}).first()
    if not ok:
        raise ApiError(404, "NOT_FOUND", "メンバーが見つかりません")


@router.get("/members/{user_id}")
def get_member(user_id: uuid.UUID, m: Member = Depends(current_member), db: Session = Depends(get_db)):
    _require_member(db, m.org_id, user_id)
    u = db.execute(text("select bio from users where id = :u"), {"u": user_id}).one()
    conn = db.execute(text("""select * from connections where organization_id = :o and
        least(requester_id, recipient_id) = least(cast(:a as uuid), cast(:b as uuid)) and
        greatest(requester_id, recipient_id) = greatest(cast(:a as uuid), cast(:b as uuid))"""),
        {"o": m.org_id, "a": str(m.user_id), "b": str(user_id)}).first()
    return {**summary(db, user_id), "bio": u.bio, "connection": connection_view(db, conn, m.user_id) if conn else None}


# --- recommendations (F04) ---

REASONS = {"teach_me": ("{}を教えてもらえるかも", 3), "teach_them": ("{}を教えられるかも", 2), "common": ("{}に興味がある", 1)}


@router.get("/recommendations/members")
def recommend(m: Member = Depends(current_member), db: Session = Depends(get_db)):
    def tagset(user_id, kinds, private):
        return {t["name"].lower(): t["name"] for t in tags_of(db, user_id, private) if t["kind"] in kinds}

    my_learning, my_skill = tagset(m.user_id, {"learning"}, True), tagset(m.user_id, {"skill"}, True)
    my_common = tagset(m.user_id, {"hobby", "interest"}, True)
    excluded = set(db.execute(text("select case when requester_id = :u then recipient_id else requester_id end from connections "
                                   "where organization_id = :o and (requester_id = :u or recipient_id = :u)"),
                              {"u": m.user_id, "o": m.org_id}).scalars().all())
    today = date.today().isoformat()
    results = []
    for uid in _member_ids(db, m.org_id):
        if uid == m.user_id or uid in excluded:
            continue
        reasons = []
        for key, mine, theirs_kinds in (("teach_me", my_learning, {"skill"}), ("teach_them", my_skill, {"learning"}),
                                        ("common", my_common, {"hobby", "interest"})):
            theirs = tagset(uid, theirs_kinds, False)
            for k in sorted(set(mine) & set(theirs)):
                text_, pts = REASONS[key]
                reasons.append((pts, text_.format(theirs[k])))
        if not reasons:
            continue
        score = sum(p for p, _ in reasons)
        tiebreak = hashlib.sha256(f"{today}:{m.user_id}:{uid}".encode()).hexdigest()
        reasons.sort(key=lambda r: -r[0])
        results.append((-score, tiebreak, uid, [r for _, r in reasons[:2]]))
    results.sort()
    return [{"member": summary(db, uid), "reasons": reasons} for _, _, uid, reasons in results[:5]]


# --- connections (F05) ---

def _notify(db: Session, org, user_id, type_: str, payload: dict) -> None:
    import json

    db.execute(text("insert into notifications (organization_id, user_id, type, payload) values (:o, :u, :t, cast(:p as jsonb))"),
               {"o": org, "u": user_id, "t": type_, "p": json.dumps(payload, ensure_ascii=False)})


def _name(db: Session, user_id) -> str:
    return db.execute(text("select display_name from users where id = :u"), {"u": user_id}).scalar()


@router.get("/connections")
def list_connections(status: Literal["pending", "accepted"] | None = None, m: Member = Depends(current_member),
                     db: Session = Depends(get_db)):
    rows = db.execute(text("select * from connections where organization_id = :o and (requester_id = :u or recipient_id = :u) "
                           "and (cast(:s as text) is null or status = :s) order by created_at desc"),
                      {"o": m.org_id, "u": m.user_id, "s": status})
    return [connection_view(db, r, m.user_id) for r in rows]


class ConnectionIn(BaseModel):
    recipientId: uuid.UUID


@router.post("/connections", status_code=201)
def create_connection(body: ConnectionIn, m: Member = Depends(current_member), db: Session = Depends(get_db)):
    if str(body.recipientId) == str(m.user_id):
        raise ApiError(400, "SELF_CONNECTION", "自分には申請できません")
    _require_member(db, m.org_id, body.recipientId)
    row = db.execute(text("insert into connections (organization_id, requester_id, recipient_id) values (:o, :a, :b) "
                          "on conflict do nothing returning *"), {"o": m.org_id, "a": m.user_id, "b": body.recipientId}).first()
    if not row:
        raise ApiError(409, "DUPLICATE_CONNECTION", "申請済みか、相手から申請が届いています")
    _notify(db, m.org_id, body.recipientId, "connection_request", {"connectionId": str(row.id), "actorName": _name(db, m.user_id)})
    db.commit()
    return connection_view(db, row, m.user_id)


class ConnectionAction(BaseModel):
    action: Literal["accept", "reject", "remove"]


@router.patch("/connections/{connection_id}")
def update_connection(connection_id: uuid.UUID, body: ConnectionAction, m: Member = Depends(current_member),
                      db: Session = Depends(get_db)):
    row = db.execute(text("select * from connections where id = :i and organization_id = :o and (requester_id = :u or recipient_id = :u) for update"),
                     {"i": connection_id, "o": m.org_id, "u": m.user_id}).first()
    if not row:
        raise ApiError(404, "NOT_FOUND", "申請が見つかりません")
    if body.action == "remove":
        if row.status != "accepted":
            raise ApiError(409, "INVALID_STATE", "つながっていません")
        db.execute(text("delete from connections where id = :i"), {"i": row.id})
        db.commit()
        from fastapi import Response

        return Response(status_code=204)
    if str(row.recipient_id) != str(m.user_id):
        raise ApiError(403, "FORBIDDEN", "申請を受けた人だけが操作できます")
    if row.status != "pending":
        raise ApiError(409, "INVALID_STATE", "この申請はすでに処理されています")
    if body.action == "reject":
        db.execute(text("delete from connections where id = :i"), {"i": row.id})
        db.commit()
        view = connection_view(db, row, m.user_id)
        return {**view, "status": "rejected"}
    row = db.execute(text("update connections set status = 'accepted' where id = :i returning *"), {"i": row.id}).first()
    _notify(db, m.org_id, row.requester_id, "connection_accepted", {"connectionId": str(row.id), "actorName": _name(db, m.user_id)})
    db.commit()
    return connection_view(db, row, m.user_id)


# --- graph (F03) ---

@router.get("/graph")
def graph(scope: Literal["self", "all"] = "all", tag: str | None = Query(default=None, max_length=40),
          m: Member = Depends(current_member), db: Session = Depends(get_db)):
    edges = db.execute(text("select requester_id, recipient_id from connections where organization_id = :o and status = 'accepted'"),
                       {"o": m.org_id}).all()
    members = set(_member_ids(db, m.org_id))
    if scope == "self":
        nodes = {m.user_id} | {b if a == m.user_id else a for a, b in edges if m.user_id in (a, b)}
    else:
        nodes = members
    nodes &= members
    matched = set()
    if tag:
        matched = set(db.execute(text("select ut.user_id from user_tags ut join tags t on t.id = ut.tag_id where ut.organization_id = :o "
                                      "and ut.visibility = 'org' and lower(t.name) = lower(:t)"),
                                 {"o": m.org_id, "t": normalize_tag(tag)}).scalars().all())
    out_nodes = []
    for uid in sorted(nodes, key=str):
        u = db.execute(text("select display_name, avatar_url from users where id = :u"), {"u": uid}).one()
        out_nodes.append({"id": str(uid), "displayName": u.display_name, "avatarUrl": u.avatar_url,
                          "isMe": uid == m.user_id, "highlighted": (uid in matched) if tag else True})
    out_edges = [{"source": str(a), "target": str(b), "type": "confirmed"} for a, b in edges if a in nodes and b in nodes]
    return {"nodes": out_nodes, "edges": out_edges}
