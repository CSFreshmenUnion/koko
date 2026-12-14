"""No-password sign-in for demos: pick yourself from the member list, or enter a new name.

Anyone can act as any member. Do not use with real personal data.
"""
import uuid

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.errors import ApiError
from app.security import COOKIE, check_origin, current_user_id, new_session, sha256
from app.views import me_view

router = APIRouter(prefix="/api/v1")


def _default_org(db: Session):
    org = db.execute(text("select id from organizations order by name limit 1")).first()
    if not org:
        raise ApiError(500, "INTERNAL_ERROR", "団体がありません。シードデータを投入してください")
    return org.id


@router.get("/auth/users")
def selectable_users(db: Session = Depends(get_db)):
    """Members shown on the sign-in screen."""
    rows = db.execute(text(
        "select u.id, u.display_name, u.avatar_url from users u join memberships m on m.user_id = u.id "
        "where m.status = 'active' order by u.display_name"))
    return [{"id": str(r.id), "displayName": r.display_name, "avatarUrl": r.avatar_url} for r in rows]


class SelectIn(BaseModel):
    userId: uuid.UUID | None = None
    displayName: str | None = Field(default=None, min_length=1, max_length=30)

    @model_validator(mode="after")
    def _one(self):
        if (self.userId is None) == (self.displayName is None):
            raise ValueError("userId か displayName のどちらか一方を指定してください")
        return self


@router.post("/auth/select")
def select_user(body: SelectIn, request: Request, response: Response, db: Session = Depends(get_db)):
    check_origin(request)
    if body.userId:
        user_id = db.execute(text("select id from users where id = :u"), {"u": body.userId}).scalar()
        if not user_id:
            raise ApiError(404, "NOT_FOUND", "メンバーが見つかりません")
    else:
        user_id = db.execute(
            text("insert into users (google_sub, display_name) values (:s, :n) returning id"),
            {"s": f"local-{uuid.uuid4()}", "n": body.displayName.strip()},
        ).scalar()
    db.execute(text("insert into memberships (organization_id, user_id) values (:o, :u) on conflict do nothing"),
               {"o": _default_org(db), "u": user_id})
    token = new_session(db, user_id)
    db.commit()
    response.set_cookie(COOKIE, token, max_age=settings.session_days * 86400, httponly=True,
                        secure=not settings.is_dev, samesite="lax", path="/")
    return me_view(db, user_id)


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
