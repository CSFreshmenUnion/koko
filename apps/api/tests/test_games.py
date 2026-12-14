from sqlalchemy import text

from app.db import engine


def act(c, g, action, content=None):
    v = c.get(f"/api/v1/games/{g}").json()["version"]
    return c.post(f"/api/v1/games/{g}/actions", json={"action": action, "content": content, "version": v})


def test_telephone_hides_content(make_client):
    a, b, c = make_client("みなと"), make_client("はると"), make_client("ゆい")
    g = a.post("/api/v1/games", json={"type": "telephone", "prompt": "りんごが好き"}).json()["id"]
    assert act(b, g, "join").status_code == 200
    assert act(c, g, "join").status_code == 200
    assert act(b, g, "start").status_code == 403
    assert act(a, g, "start").json()["currentUserId"] == a.get("/api/v1/me").json()["id"]
    assert b.get(f"/api/v1/games/{g}").json()["prompt"] == ""
    assert act(b, g, "submit", "x").json()["error"]["code"] == "NOT_YOUR_TURN"
    act(a, g, "submit", "赤い果物が好き")
    assert [t["content"] for t in b.get(f"/api/v1/games/{g}").json()["turns"]] == ["赤い果物が好き"]
    assert c.get(f"/api/v1/games/{g}").json()["turns"] == []
    act(b, g, "submit", "赤いものが好き")
    done = act(c, g, "submit", "赤が好き").json()
    assert done["state"] == "finished" and len(done["turns"]) == 3
    assert c.get(f"/api/v1/games/{g}").json()["prompt"] == "りんごが好き"


def test_version_conflict_and_meeting_deadline(make_client):
    a, b = make_client("みなと"), make_client("はると")
    game = a.post("/api/v1/games", json={"type": "meeting", "prompt": "次の合宿どこ？"}).json()
    g = game["id"]
    assert b.post(f"/api/v1/games/{g}/actions", json={"action": "join", "version": 99}).json()["error"]["code"] == "VERSION_CONFLICT"
    act(b, g, "join")
    started = act(a, g, "start").json()
    assert started["deadline"] and started["currentUserId"] is None
    act(b, g, "submit", "海")
    assert a.get(f"/api/v1/games/{g}").json()["turns"] == []
    with engine.begin() as conn:
        conn.execute(text("update game_sessions set deadline = now() - interval '1 minute' where id = :g"), {"g": g})
    after = a.get(f"/api/v1/games/{g}").json()
    assert after["state"] == "finished" and [t["content"] for t in after["turns"]] == ["海"]
