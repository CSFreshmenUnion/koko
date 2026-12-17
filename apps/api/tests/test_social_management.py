from uuid import uuid4

import pytest
from sqlalchemy import text


def setup_people(world):
    org = world.organization()
    alice, bob = world.user(org, "Alice"), world.user(org, "Bob")
    outsider = world.user(world.organization("Other"))
    return alice, bob, outsider


def post(client, body="hello", **extra):
    response = client.post("/api/v1/posts", json={"body": body, **extra})
    assert response.status_code == 201, response.text
    return response.json()


def test_edit_delete_preserves_thread_and_removes_content(world):
    alice, bob, outsider = setup_people(world)
    client = world.sign_in(alice)
    root = post(client, "secret", title="Original", tags=["React"])
    reply = post(world.sign_in(bob), "answer", replyToId=root["id"], tags=["React"])
    nested = post(client, "nested", replyToId=reply["id"])
    world.sign_in(alice)
    assert client.put(f"/api/v1/posts/{root['id']}/like").status_code == 200
    changed = client.patch(f"/api/v1/posts/{root['id']}", json={"body": "changed", "title": None, "tags": ["Python"]})
    assert changed.status_code == 200, changed.text
    assert changed.json()["body"] == "changed"
    assert changed.json()["title"] is None
    assert changed.json()["updatedAt"] is not None
    assert changed.json()["tags"] == ["Python"]
    world.sign_in(bob)
    assert client.patch(f"/api/v1/posts/{root['id']}", json={"body": "stolen"}).status_code == 403
    assert client.delete(f"/api/v1/posts/{root['id']}").status_code == 403
    world.sign_in(outsider)
    assert client.delete(f"/api/v1/posts/{root['id']}").status_code == 404
    world.sign_in(alice)
    assert client.delete(f"/api/v1/posts/{root['id']}").status_code == 204
    assert client.delete(f"/api/v1/posts/{root['id']}").status_code == 204
    deleted = client.get(f"/api/v1/posts/{root['id']}").json()
    assert deleted["isDeleted"] and deleted["body"] == "" and deleted["title"] is None
    assert deleted["tags"] == [] and deleted["likeCount"] == 0
    assert deleted["replyCount"] == 2
    assert client.get("/api/v1/posts").json()["items"] == []
    assert client.get("/api/v1/me/likes").json()["items"] == []
    assert client.get(f"/api/v1/posts/{root['id']}/related").json() == []
    assert client.put(f"/api/v1/posts/{root['id']}/like").status_code == 404
    assert client.patch(f"/api/v1/posts/{root['id']}", json={"body": "restore"}).status_code == 404
    assert client.post("/api/v1/posts", json={"body": "new", "replyToId": root["id"]}).status_code == 404
    thread = client.get(f"/api/v1/posts/{root['id']}/replies").json()["items"]
    assert [p["id"] for p in thread] == [reply["id"], nested["id"]]
    world.sign_in(bob)
    assert client.delete(f"/api/v1/posts/{reply['id']}").status_code == 204
    thread = client.get(f"/api/v1/posts/{root['id']}/replies").json()["items"]
    assert thread[0]["isDeleted"] and thread[0]["body"] == ""
    assert thread[1]["body"] == "nested" and thread[1]["replyToId"] == reply["id"]
    assert client.get(f"/api/v1/posts/{root['id']}").json()["replyCount"] == 1
    with world.engine.connect() as connection:
        row = connection.execute(text("SELECT body, title FROM feed_posts WHERE id = :id"), {"id": root["id"]}).one()
        assert row.body == "" and row.title is None


@pytest.mark.parametrize("payload", [{}, {"body": None}, {"body": " "}, {"tags": None}, {"authorId": str(uuid4())}, {"title": "x" * 101}, {"tags": ["a", "b", "c", "d"]}])
def test_edit_validation(world, payload):
    alice, _, _ = setup_people(world)
    client = world.sign_in(alice)
    root = post(client)
    assert client.patch(f"/api/v1/posts/{root['id']}", json=payload).status_code == 400
    assert client.get(f"/api/v1/posts/{root['id']}").json()["body"] == "hello"


def test_reply_edit_and_related_candidates_follow_changes(world):
    alice, bob, _ = setup_people(world)
    root = post(world.sign_in(alice), tags=["React"])
    candidate = post(world.sign_in(bob), "candidate", tags=["React"])
    client = world.sign_in(alice)
    assert client.get(f"/api/v1/posts/{root['id']}/related").json()[0]["post"]["id"] == candidate["id"]
    world.sign_in(bob)
    assert client.patch(f"/api/v1/posts/{candidate['id']}", json={"tags": ["Python"]}).status_code == 200
    world.sign_in(alice)
    assert client.get(f"/api/v1/posts/{root['id']}/related").json() == []
    reply = post(client, replyToId=root["id"])
    assert client.patch(f"/api/v1/posts/{reply['id']}", json={"title": "no"}).status_code == 400
    assert client.patch(f"/api/v1/posts/{reply['id']}", json={"body": "edited reply"}).json()["body"] == "edited reply"


def test_member_posts_and_private_likes_pagination(world):
    alice, bob, outsider = setup_people(world)
    client = world.sign_in(alice)
    roots = [post(client, str(i)) for i in range(23)]
    reply = post(client, "reply", replyToId=roots[0]["id"])
    other = post(world.sign_in(bob), "Bob post")
    world.sign_in(alice)
    for p in [other, reply]:
        assert client.put(f"/api/v1/posts/{p['id']}/like").status_code == 200
    page = client.get(f"/api/v1/members/{alice}/posts").json()
    assert len(page["items"]) == 20 and page["nextCursor"]
    tail = client.get(f"/api/v1/members/{alice}/posts", params={"cursor": page["nextCursor"]}).json()
    assert len(tail["items"]) == 3 and tail["nextCursor"] is None
    assert client.get(f"/api/v1/members/{alice}/posts?kind=replies").json()["items"][0]["id"] == reply["id"]
    likes = client.get("/api/v1/me/likes?limit=1").json()
    assert likes["items"][0]["id"] == reply["id"]
    assert client.get("/api/v1/me/likes", params={"cursor": likes["nextCursor"]}).json()["items"][0]["id"] == other["id"]
    assert client.get(f"/api/v1/members/{bob}/posts", params={"cursor": roots[0]["id"]}).status_code == 400
    world.sign_in(bob)
    assert client.get("/api/v1/me/likes").json()["items"] == []
    world.sign_in(outsider)
    assert client.get(f"/api/v1/members/{alice}/posts").status_code == 404
    world.sign_in(alice)
    client.patch("/api/v1/me", json={"visibility": "private"})
    assert client.get(f"/api/v1/members/{alice}/posts").status_code == 200
    world.sign_in(bob)
    assert client.get(f"/api/v1/members/{alice}/posts").status_code == 404


def test_follow_state_privacy_and_idempotence(world):
    alice, bob, outsider = setup_people(world)
    client = world.sign_in(alice)
    target = f"/api/v1/members/{bob}"
    assert client.get(target + "/follow").json() == {"following": False}
    for _ in range(2):
        assert client.put(target + "/follow").json() == {"following": True}
    assert client.get(f"/api/v1/members/{alice}/following").json()["items"][0]["id"] == str(bob)
    assert client.get(target + "/followers").json()["items"][0]["id"] == str(alice)
    assert client.put(f"/api/v1/members/{alice}/follow").status_code == 400
    assert client.put(f"/api/v1/members/{outsider}/follow").status_code == 404
    assert client.put(f"/api/v1/members/{uuid4()}/follow").status_code == 404
    world.sign_in(bob)
    client.patch("/api/v1/me", json={"visibility": "private"})
    world.sign_in(alice)
    assert client.get(f"/api/v1/members/{alice}/following").json()["items"] == []
    assert client.get(target + "/followers").status_code == 404
    assert client.put(target + "/follow").status_code == 404
    for _ in range(2):
        assert client.delete(target + "/follow").json() == {"following": False}
    world.sign_in(outsider)
    assert client.get(f"/api/v1/members/{alice}/followers").status_code == 404


def test_follow_pagination_and_inactive_members(world):
    alice, bob, _ = setup_people(world)
    with world.engine.connect() as connection:
        org = connection.execute(text("SELECT organization_id FROM memberships WHERE user_id=:id"), {"id": alice}).scalar_one()
    client = world.sign_in(alice)
    others = [world.user(org) for _ in range(21)]
    for target in others:
        assert client.put(f"/api/v1/members/{target}/follow").status_code == 200
    page = client.get(f"/api/v1/members/{alice}/following").json()
    assert len(page["items"]) == 20
    tail = client.get(f"/api/v1/members/{alice}/following", params={"cursor": page["nextCursor"]}).json()
    assert len(tail["items"]) == 1
    assert client.get(f"/api/v1/members/{alice}/following", params={"cursor": str(bob)}).status_code == 400
    with world.engine.begin() as connection:
        connection.execute(text("UPDATE memberships SET status='left' WHERE user_id=:id"), {"id": others[0]})
    assert client.get(f"/api/v1/members/{others[0]}/follow").status_code == 404


def test_deleted_cursor_and_removed_like_cursor(world):
    alice, bob, _ = setup_people(world)
    client = world.sign_in(alice)
    first = post(client, "first")
    second = post(client, "second")
    for p in (first, second):
        client.put(f"/api/v1/posts/{p['id']}/like")
    page = client.get("/api/v1/posts?limit=1").json()
    assert page["nextCursor"] == second["id"]
    client.delete(f"/api/v1/posts/{second['id']}")
    tail = client.get("/api/v1/posts", params={"cursor": page["nextCursor"]}).json()
    assert [p["id"] for p in tail["items"]] == [first["id"]]
    assert client.get("/api/v1/me/likes", params={"cursor": second["id"]}).status_code == 400
    assert client.get("/api/v1/me/likes").json()["items"][0]["id"] == first["id"]
    world.sign_in(bob)
    assert client.get(f"/api/v1/members/{alice}/posts").json()["items"][0]["id"] == first["id"]


@pytest.mark.parametrize("path,method,body", [
    ("/api/v1/me/likes", "get", None),
    ("/api/v1/members/{id}/posts", "get", None),
    ("/api/v1/members/{id}/following", "get", None),
    ("/api/v1/members/{id}/followers", "get", None),
    ("/api/v1/members/{id}/follow", "get", None),
    ("/api/v1/members/{id}/follow", "put", None),
    ("/api/v1/members/{id}/follow", "delete", None),
    ("/api/v1/posts/{id}", "patch", {"body": "changed"}),
    ("/api/v1/posts/{id}", "delete", None),
])
def test_new_endpoints_require_membership(world, path, method, body):
    _, bob, _ = setup_people(world)
    client = world.sign_in(world.user())
    kwargs = {"json": body} if body is not None else {}
    assert client.request(method, path.format(id=bob), **kwargs).status_code == 403


def test_follow_schema_constraints(world):
    from sqlalchemy.exc import IntegrityError

    alice, bob, outsider = setup_people(world)
    with world.engine.begin() as connection:
        org = connection.execute(text("SELECT organization_id FROM memberships WHERE user_id=:id"), {"id": alice}).scalar_one()
        for target in (alice, outsider):
            with pytest.raises(IntegrityError):
                with connection.begin_nested():
                    connection.execute(text("""
                        INSERT INTO member_follows(organization_id,follower_id,followed_id) VALUES (:org,:a,:b)
                    """), {"org": org, "a": alice, "b": target})


def test_new_operations_openapi_contract():
    from app.main import app

    paths = app.openapi()["paths"]
    for path, methods in {
        "/api/v1/posts/{post_id}": ("patch", "delete"),
        "/api/v1/me/likes": ("get",),
        "/api/v1/members/{member_id}/posts": ("get",),
        "/api/v1/members/{member_id}/follow": ("get", "put", "delete"),
        "/api/v1/members/{member_id}/following": ("get",),
        "/api/v1/members/{member_id}/followers": ("get",),
    }.items():
        for method in methods:
            operation = paths[path][method]
            assert {"HTTPBearer": []} in operation["security"]
            assert "422" not in operation["responses"]
            assert all(code in operation["responses"] for code in ("400", "401", "403", "404", "503"))


def test_new_endpoints_reject_unauthenticated_requests():
    from fastapi.testclient import TestClient
    from app.main import app

    identifier = str(uuid4())
    with TestClient(app) as client:
        for path in ("/me/likes", f"/members/{identifier}/posts", f"/members/{identifier}/follow",
                     f"/members/{identifier}/followers", f"/members/{identifier}/following"):
            assert client.get("/api/v1" + path).status_code == 401
        for method, path, kwargs in (
            ("put", f"/members/{identifier}/follow", {}),
            ("delete", f"/members/{identifier}/follow", {}),
            ("patch", f"/posts/{identifier}", {"json": {"body": "edit"}}),
            ("delete", f"/posts/{identifier}", {}),
        ):
            assert client.request(method, "/api/v1" + path, **kwargs).status_code == 401


def test_concurrent_follows_do_not_duplicate_rows(world):
    from concurrent.futures import ThreadPoolExecutor

    alice, bob, _ = setup_people(world)
    client = world.sign_in(alice)
    with ThreadPoolExecutor(max_workers=5) as pool:
        responses = list(pool.map(lambda _: client.put(f"/api/v1/members/{bob}/follow"), range(8)))
    assert all(r.status_code == 200 and r.json()["following"] for r in responses)
    assert len(client.get(f"/api/v1/members/{alice}/following").json()["items"]) == 1


def test_concurrent_edit_delete_and_like_cannot_restore_deleted_content(world):
    from concurrent.futures import ThreadPoolExecutor

    alice, _, _ = setup_people(world)
    client = world.sign_in(alice)
    root = post(client, "to delete", tags=["React"])
    url = f"/api/v1/posts/{root['id']}"
    with ThreadPoolExecutor(max_workers=3) as pool:
        edit = pool.submit(client.patch, url, json={"body": "edited", "tags": ["New"]})
        like = pool.submit(client.put, url + "/like")
        delete = pool.submit(client.delete, url)
        assert edit.result().status_code in (200, 404)
        assert like.result().status_code in (200, 404)
        assert delete.result().status_code == 204
    result = client.get(url).json()
    assert result["isDeleted"] and result["body"] == "" and result["tags"] == []
    assert result["likeCount"] == 0


def test_concurrent_reply_and_delete_preserves_every_created_reply(world):
    from concurrent.futures import ThreadPoolExecutor

    alice, _, _ = setup_people(world)
    client = world.sign_in(alice)
    root = post(client)
    url = f"/api/v1/posts/{root['id']}"
    with ThreadPoolExecutor(max_workers=2) as pool:
        reply = pool.submit(client.post, "/api/v1/posts", json={"body": "answer", "replyToId": root["id"]})
        delete = pool.submit(client.delete, url)
        created = reply.result()
        assert created.status_code in (201, 404)
        assert delete.result().status_code == 204
    replies = client.get(url + "/replies").json()["items"]
    assert len(replies) == (1 if created.status_code == 201 else 0)
    if replies:
        assert replies[0]["body"] == "answer" and replies[0]["rootPostId"] == root["id"]


def test_likes_multiple_pages_and_cross_organization_cursor(world):
    alice, bob, outsider = setup_people(world)
    client = world.sign_in(bob)
    posts = [post(client, str(i)) for i in range(22)]
    other = post(world.sign_in(outsider), "outside")
    world.sign_in(alice)
    for item in posts:
        client.put(f"/api/v1/posts/{item['id']}/like")
    first = client.get("/api/v1/me/likes").json()
    assert len(first["items"]) == 20
    second = client.get("/api/v1/me/likes", params={"cursor": first["nextCursor"]}).json()
    ids = [p["id"] for p in first["items"] + second["items"]]
    assert ids == [p["id"] for p in reversed(posts)]
    assert second["nextCursor"] is None
    assert client.get("/api/v1/me/likes", params={"cursor": other["id"]}).status_code == 404


@pytest.mark.parametrize("suffix", ["/posts", "/following", "/followers"])
@pytest.mark.parametrize("limit", [0, 101])
def test_account_list_limits(world, suffix, limit):
    alice, _, _ = setup_people(world)
    client = world.sign_in(alice)
    assert client.get(f"/api/v1/members/{alice}{suffix}", params={"limit": limit}).status_code == 400


def test_follow_lists_do_not_disclose_private_profile_tags(world):
    alice, bob, _ = setup_people(world)
    client = world.sign_in(bob)
    client.patch("/api/v1/me", json={"tags": [
        {"name": "public", "kind": "interest", "visibility": "org"},
        {"name": "secret", "kind": "interest", "visibility": "private"},
    ]})
    world.sign_in(alice)
    client.put(f"/api/v1/members/{bob}/follow")
    shown = client.get(f"/api/v1/members/{alice}/following").json()["items"][0]
    assert [t["name"] for t in shown["tags"]] == ["public"]
