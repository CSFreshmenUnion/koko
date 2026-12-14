import hashlib
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from fastapi import Cookie, Depends, Request
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.errors import ApiError

COOKIE = "session"
UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}


def sha256(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def new_session(db: Session, user_id) -> str:
    token = secrets.token_urlsafe(32)
    expires = datetime.now(timezone.utc) + timedelta(days=settings.session_days)
    db.execute(text("insert into sessions (token_hash, user_id, expires_at) values (:h, :u, :e)"),
               {"h": sha256(token), "u": user_id, "e": expires})
    return token


def check_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    if request.method in UNSAFE and origin and origin != settings.app_origin:
        raise ApiError(403, "FORBIDDEN", "許可されていない送信元です")


def current_user_id(request: Request, session: str | None = Cookie(default=None), db: Session = Depends(get_db)):
    check_origin(request)
    if not session:
        raise ApiError(401, "UNAUTHENTICATED", "ログインしてください")
    row = db.execute(text("select user_id from sessions where token_hash = :h and expires_at > now()"),
                     {"h": sha256(session)}).first()
    if not row:
        raise ApiError(401, "UNAUTHENTICATED", "ログインしてください")
    return row.user_id


@dataclass(frozen=True)
class Member:
    user_id: object
    org_id: object


def current_member(user_id=Depends(current_user_id), db: Session = Depends(get_db)) -> Member:
    row = db.execute(text("select organization_id from memberships where user_id = :u and status = 'active'"),
                     {"u": user_id}).first()
    if not row:
        raise ApiError(403, "NOT_MEMBER", "団体に参加してください")
    return Member(user_id, row.organization_id)
