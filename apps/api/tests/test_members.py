def ids(c):
    return {u["displayName"]: u["id"] for u in c.get("/api/v1/auth/users").json()}


def test_profile_update_and_search(make_client):
    c = make_client("みなと")
    res = c.patch("/api/v1/me", json={"displayName": "みなと", "bio": "よろしく",
                                       "tags": [{"name": " Ｒｅａｃｔ ", "kind": "interest"}, {"name": "秘密", "kind": "hobby", "visibility": "private"}]})
    assert res.status_code == 200
    names = [t["name"] for t in res.json()["tags"]]
    assert "React" in names and "秘密" in names
    other = make_client("あおい")
    found = other.get("/api/v1/members", params={"q": "react"}).json()
    assert "みなと" in [m["displayName"] for m in found]
    profile = other.get(f"/api/v1/members/{ids(other)['みなと']}").json()
    assert "秘密" not in [t["name"] for t in profile["tags"]]
    assert other.get("/api/v1/members", params={"tag": "秘密"}).json() == []


def test_profile_validation(make_client):
    c = make_client("あおい")
    assert c.patch("/api/v1/me", json={"displayName": "x" * 31}).status_code == 400
    assert c.patch("/api/v1/me", json={"displayName": "   "}).status_code == 400
    assert c.patch("/api/v1/me", json={"tags": [{"name": "x" * 21, "kind": "hobby"}]}).status_code == 400


def test_recommendation_reason_and_self_excluded(make_client):
    c = make_client("みなと")  # learning React; あおい has skill React
    recs = c.get("/api/v1/recommendations/members").json()
    names = [r["member"]["displayName"] for r in recs]
    assert names[0] == "あおい"
    assert "Reactを教えてもらえるかも" in recs[0]["reasons"]
    assert "みなと" not in names and len(recs) <= 5


def test_connection_flow_and_graph(make_client):
    a, b = make_client("みなと"), make_client("はると")
    u = ids(a)
    assert a.post("/api/v1/connections", json={"recipientId": u["みなと"]}).json()["error"]["code"] == "SELF_CONNECTION"
    conn = a.post("/api/v1/connections", json={"recipientId": u["はると"]})
    assert conn.status_code == 201
    assert b.post("/api/v1/connections", json={"recipientId": u["みなと"]}).status_code == 409
    assert a.patch(f"/api/v1/connections/{conn.json()['id']}", json={"action": "accept"}).status_code == 403
    assert b.patch(f"/api/v1/connections/{conn.json()['id']}", json={"action": "accept"}).json()["status"] == "accepted"
    graph = a.get("/api/v1/graph", params={"scope": "self"}).json()
    assert {n["displayName"] for n in graph["nodes"]} >= {"みなと", "はると"}
    assert {"source": u["みなと"], "target": u["はると"], "type": "confirmed"} in graph["edges"]
    assert a.patch(f"/api/v1/connections/{conn.json()['id']}", json={"action": "remove"}).status_code == 204
    graph = a.get("/api/v1/graph", params={"scope": "all"}).json()
    assert not any({e["source"], e["target"]} == {u["みなと"], u["はると"]} for e in graph["edges"])


def test_reject_removes_request(make_client):
    a, b = make_client("みなと"), make_client("りん")
    u = ids(a)
    cid = a.post("/api/v1/connections", json={"recipientId": u["りん"]}).json()["id"]
    assert b.patch(f"/api/v1/connections/{cid}", json={"action": "reject"}).json()["status"] == "rejected"
    assert a.post("/api/v1/connections", json={"recipientId": u["りん"]}).status_code == 201


def test_graph_tag_highlight(make_client):
    g = make_client("あおい").get("/api/v1/graph", params={"tag": "写真"}).json()
    hi = {n["displayName"] for n in g["nodes"] if n["highlighted"]}
    assert hi == {"あおい", "りん"} and len(g["nodes"]) == 6


def test_unknown_member_404(make_client):
    assert make_client("あおい").get("/api/v1/members/00000000-0000-0000-0000-000000000000").status_code == 404
