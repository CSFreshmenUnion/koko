from app.routers import auth


def test_unauthenticated_is_401(make_client):
    res = make_client().get("/api/v1/me")
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "UNAUTHENTICATED"


def test_join_then_join_again(make_client):
    c = make_client("new-user", "新入生")
    assert c.get("/api/v1/me").json()["organization"] is None
    res = c.post("/api/v1/organizations/join", json={"inviteCode": " demo-2026 "})
    assert res.status_code == 200
    assert res.json()["organization"]["name"] == "サンプル研究会"
    again = c.post("/api/v1/organizations/join", json={"inviteCode": "DEMO-2026"})
    assert again.status_code == 409 and again.json()["error"]["code"] == "ALREADY_JOINED"


def test_wrong_invite_code(make_client):
    res = make_client("x").post("/api/v1/organizations/join", json={"inviteCode": "nope"})
    assert res.status_code == 404 and res.json()["error"]["code"] == "INVALID_INVITE_CODE"


def test_validation_error_is_400(make_client):
    res = make_client("x").post("/api/v1/organizations/join", json={})
    assert res.status_code == 400 and res.json()["error"]["code"] == "VALIDATION_ERROR"


def test_seed_user_is_member(make_client):
    me = make_client("seed-0").get("/api/v1/me").json()
    assert me["displayName"] == "あおい" and me["organization"] is not None
    assert {"name": "React", "kind": "skill", "visibility": "org"} in me["tags"]


def test_invalid_google_token(make_client, monkeypatch):
    def reject(_):
        raise auth.ApiError(401, "UNAUTHENTICATED", "x")

    monkeypatch.setattr(auth, "verify_google_token", reject)
    assert make_client().post("/api/v1/auth/google", json={"credential": "bad"}).status_code == 401


def test_google_login_creates_user(make_client, monkeypatch):
    monkeypatch.setattr(auth, "verify_google_token", lambda _: {"sub": "g-1", "name": "グーグル太郎", "picture": None})
    c = make_client()
    res = c.post("/api/v1/auth/google", json={"credential": "ok"})
    assert res.status_code == 200 and res.json()["displayName"] == "グーグル太郎"
    assert c.get("/api/v1/me").status_code == 200


def test_logout(make_client):
    c = make_client("seed-1")
    assert c.post("/api/v1/auth/logout").status_code == 204
    assert c.get("/api/v1/me").status_code == 401


def test_foreign_origin_rejected(make_client):
    c = make_client("seed-1")
    res = c.post("/api/v1/organizations/join", json={"inviteCode": "x"}, headers={"origin": "https://evil.example"})
    assert res.status_code == 403


def test_dev_login_disabled_outside_development(make_client, monkeypatch):
    from app.config import Settings

    monkeypatch.setattr(auth, "settings", Settings(app_env="production"))
    assert make_client().post("/api/v1/auth/dev-login", json={"googleSub": "x"}).status_code == 404
