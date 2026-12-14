from app.routers import suggestions


def test_rule_suggestions(make_client):
    suggestions._calls.clear()
    a = make_client("みなと")
    u = {x["displayName"]: x["id"] for x in a.get("/api/v1/auth/users").json()}
    res = a.post("/api/v1/recommendations/activities", json={"userIds": [u["あおい"]]})
    assert res.status_code == 200
    body = res.json()
    assert body["source"] == "rule" and 1 <= len(body["suggestions"]) <= 3
    assert body["suggestions"][0]["title"] == "Reactミニ勉強会"
    assert a.post("/api/v1/recommendations/activities", json={"userIds": []}).status_code == 400


def test_rate_limit(make_client):
    suggestions._calls.clear()
    a = make_client("みなと")
    me = a.get("/api/v1/me").json()["id"]
    codes = [a.post("/api/v1/recommendations/activities", json={"userIds": [me]}).status_code for _ in range(11)]
    assert codes[-1] == 429 and codes[0] == 200
