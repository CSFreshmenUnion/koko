def test_invitation_notification_and_read(make_client):
    a, b, c = make_client("みなと"), make_client("はると"), make_client("ゆい")
    u = {x["displayName"]: x["id"] for x in a.get("/api/v1/auth/users").json()}
    act = a.post("/api/v1/activities", json={"title": "会", "description": "説明", "capacity": 3, "durationMinutes": 5}).json()
    a.post(f"/api/v1/activities/{act['id']}/invitations", json={"userIds": [u["はると"]]})
    n = b.get("/api/v1/notifications").json()[0]
    assert n["type"] == "invitation" and n["payload"]["actorName"] == "みなと" and n["readAt"] is None
    assert c.patch(f"/api/v1/notifications/{n['id']}", json={"read": True}).status_code == 404
    assert b.patch(f"/api/v1/notifications/{n['id']}", json={"read": True}).json()["readAt"]
