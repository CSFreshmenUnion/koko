from sqlalchemy import text
from sqlalchemy.orm import Session


def tags_of(db: Session, user_id, include_private: bool) -> list[dict]:
    rows = db.execute(
        text("select t.name, ut.kind, ut.visibility from user_tags ut join tags t on t.id = ut.tag_id "
             "where ut.user_id = :u and (:p or ut.visibility = 'org') order by ut.kind, t.name"),
        {"u": user_id, "p": include_private},
    )
    return [{"name": r.name, "kind": r.kind, "visibility": r.visibility} for r in rows]


def summary(db: Session, user_id) -> dict:
    u = db.execute(text("select id, display_name, avatar_url from users where id = :u"), {"u": user_id}).one()
    return {"id": str(u.id), "displayName": u.display_name, "avatarUrl": u.avatar_url,
            "tags": tags_of(db, user_id, include_private=False)}


def connection_view(db: Session, row, me) -> dict:
    other = row.recipient_id if str(row.requester_id) == str(me) else row.requester_id
    return {"id": str(row.id), "requesterId": str(row.requester_id), "recipientId": str(row.recipient_id),
            "status": row.status, "other": summary(db, other)}


def me_view(db: Session, user_id) -> dict:
    u = db.execute(text("select id, display_name, avatar_url, bio, profile_completed from users where id = :u"),
                   {"u": user_id}).one()
    org = db.execute(
        text("select o.id, o.name from memberships m join organizations o on o.id = m.organization_id "
             "where m.user_id = :u and m.status = 'active'"), {"u": user_id}).first()
    return {
        "id": str(u.id), "displayName": u.display_name, "avatarUrl": u.avatar_url, "bio": u.bio,
        "tags": tags_of(db, user_id, include_private=True),
        "organization": {"id": str(org.id), "name": org.name} if org else None,
        "profileCompleted": u.profile_completed,
    }
