import json
from uuid import uuid4

import pytest
from sqlalchemy import event, text

BASE = "/api/v1/posts"


@pytest.fixture
def client(world):
    return world.sign_in(world.user(world.organization()))


def create(client, body="本文", **fields) -> dict:
    response = client.post(BASE, json={"body": body, **fields})
    assert response.status_code == 201, response.text
    return response.json()


def found(client, **params) -> list[str]:
    response = client.get(BASE, params=params)
    assert response.status_code == 200, response.text
    return [post["id"] for post in response.json()["items"]]


def test_create_accepts_limits_and_normalizes_input(client):
    post = create(client, "あ" * 1000, title=f"  {'題' * 100}  ", tags=["ＲＥＡＣＴ", "react", " 写真 ", "写真", "a" * 30])
    assert post["title"] == "題" * 100
    assert len(post["body"]) == 1000
    assert sorted(post["tags"]) == sorted(["REACT", "写真", "a" * 30])
    assert (post["replyCount"], post["likeCount"], post["likedByMe"]) == (0, 0, False)
    assert create(client)["title"] is None
    assert create(client, "返信", replyToId=post["id"], title=None)["title"] is None


@pytest.mark.parametrize(
    "fields",
    [
        {"title": " "},
        {"title": "a" * 101},
        {"title": "a\0b"},
        {"title": "\ud800"},
        {"body": " "},
        {"body": "a" * 1001},
        {"body": "a\0b"},
        {"body": "a\ud800b"},
        {"tags": ["　"]},
        {"tags": ["a" * 31]},
        {"tags": ["㍿" * 8]},  # 8 characters become 32 after normalization.
        {"tags": ["a\0b"]},
        {"tags": ["a\ud800"]},
        {"tags": ["a", "b", "c", "d"]},
        {"unknown": "x"},
    ],
)
def test_create_rejects_invalid_input(client, fields):
    # json.dumps escapes lone surrogates, which httpx cannot encode.
    response = client.post(BASE, content=json.dumps({"body": "本文", **fields}))
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_reply_cannot_have_title(client):
    root = create(client)
    assert client.post(BASE, json={"body": "返信", "title": "題", "replyToId": root["id"]}).status_code == 400


def test_search_matches_literal_text_in_root_posts(client):
    titled = create(client, title="Reactの相談")
    body = create(client, "react を使った")
    symbols = create(client, r"100% snake_case C:\temp")
    create(client, "React の返信", replyToId=titled["id"])

    assert found(client, q=" REACT ") == [body["id"], titled["id"]]
    for symbol in ("%", "_", "\\", "0% s"):
        assert found(client, q=symbol) == [symbols["id"]]
    assert found(client, q="該当なし") == []


def test_tag_filter_ignores_case_and_combines_with_search_and_cursor(client):
    posts = [create(client, f"写真 {number}", tags=["React"]) for number in range(3)]
    create(client, "写真", tags=["ReactNative"])
    other = create(client, "別の話題", tags=["REACT"])
    create(client, "写真 返信", tags=["React"], replyToId=other["id"])

    assert found(client, tag=" ｒｅａｃｔ ") == [other["id"], *(post["id"] for post in reversed(posts))]
    filters = {"tag": "react", "q": "写真", "limit": 2}
    page = client.get(BASE, params=filters).json()
    assert [post["id"] for post in page["items"]] == [posts[2]["id"], posts[1]["id"]]
    last = client.get(BASE, params={**filters, "cursor": page["nextCursor"]}).json()
    assert [post["id"] for post in last["items"]] == [posts[0]["id"]]
    assert last["nextCursor"] is None


def test_search_normalizes_nfkc_and_matches_tags(client):
    post = create(client, "ｶﾒﾗの相談", title="Ｐｙｔｈｏｎ入門", tags=["React"])

    assert found(client, q="Python") == [post["id"]]
    assert found(client, q="カメラ") == [post["id"]]
    assert found(client, q="Rea") == [post["id"]]


@pytest.mark.parametrize(
    "params", [{"q": " "}, {"q": "a" * 51}, {"q": "a\0"}, {"tag": " "}, {"tag": "a" * 31}, {"tag": "a\0"}]
)
def test_list_rejects_invalid_filters(client, params):
    assert client.get(BASE, params=params).status_code == 400


def test_filters_do_not_cross_organizations(world):
    client = world.sign_in(world.user(world.organization()))
    post = create(client, "写真", tags=["React"])
    world.sign_in(world.user(world.organization()))
    assert found(client, q="写真") == []
    assert found(client, tag="React") == []
    assert client.get(BASE, params={"cursor": post["id"]}).status_code == 404


def test_counts_distinguish_thread_direct_replies_and_viewer(world):
    org = world.organization()
    first, second = world.user(org), world.user(org)
    client = world.sign_in(first)
    root = create(client)
    reply = create(client, replyToId=root["id"])
    nested = create(client, replyToId=reply["id"])
    create(client, replyToId=nested["id"])
    with world.engine.begin() as connection:
        connection.execute(
            text("""
                INSERT INTO feed_post_likes (post_id, user_id)
                VALUES (:post, :first), (:post, :second), (:reply, :first)
            """),
            {"post": root["id"], "reply": reply["id"], "first": first, "second": second},
        )

    def counts(post):
        return post["replyCount"], post["likeCount"], post["likedByMe"]

    assert counts(client.get(f"{BASE}/{root['id']}").json()) == (3, 2, True)
    assert counts(client.get(BASE).json()["items"][0]) == (3, 2, True)
    replies = client.get(f"{BASE}/{root['id']}/replies").json()["items"]
    assert [counts(post) for post in replies] == [(1, 1, True), (1, 0, False), (0, 0, False)]
    world.sign_in(second)
    assert counts(client.get(f"{BASE}/{reply['id']}").json()) == (1, 1, False)


def test_list_query_count_does_not_grow_with_posts(world, client):
    statements = []
    event.listen(world.engine, "before_cursor_execute", lambda *args: statements.append(args[2]))

    def query_count():
        statements.clear()
        client.get(BASE)
        return len(statements)

    create(client, tags=["写真"])
    single = query_count()
    for _ in range(4):
        create(client, tags=["写真"])
    assert query_count() == single


def test_related_ignores_case_and_keeps_source_spelling(world):
    org = world.organization()
    author, viewer = world.user(org), world.user(org)
    client = world.sign_in(viewer)
    source = create(client, tags=["react", "Python", "写真"])
    create(client, tags=["react"])
    world.sign_in(author)
    one = create(client, tags=["PYTHON"])
    newer_one = create(client, tags=["python", "別"])
    two = create(client, tags=["React", "PYTHON"])
    # Posts saved before normalization may hold spellings that differ only in case.
    with world.engine.begin() as connection:
        connection.execute(text("INSERT INTO feed_post_tags VALUES (:id, 'Python')"), {"id": one["id"]})
    create(client, tags=["別"])

    world.sign_in(viewer)
    related = client.get(f"{BASE}/{source['id']}/related").json()
    assert [(item["post"]["id"], item["reason"]["commonTags"]) for item in related] == [
        (two["id"], ["Python", "react"]),
        (newer_one["id"], ["Python"]),
        (one["id"], ["Python"]),
    ]


def test_unknown_post_returns_not_found(client):
    for path in ("", "/replies", "/related"):
        assert client.get(f"{BASE}/{uuid4()}{path}").status_code == 404
