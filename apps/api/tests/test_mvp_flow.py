"""The MVP flow through HTTP, with tokens checked against a local stand-in for Supabase Auth."""

import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from os import environ
from threading import Thread
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.auth import get_authenticated_user_id
from app.db import create_db_engine, get_db_engine
from app.invitations import issue_invite
from app.main import app

PUBLISHABLE_KEY = "test-publishable-key"
POSTS = "/api/v1/posts"


@pytest.fixture
def auth_users(monkeypatch):
    """Serve GET /auth/v1/user and return the map of accepted tokens to user IDs."""
    users: dict[str, UUID] = {}

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            user_id = users.get(self.headers.get("Authorization", "").removeprefix("Bearer "))
            if self.path != "/auth/v1/user" or self.headers.get("apikey") != PUBLISHABLE_KEY:
                status, payload = 500, {"msg": "unexpected request"}
            elif user_id is None:
                status, payload = 403, {"error_code": "bad_jwt", "msg": "invalid JWT"}
            else:
                status, payload = 200, {"id": str(user_id), "role": "authenticated", "is_anonymous": False}
            body = json.dumps(payload).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setenv("SUPABASE_URL", f"http://127.0.0.1:{server.server_port}")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", PUBLISHABLE_KEY)
    monkeypatch.setenv("SUPABASE_LOCAL_EMAIL_AUTH", "true")
    monkeypatch.setenv("no_proxy", "127.0.0.1")
    try:
        yield users
    finally:
        server.shutdown()
        server.server_close()


class Session:
    """Requests sent with one user's bearer token."""

    def __init__(self, client: TestClient, token: str) -> None:
        self.client = client
        self.headers = {"Authorization": f"Bearer {token}"}

    def request(self, method: str, path: str, status: int = 200, **kwargs):
        response = self.client.request(method, path, headers=self.headers, **kwargs)
        assert response.status_code == status, response.text
        return response.json()

    def get(self, path: str, status: int = 200):
        return self.request("GET", path, status)

    def post(self, path: str, body: dict, status: int = 201):
        return self.request("POST", path, status, json=body)


class Mvp:
    def __init__(self, engine, client: TestClient, auth_users: dict[str, UUID]) -> None:
        self.engine = engine
        self.client = client
        self.auth_users = auth_users
        self.organizations: list[UUID] = []

    def session(self) -> Session:
        token = f"token-{uuid4()}"
        self.auth_users[token] = uuid4()
        return Session(self.client, token)

    def invite(self, name: str) -> str:
        with self.engine.begin() as connection:
            organization_id, code = issue_invite(connection, name=name, organization_id=None)
        self.organizations.append(organization_id)
        return code


@pytest.fixture
def mvp(monkeypatch, auth_users):
    if not environ.get("TEST_DATABASE_URL"):
        pytest.skip("requires a migrated test database")
    monkeypatch.setenv("DATABASE_URL", environ["TEST_DATABASE_URL"])
    assert get_authenticated_user_id not in app.dependency_overrides
    engine = create_db_engine()
    monkeypatch.setitem(app.dependency_overrides, get_db_engine, lambda: engine)
    with TestClient(app) as client:
        state = Mvp(engine, client, auth_users)
        try:
            yield state
        finally:
            try:
                with engine.begin() as connection:
                    connection.execute(
                        text("DELETE FROM organizations WHERE id = ANY(:ids)"), {"ids": state.organizations}
                    )
                    connection.execute(
                        text("DELETE FROM users WHERE id = ANY(:ids)"), {"ids": list(auth_users.values())}
                    )
            finally:
                engine.dispose()


def join(session: Session, code: str, name: str) -> dict:
    first = session.get("/api/v1/me")
    assert first["organization"] is None
    assert first["profileCompleted"] is False
    joined = session.post("/api/v1/organizations/join", {"inviteCode": code}, 200)
    assert joined["organization"] is not None
    saved = session.request("PATCH", "/api/v1/me", json={"displayName": name})
    assert saved["displayName"] == name
    assert saved["profileCompleted"] is True
    assert session.get("/api/v1/me") == saved
    return saved


def ids(page: dict) -> list[str]:
    return [post["id"] for post in page["items"]]


def assert_error(body: dict, code: str) -> None:
    assert body["error"]["code"] == code
    assert body["error"]["message"]


def test_two_members_talk_and_another_organization_cannot_see_it(mvp):
    a, b, c, unjoined = (mvp.session() for _ in range(4))
    code, other_code = mvp.invite("テスト団体1"), mvp.invite("テスト団体2")
    assert_error(a.get(POSTS, 403), "NOT_MEMBER")
    me_a, me_b, me_c = join(a, code, "テストA"), join(b, code, "テストB"), join(c, other_code, "テストC")
    assert me_a["organization"] == me_b["organization"] != me_c["organization"]
    assert len({me_a["id"], me_b["id"], me_c["id"]}) == 3

    root = a.post(POSTS, {"body": "写真をまとめて整理したい", "tags": ["写真", "Python"]})
    assert root["author"]["id"] == me_a["id"]
    assert root["author"]["displayName"] == "テストA"
    assert root["replyToId"] is None and root["rootPostId"] is None
    candidate = b.post(POSTS, {"body": "写真の名前を一括変更した", "tags": ["写真", "開発"]})
    b.post(POSTS, {"body": "共通タグのない投稿", "tags": ["音楽"]})

    related = a.get(f"{POSTS}/{root['id']}/related")
    assert [(item["post"]["id"], item["reason"]["commonTags"]) for item in related] == [
        (candidate["id"], ["写真"])
    ]
    assert related[0]["score"] > 0 and related[0]["reason"]["summary"]

    reply = b.post(POSTS, {"body": "Pythonで整理できたよ", "replyToId": root["id"]})
    nested = a.post(POSTS, {"body": "やり方を知りたい", "replyToId": reply["id"]})
    assert (reply["replyToId"], reply["rootPostId"]) == (root["id"], root["id"])
    assert (nested["replyToId"], nested["rootPostId"]) == (reply["id"], root["id"])

    for session in (a, b):
        feed = session.get(POSTS)
        assert {root["id"], candidate["id"]} <= set(ids(feed))
        assert not {reply["id"], nested["id"]} & set(ids(feed))
        assert ids(session.get(f"{POSTS}/{root['id']}/replies")) == [reply["id"], nested["id"]]
        for post in (root, reply, nested):
            found = session.get(f"{POSTS}/{post['id']}")
            for key in ("id", "body", "author", "createdAt", "replyToId", "rootPostId", "tags"):
                assert found[key] == post[key]

    assert c.get(POSTS)["items"] == []
    for post in (root, reply):
        path = f"{POSTS}/{post['id']}"
        assert_error(c.get(path, 404), "NOT_FOUND")
        assert_error(c.get(f"{path}/replies", 404), "NOT_FOUND")
        assert_error(c.get(f"{path}/related", 404), "NOT_FOUND")
        assert_error(c.post(POSTS, {"body": "他団体からの返信", "replyToId": post["id"]}, 404), "NOT_FOUND")
    outsider_post = c.post(POSTS, {"body": "他団体の投稿", "tags": ["写真", "Python"]})
    after_related = a.get(f"{POSTS}/{root['id']}/related")
    assert after_related[0]["post"]["id"] == candidate["id"]
    assert all(item["post"]["id"] != outsider_post["id"] for item in after_related)
    assert ids(a.get(f"{POSTS}/{root['id']}/replies")) == [reply["id"], nested["id"]]

    invalid = Session(mvp.client, "unknown-token")
    for path in ("/api/v1/me", POSTS, f"{POSTS}/{root['id']}"):
        assert_error(invalid.get(path, 401), "UNAUTHENTICATED")
        response = mvp.client.get(path)
        assert response.status_code == 401
        assert_error(response.json(), "UNAUTHENTICATED")
    assert_error(invalid.post(POSTS, {"body": "無効なトークン"}, 401), "UNAUTHENTICATED")

    assert unjoined.get("/api/v1/me")["organization"] is None
    for path in (POSTS, f"{POSTS}/{root['id']}", f"{POSTS}/{root['id']}/related"):
        assert_error(unjoined.get(path, 403), "NOT_MEMBER")
    assert_error(unjoined.post(POSTS, {"body": "未所属の投稿"}, 403), "NOT_MEMBER")
