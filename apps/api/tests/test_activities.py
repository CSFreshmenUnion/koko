def ids(c):
    return {u["displayName"]: u["id"] for u in c.get("/api/v1/auth/users").json()}


def new(c, **kw):
    body = {"title": "もくもく会", "description": "一緒に作業", "capacity": 2, "durationMinutes": 10, "tags": ["React"]} | kw
    return c.post("/api/v1/activities", json=body)


def test_create_join_capacity_and_status(make_client):
    a, b, c = make_client("みなと"), make_client("はると"), make_client("ゆい")
    res = new(a)
    assert res.status_code == 201
    act = res.json()
    path = f"/api/v1/activities/{act['id']}"
    assert act["tags"] == ["React"] and act["members"][0]["status"] == "joined"
    assert b.put(f"{path}/participation", json={"joined": True}).status_code == 200
    assert b.put(f"{path}/participation", json={"joined": True}).json()["error"]["code"] == "ALREADY_JOINED"
    assert c.put(f"{path}/participation", json={"joined": True}).json()["error"]["code"] == "ACTIVITY_FULL"
    assert a.put(f"{path}/participation", json={"joined": False}).status_code == 409
    assert b.patch(path, json={"status": "in_progress"}).status_code == 403
    assert a.patch(path, json={"status": "completed"}).json()["error"]["code"] == "INVALID_STATE"
    started = a.patch(path, json={"status": "in_progress"}).json()
    assert started["status"] == "in_progress" and started["startedAt"]
    assert a.get("/api/v1/activities", params={"status": "in_progress"}).json()[0]["id"] == act["id"]


def test_validation(make_client):
    a = make_client("みなと")
    assert new(a, title="x" * 51).status_code == 400
    assert new(a, capacity=1).status_code == 400
    assert new(a, durationMinutes=30).status_code == 400


def test_invite_and_posts(make_client):
    a, b, c = make_client("みなと"), make_client("はると"), make_client("ゆい")
    u = ids(a)
    act = new(a, capacity=5).json()
    path = f"/api/v1/activities/{act['id']}"
    assert c.post(f"{path}/invitations", json={"userIds": [u["はると"]]}).status_code == 403
    inv = a.post(f"{path}/invitations", json={"userIds": [u["はると"]]}).json()
    assert {"user": inv["members"][1]["user"], "status": "invited"} in inv["members"]
    assert b.post(f"{path}/posts", json={"kind": "question", "content": "質問"}).status_code == 403
    b.put(f"{path}/participation", json={"joined": True})
    post = b.post(f"{path}/posts", json={"kind": "question", "content": " 質問 "})
    assert post.status_code == 201 and post.json()["content"] == "質問"
    assert [p["content"] for p in a.get(f"{path}/posts").json()] == ["質問"]
    assert c.get(f"{path}/posts").status_code == 403
    a.patch(path, json={"status": "cancelled"})
    assert b.post(f"{path}/posts", json={"kind": "result", "content": "x"}).json()["error"]["code"] == "INVALID_STATE"
