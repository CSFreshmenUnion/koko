import uuid
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db import get_db
from app.errors import ApiError
from app.security import Member, current_member

router = APIRouter(prefix="/api/v1")


class ReadIn(BaseModel):
    read: Literal[True]


def _view(r) -> dict:
    return {"id": str(r.id), "type": r.type, "payload": r.payload,
            "readAt": r.read_at.isoformat() if r.read_at else None, "createdAt": r.created_at.isoformat()}


@router.get("/notifications")
def list_notifications(m: Member = Depends(current_member), db: Session = Depends(get_db)):
    rows = db.execute(text("select * from notifications where user_id = :u and organization_id = :o "
                           "order by created_at desc, id limit 50"), {"u": m.user_id, "o": m.org_id}).all()
    return [_view(r) for r in rows]


@router.patch("/notifications/{notification_id}")
def mark_read(notification_id: uuid.UUID, body: ReadIn, m: Member = Depends(current_member), db: Session = Depends(get_db)):
    row = db.execute(text("update notifications set read_at = coalesce(read_at, now()) where id = :i and user_id = :u returning *"),
                     {"i": notification_id, "u": m.user_id}).first()
    if not row:
        raise ApiError(404, "NOT_FOUND", "通知が見つかりません")
    db.commit()
    return _view(row)
