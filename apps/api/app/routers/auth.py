import unicodedata

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.errors import ApiError
from app.security import COOKIE, check_origin, current_user_id, new_session, sha256
from app.views import me_view

router = APIRouter(prefix="/api/v1")


def verify_google_token(credential: str) -> dict:
    """Return the verified ID token claims. Replaced in tests."""
    if not settings.google_client_id:
        raise ApiError(401, "UNAUTHENTICATED", "Google ログインが設定されていません")
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token

    try:
        return id_token.verify_oauth2_token(credential, google_requests.Request(), settings.google_client_id)
    except ValueError as exc:
        raise ApiError(401, "UNAUTHENTICATED", "Google の認証に失敗しました") from exc


def _set_cookie(response: Response, token: str) -> None:
    response.set_cookie(COOKIE, token, max_age=settings.session_days * 86400, httponly=True,
                        secure=not settings.is_dev, samesite="lax", path="/")


def _login(db: Session, response: Response, sub: str, name: str, picture: str | None) -> dict:
    user_id = db.execute(
        text("insert into users (google_sub, display_name, avatar_url) values (:s, :n, :a) "
             "on conflict (google_sub) do update set google_sub = excluded.google_sub returning id"),
        {"s": sub, "n": name[:30], "a": picture},
    ).scalar()
    _set_cookie(response, new_session(db, user_id))
    db.commit()
    return me_view(db, user_id)


class GoogleIn(BaseModel):
    credential: str = Field(min_length=1)


@router.post("/auth/google")
def login_google(body: GoogleIn, request: Request, response: Response, db: Session = Depends(get_db)):
    check_origin(request)
    claims = verify_google_token(body.credential)
    return _login(db, response, claims["sub"], claims.get("name") or "メンバー", claims.get("picture"))


class DevLoginIn(BaseModel):
    googleSub: str = Field(min_length=1, max_length=100)
    displayName: str = Field(default="テストユーザー", min_length=1, max_length=30)


@router.post("/auth/dev-login", include_in_schema=False)
def dev_login(body: DevLoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    """Development only: sign in without Google (seed users are seed-0 .. seed-5)."""
    if not settings.is_dev:
        raise ApiError(404, "NOT_FOUND", "Not Found")
    check_origin(request)
    return _login(db, response, body.googleSub, body.displayName, None)


@router.post("/auth/logout", status_code=204)
def logout(request: Request, db: Session = Depends(get_db), _=Depends(current_user_id)):
    db.execute(text("delete from sessions where token_hash = :h"), {"h": sha256(request.cookies[COOKIE])})
    db.commit()
    response = Response(status_code=204)
    response.delete_cookie(COOKIE, path="/")
    return response


@router.get("/me")
def get_me(user_id=Depends(current_user_id), db: Session = Depends(get_db)):
    return me_view(db, user_id)


class JoinIn(BaseModel):
    inviteCode: str = Field(min_length=1, max_length=100)


def normalize_code(code: str) -> str:
    return unicodedata.normalize("NFKC", code).strip().upper()


@router.post("/organizations/join")
def join(body: JoinIn, user_id=Depends(current_user_id), db: Session = Depends(get_db)):
    org = db.execute(text("select id from organizations where invite_code_hash = :h"),
                     {"h": sha256(normalize_code(body.inviteCode))}).first()
    if not org:
        raise ApiError(404, "INVALID_INVITE_CODE", "招待コードが違います")
    try:
        db.execute(text("insert into memberships (organization_id, user_id) values (:o, :u)"), {"o": org.id, "u": user_id})
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ApiError(409, "ALREADY_JOINED", "すでに参加しています") from exc
    return me_view(db, user_id)
