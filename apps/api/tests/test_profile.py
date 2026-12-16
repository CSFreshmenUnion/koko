from concurrent.futures import ThreadPoolExecutor
from json import dumps
from uuid import uuid4

import pytest
from sqlalchemy import text

from app.main import app
from app.me import TagInput, replace_tags

ME = "/api/v1/me"


def test_profile_is_updated_partially(world):
    client = world.sign_in(world.user(world.organization(), "変更前"))
    assert client.get(ME).json()["visibility"] == "org"

    tags = [{"name": "写真", "kind": "hobby"}, {"name": "統計", "kind": "learning", "visibility": "private"}]
    saved = client.patch(ME, json={"bio": " 一行目\n<b>二行目</b> ", "tags": tags, "visibility": "private"})
    assert saved.status_code == 200
    body = saved.json()
    assert body["displayName"] == "変更前"
    assert body["profileCompleted"] is False
    assert body["bio"] == "一行目\n<b>二行目</b>"
    assert body["visibility"] == "private"
    assert body["tags"] == [
        {"name": "写真", "kind": "hobby", "visibility": "org"},
        {"name": "統計", "kind": "learning", "visibility": "private"},
    ]
    assert client.get(ME).json() == body

    named = client.patch(ME, json={"displayName": " 変更後 "}).json()
    assert named == {**body, "displayName": "変更後", "profileCompleted": True}

    cleared = client.patch(ME, json={"bio": "", "tags": []}).json()
    assert cleared == {**named, "bio": "", "tags": []}


def test_tags_are_normalized_merged_and_replaced(world):
    client = world.sign_in(world.user(world.organization()))
    name = f"Tag{uuid4().hex[:10]}"
    saved = client.patch(ME, json={"tags": [
        {"name": f" {name} ", "kind": "skill"},
        {"name": name.upper(), "kind": "skill", "visibility": "private"},
        {"name": name.lower(), "kind": "hobby"},
        {"name": "ＲＥＡＣＴ", "kind": "skill"},
    ]})
    assert saved.status_code == 200
    tags = saved.json()["tags"]
    assert {"name": name, "kind": "hobby", "visibility": "org"} in tags
    assert {"name": name, "kind": "skill", "visibility": "private"} in tags
    assert [tag["name"].lower() for tag in tags if tag["kind"] == "skill"].count("react") == 1
    assert len(tags) == 3

    replaced = client.patch(ME, json={"tags": [{"name": "写真", "kind": "hobby"}]}).json()
    assert [tag["name"] for tag in replaced["tags"]] == ["写真"]


def test_tag_limit_counts_merged_tags(world):
    client = world.sign_in(world.user(world.organization()))
    tags = [{"name": f"上限{n}", "kind": "hobby"} for n in range(30)]
    assert len(client.patch(ME, json={"tags": tags + tags[:5]}).json()["tags"]) == 30
    assert client.patch(ME, json={"tags": [*tags, {"name": "上限0", "kind": "skill"}]}).status_code == 400
    assert len(client.get(ME).json()["tags"]) == 30


@pytest.mark.parametrize("payload", [
    {},
    {"id": "00000000-0000-0000-0000-000000000000"},
    {"displayName": "名前", "profileCompleted": True},
    {"displayName": None},
    {"bio": None},
    {"tags": None},
    {"visibility": None},
    {"displayName": " "},
    {"displayName": "あ" * 31},
    {"displayName": "a\0b"},
    {"displayName": "\ud800"},
    {"bio": "あ" * 501},
    {"bio": "a\0b"},
    {"visibility": "public"},
    {"tags": [{"name": "　", "kind": "hobby"}]},
    {"tags": [{"name": "あ" * 21, "kind": "hobby"}]},
    {"tags": [{"name": "a\0b", "kind": "hobby"}]},
    {"tags": [{"name": "写真", "kind": "other"}]},
    {"tags": [{"name": "写真", "kind": "hobby", "visibility": None}]},
    {"tags": [{"name": "写真", "kind": "hobby", "userId": "x"}]},
])
def test_invalid_profile_is_rejected_without_changes(world, payload):
    client = world.sign_in(world.user(world.organization()))
    before = client.get(ME).json()
    response = client.patch(ME, content=dumps(payload), headers={"Content-Type": "application/json"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"
    assert client.get(ME).json() == before


def test_profile_boundaries_are_accepted(world):
    client = world.sign_in(world.user(world.organization()))
    payload = {"displayName": "あ" * 30, "bio": "い" * 500, "tags": [{"name": "う" * 20, "kind": "interest"}]}
    assert client.patch(ME, json=payload).status_code == 200


def test_profile_update_requires_membership(world):
    client = world.sign_in(world.user())
    response = client.patch(ME, json={"bio": "自己紹介"})
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "NOT_MEMBER"


def test_display_name_is_reflected_in_posts(world):
    client = world.sign_in(world.user(world.organization(), "変更前"))
    post = client.post("/api/v1/posts", json={"body": "架空の投稿"}).json()
    client.patch(ME, json={"displayName": "変更後"})
    assert client.get(f"/api/v1/posts/{post['id']}").json()["author"]["displayName"] == "変更後"


def test_members_can_register_the_same_new_tags_concurrently(world):
    organization_id = world.organization()
    users = [world.user(organization_id) for _ in range(5)]
    names = [f"{n}{uuid4().hex[:12]}" for n in range(30)]

    def save(index: int) -> None:
        ordered = names if index % 2 else names[::-1]
        tags = [TagInput(name=name, kind="hobby") for name in ordered]
        with world.engine.begin() as connection:
            replace_tags(connection, organization_id, users[index], tags)

    with ThreadPoolExecutor(5) as pool:
        list(pool.map(save, range(5)))
    with world.engine.connect() as connection:
        counts = connection.execute(
            text("SELECT count(*), count(DISTINCT tag_id) FROM user_tags WHERE organization_id = :org"),
            {"org": organization_id},
        ).one()
    assert tuple(counts) == (150, 30)


def test_concurrent_updates_of_one_profile_do_not_mix(world):
    client = world.sign_in(world.user(world.organization()))
    client.patch(ME, json={"tags": [{"name": "初期", "kind": "hobby"}]})

    def save(index: int) -> int:
        tags = [{"name": f"同時{index}-{n}", "kind": "hobby"} for n in range(3)]
        return client.patch(ME, json={"tags": tags}).status_code

    with ThreadPoolExecutor(5) as pool:
        assert set(pool.map(save, range(5))) == {200}
    names = [tag["name"] for tag in client.get(ME).json()["tags"]]
    assert len(names) == 3
    assert len({name.split("-")[0] for name in names}) == 1


def test_openapi_describes_profile_update():
    spec = app.openapi()
    operation = spec["paths"]["/api/v1/me"]["patch"]
    assert {"200", "400", "401", "403", "503"} <= operation["responses"].keys()
    assert "422" not in operation["responses"]
    schema = spec["components"]["schemas"]["ProfileUpdate"]
    assert schema["additionalProperties"] is False
    assert schema["minProperties"] == 1
    assert "required" not in schema
    assert set(schema["properties"]) == {"displayName", "bio", "tags", "visibility"}
