from uuid import uuid4


def test_reply_thread_pagination_and_visibility(world):
    organization = world.organization()
    other_organization = world.organization("別団体")
    alice = world.user(organization, "Alice")
    bob = world.user(organization, "Bob")
    outsider = world.user(other_organization, "Other")
    base = "/api/v1/posts"

    world.sign_in(alice)
    root = world.client.post(base, json={"body": "起点"}).json()
    world.sign_in(bob)
    reply_b = world.client.post(base, json={"body": "返信B", "replyToId": root["id"]}).json()
    reply_c = world.client.post(base, json={"body": "返信C", "replyToId": root["id"]}).json()
    world.sign_in(alice)
    reply_d = world.client.post(base, json={"body": "返信D", "replyToId": reply_b["id"]}).json()
    world.sign_in(bob)
    reply_e = world.client.post(base, json={"body": "返信E", "replyToId": reply_d["id"]}).json()

    for item, parent in ((reply_b, root), (reply_c, root), (reply_d, reply_b), (reply_e, reply_d)):
        assert item["replyToId"] == parent["id"]
        assert item["rootPostId"] == root["id"]
    assert reply_b["author"]["id"] == str(bob)
    assert reply_d["author"]["id"] == str(alice)

    first = world.client.get(f"{base}/{root['id']}/replies", params={"limit": 2}).json()
    second = world.client.get(
        f"{base}/{root['id']}/replies", params={"limit": 2, "cursor": first["nextCursor"]}
    ).json()
    expected = [reply_b, reply_c, reply_d, reply_e]
    assert [post["id"] for post in first["items"] + second["items"]] == [post["id"] for post in expected]
    assert first["items"] == expected[:2]
    assert second["items"] == expected[2:]
    again = world.client.get(f"{base}/{root['id']}/replies", params={"limit": 2}).json()
    assert again["items"] == first["items"]
    assert again["nextCursor"] == first["nextCursor"]

    assert second["nextCursor"] is None
    assert world.client.get(f"{base}/{reply_b['id']}/replies").status_code == 404

    missing = str(uuid4())
    assert world.client.post(base, json={"body": "なし", "replyToId": missing}).status_code == 404
    world.sign_in(outsider)
    assert world.client.post(base, json={"body": "越境", "replyToId": root["id"]}).status_code == 404
    assert world.client.get(f"{base}/{root['id']}/replies").status_code == 404
