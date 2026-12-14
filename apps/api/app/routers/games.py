import uuid
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db import get_db
from app.errors import ApiError
from app.security import Member, current_member
from app.views import summary

router = APIRouter(prefix="/api/v1")

GameType = Literal["meeting", "telephone", "relay"]
TITLES = {"meeting": "時間差チーム会議", "telephone": "伝言ゲーム", "relay": "共同制作バトン"}
MEETING_MINUTES = 5


class GameIn(BaseModel):
    type: GameType
    prompt: str = Field(min_length=1, max_length=200)
    capacity: int = Field(default=6, ge=2, le=20)


class ActionIn(BaseModel):
    action: Literal["join", "start", "submit", "finish"]
    content: str | None = Field(default=None, max_length=500)
    version: int


def _load(db: Session, org, game_id, lock: bool = False):
    row = db.execute(text("select g.*, a.creator_id, a.capacity, a.organization_id from game_sessions g "
                          "join activities a on a.id = g.activity_id where g.id = :g and a.organization_id = :o"
                          + (" for update of g" if lock else "")), {"g": game_id, "o": org}).first()
    if not row:
        raise ApiError(404, "NOT_FOUND", "ゲームが見つかりません")
    return row


def _players(db: Session, activity_id) -> list:
    return db.execute(text("select user_id from activity_members where activity_id = :a and status = 'joined' "
                           "order by joined_at, user_id"), {"a": activity_id}).scalars().all()


def _turns(db: Session, game_id) -> list:
    return db.execute(text("select user_id, turn_index, content from game_turns where session_id = :g order by turn_index"),
                      {"g": game_id}).all()


def _expire(db: Session, row):
    """meeting: the first read after the deadline finishes the game."""
    if row.game_type == "meeting" and row.state == "playing":
        done = db.execute(text("update game_sessions set state = 'finished', version = version + 1 "
                               "where id = :g and state = 'playing' and deadline <= now() returning id"), {"g": row.id}).first()
        if done:
            db.execute(text("update activities set status = 'completed' where id = :a"), {"a": row.activity_id})
            db.commit()
            return _load(db, row.organization_id, row.id)
    return row


def _view(db: Session, row, me) -> dict:
    players = [str(p) for p in _players(db, row.activity_id)]
    turns = _turns(db, row.id)
    me = str(me)
    current = None
    if row.state == "playing" and row.game_type != "meeting" and len(turns) < len(players):
        current = players[len(turns)]
    if row.state == "finished":
        visible = turns
    elif row.game_type == "meeting":
        visible = [t for t in turns if str(t.user_id) == me]
    elif row.game_type == "telephone":
        visible = turns[-1:] if current == me else []
    else:
        visible = turns
    prompt = row.prompt
    if row.game_type == "telephone" and row.state != "finished" and not (players and players[0] == me):
        prompt = ""
    return {
        "id": str(row.id), "activityId": str(row.activity_id), "type": row.game_type, "prompt": prompt,
        "state": row.state, "version": row.version, "deadline": row.deadline.isoformat() if row.deadline else None,
        "creatorId": str(row.creator_id), "capacity": row.capacity,
        "players": [summary(db, p) for p in players], "currentUserId": current,
        "turns": [{"userId": str(t.user_id), "index": t.turn_index, "content": t.content} for t in visible],
    }


@router.get("/games")
def list_games(m: Member = Depends(current_member), db: Session = Depends(get_db)):
    ids = db.execute(text("select g.id from game_sessions g join activities a on a.id = g.activity_id "
                          "where a.organization_id = :o order by a.created_at desc"), {"o": m.org_id}).scalars().all()
    return [_view(db, _expire(db, _load(db, m.org_id, i)), m.user_id) for i in ids]


@router.post("/games", status_code=201)
def create_game(body: GameIn, m: Member = Depends(current_member), db: Session = Depends(get_db)):
    prompt = body.prompt.strip()
    if not prompt:
        raise ApiError(400, "VALIDATION_ERROR", "お題を入力してください")
    act = db.execute(text("insert into activities (organization_id, creator_id, kind, title, description, capacity, duration_minutes) "
                          "values (:o, :u, 'game', :t, :d, :c, :m) returning id"),
                     {"o": m.org_id, "u": m.user_id, "t": TITLES[body.type], "d": prompt, "c": body.capacity,
                      "m": MEETING_MINUTES if body.type == "meeting" else 15}).scalar()
    db.execute(text("insert into activity_members (activity_id, user_id, status, joined_at) values (:a, :u, 'joined', now())"),
               {"a": act, "u": m.user_id})
    gid = db.execute(text("insert into game_sessions (activity_id, game_type, prompt) values (:a, :t, :p) returning id"),
                     {"a": act, "t": body.type, "p": prompt}).scalar()
    db.commit()
    return _view(db, _load(db, m.org_id, gid), m.user_id)


@router.get("/games/{game_id}")
def get_game(game_id: uuid.UUID, m: Member = Depends(current_member), db: Session = Depends(get_db)):
    return _view(db, _expire(db, _load(db, m.org_id, game_id)), m.user_id)


@router.post("/games/{game_id}/actions")
def act(game_id: uuid.UUID, body: ActionIn, m: Member = Depends(current_member), db: Session = Depends(get_db)):
    row = _load(db, m.org_id, game_id, lock=True)
    if row.game_type == "meeting" and row.state == "playing" and row.deadline and body.action == "submit":
        if db.execute(text("select now() >= :d"), {"d": row.deadline}).scalar():
            raise ApiError(409, "INVALID_STATE", "時間切れです")
    if body.version != row.version:
        raise ApiError(409, "VERSION_CONFLICT", "画面が古くなっています。もう一度読み込んでください")
    me = str(m.user_id)
    players = [str(p) for p in _players(db, row.activity_id)]
    is_creator = str(row.creator_id) == me
    finish = False

    if body.action == "join":
        if row.state != "waiting":
            raise ApiError(409, "INVALID_STATE", "待機中のゲームではありません")
        if me in players:
            raise ApiError(409, "ALREADY_JOINED", "すでに参加しています")
        if len(players) >= row.capacity:
            raise ApiError(409, "ACTIVITY_FULL", "定員に達しています")
        db.execute(text("insert into activity_members (activity_id, user_id, status, joined_at) values (:a, :u, 'joined', clock_timestamp()) "
                        "on conflict (activity_id, user_id) do update set status = 'joined', joined_at = clock_timestamp()"),
                   {"a": row.activity_id, "u": m.user_id})
    elif body.action == "start":
        if not is_creator:
            raise ApiError(403, "FORBIDDEN", "作成者だけが開始できます")
        if row.state != "waiting":
            raise ApiError(409, "INVALID_STATE", "待機中のゲームではありません")
        if len(players) < 2:
            raise ApiError(409, "INVALID_STATE", "2人以上で開始できます")
        db.execute(text("update game_sessions set state = 'playing', deadline = case when game_type = 'meeting' "
                        "then now() + make_interval(mins => :m) end where id = :g"), {"g": row.id, "m": MEETING_MINUTES})
        db.execute(text("update activities set status = 'in_progress', started_at = now() where id = :a"), {"a": row.activity_id})
    elif body.action == "submit":
        content = (body.content or "").strip()
        if not content:
            raise ApiError(400, "VALIDATION_ERROR", "回答を入力してください")
        if row.state != "playing":
            raise ApiError(409, "INVALID_STATE", "進行中のゲームではありません")
        if me not in players:
            raise ApiError(403, "FORBIDDEN", "参加者ではありません")
        turns = _turns(db, row.id)
        if any(str(t.user_id) == me for t in turns):
            raise ApiError(409, "NOT_YOUR_TURN", "すでに回答しています")
        if row.game_type != "meeting" and players[len(turns)] != me:
            raise ApiError(409, "NOT_YOUR_TURN", "あなたの番ではありません")
        db.execute(text("insert into game_turns (session_id, user_id, turn_index, content) values (:g, :u, :i, :c)"),
                   {"g": row.id, "u": m.user_id, "i": len(turns), "c": content})
        finish = len(turns) + 1 >= len(players)
    else:
        if not is_creator:
            raise ApiError(403, "FORBIDDEN", "作成者だけが終了できます")
        if row.state != "playing":
            raise ApiError(409, "INVALID_STATE", "進行中のゲームではありません")
        finish = True

    if finish:
        db.execute(text("update game_sessions set state = 'finished' where id = :g"), {"g": row.id})
        db.execute(text("update activities set status = 'completed' where id = :a"), {"a": row.activity_id})
    db.execute(text("update game_sessions set version = version + 1 where id = :g"), {"g": row.id})
    db.commit()
    return _view(db, _load(db, m.org_id, game_id), m.user_id)
