from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

from fastapi.testclient import TestClient

from app.main import app


def test_likes_are_idempotent_and_counted(world):
    org = world.organization()
    first = world.user(org)
    second = world.user(org)
    outsider_org = world.organization("別団体")
    outsider = world.user(outsider_org)
    unjoined = world.user()
    world.sign_in(first)
    base = "/api/v1/posts"
    post = world.client.post(base, json={"body": "いいね対象"}).json()
    url = f"{base}/{post['id']}/like"

    assert world.client.put(url).json() == {"likeCount": 1, "likedByMe": True}
    assert world.client.put(url).json() == {"likeCount": 1, "likedByMe": True}
    world.sign_in(second)
    assert world.client.put(url).json() == {"likeCount": 2, "likedByMe": True}
    world.sign_in(first)
    assert world.client.delete(url).json() == {"likeCount": 1, "likedByMe": False}
    assert world.client.delete(url).json() == {"likeCount": 1, "likedByMe": False}
    world.sign_in(outsider)
    assert world.client.put(url).status_code == 404
    assert world.client.delete(url).status_code == 404
    assert world.client.put(f"{base}/{uuid4()}/like").status_code == 404
    world.sign_in(unjoined)
    assert world.client.put(url).status_code == 403


def test_concurrent_likes_are_stored_once(world):
    client = world.sign_in(world.user(world.organization()))
    post = client.post("/api/v1/posts", json={"body": "同時いいね"}).json()
    with ThreadPoolExecutor(5) as pool:
        responses = list(pool.map(lambda _: client.put(f"/api/v1/posts/{post['id']}/like"), range(5)))
    assert [response.status_code for response in responses] == [200] * 5
    assert all(response.json() == {"likeCount": 1, "likedByMe": True} for response in responses)


def test_like_openapi_has_errors_and_no_422():
    with TestClient(app) as client:
        response = client.get("/api/v1/openapi.json")
    assert response.status_code == 200
    paths = response.json()["paths"]
    for method in ("put", "delete"):
        responses = paths["/api/v1/posts/{post_id}/like"][method]["responses"]
        assert "422" not in responses
        for code in ("401", "403", "404", "503"):
            assert code in responses
