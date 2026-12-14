def _users(c):
    return {u["displayName"]: u["id"] for u in c.get("/api/v1/auth/users").json()}


def test_unauthenticated_is_401(make_client):
    res = make_client().get("/api/v1/me")
    assert res.status_code == 401 and res.json()["error"]["code"] == "UNAUTHENTICATED"


def test_user_list_has_seed_members(make_client):
    assert {"あおい", "みなと"} <= set(_users(make_client()))


def test_select_existing_member(make_client):
    c = make_client()
    res = c.post("/api/v1/auth/select", json={"userId": _users(c)["あおい"]})
    assert res.status_code == 200 and res.json()["displayName"] == "あおい"
    me = c.get("/api/v1/me").json()
    assert me["organization"]["name"] == "サンプル研究会"
    assert {"name": "React", "kind": "skill", "visibility": "org"} in me["tags"]


def test_new_name_joins_organization(make_client):
    c = make_client()
    res = c.post("/api/v1/auth/select", json={"displayName": " 新入生 "})
    assert res.status_code == 200 and res.json()["displayName"] == "新入生"
    assert res.json()["organization"] is not None
    assert "新入生" in _users(c)


def test_select_validation(make_client):
    c = make_client()
    assert c.post("/api/v1/auth/select", json={}).status_code == 400
    assert c.post("/api/v1/auth/select", json={"displayName": "x" * 31}).status_code == 400
    res = c.post("/api/v1/auth/select", json={"userId": "00000000-0000-0000-0000-000000000000"})
    assert res.status_code == 404


def test_logout(make_client):
    c = make_client("あおい")
    assert c.post("/api/v1/auth/logout").status_code == 204
    assert c.get("/api/v1/me").status_code == 401


def test_foreign_origin_rejected(make_client):
    c = make_client()
    res = c.post("/api/v1/auth/select", json={"displayName": "x"}, headers={"origin": "https://evil.example"})
    assert res.status_code == 403
