from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.auth import get_authenticated_user_id
from app.db import create_db_engine, get_db_engine
from app.main import app
from tests.db_guard import resolve_test_database_url_or_skip


def test_feed_and_thread_are_isolated_by_organization(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", resolve_test_database_url_or_skip())
    engine = create_db_engine()
    first, second, outsider, unjoined = (uuid4() for _ in range(4))
    org, other_org = uuid4(), uuid4()
    current_user = first
    monkeypatch.setitem(app.dependency_overrides, get_authenticated_user_id, lambda: current_user)
    monkeypatch.setitem(app.dependency_overrides, get_db_engine, lambda: engine)
    base = "/api/v1/posts"
    try:
        with engine.begin() as connection:
            for organization in (org, other_org):
                connection.execute(
                    text("INSERT INTO organizations (id, name, invite_code_hash) VALUES (:id, 'Test Org', :code)"),
                    {"id": organization, "code": str(organization)},
                )
            for user, organization in ((first, org), (second, org), (outsider, other_org)):
                connection.execute(text("INSERT INTO users (id, display_name) VALUES (:id, 'Test User')"), {"id": user})
                connection.execute(
                    text("INSERT INTO memberships (organization_id, user_id) VALUES (:org, :user)"),
                    {"org": organization, "user": user},
                )

        with TestClient(app) as client:
            assert client.post(base, json={"body": "  "}).status_code == 400
            created = client.post(base, json={"body": "写真を整理した", "tags": ["写真", "写真", "Python"]})
            assert created.status_code == 201
            root = created.json()
            assert root["tags"] == ["Python", "写真"]
            assert root["author"]["id"] == str(first)
            root_id = root["id"]
            newer = client.post(base, json={"body": "別の投稿", "tags": ["写真"]}).json()
            page = client.get(base, params={"limit": 1}).json()
            assert page["nextCursor"] == newer["id"]
            assert client.get(base, params={"cursor": page["nextCursor"]}).json()["items"] == [root]

            current_user = second
            reply = client.post(base, json={"body": "何を使った？", "replyToId": root_id, "tags": ["写真"]}).json()
            candidate = client.post(base, json={"body": "Pythonで写真を整理", "tags": ["写真", "Python"]}).json()
            untagged = client.post(base, json={"body": "タグなし"}).json()
            current_user = first
            nested = client.post(base, json={"body": "Python", "replyToId": reply["id"]}).json()
            assert nested["rootPostId"] == root_id
            assert nested["replyToId"] == reply["id"]
            assert client.get(f"{base}/{root_id}").json()["replyCount"] == 2
            reply["replyCount"] = 1
            assert client.get(f"{base}/{root_id}/replies").json()["items"] == [reply, nested]
            assert client.get(f"{base}/{nested['id']}").json() == nested
            assert len(client.get(base).json()["items"]) == 4
            python_posts = client.get(base, params={"tag": "Python"}).json()["items"]
            assert {item["id"] for item in python_posts} == {root_id, candidate["id"]}
            csharp = client.post(base, json={"body": "C#の話", "tags": ["C#", "C#入門"]}).json()
            assert client.get(base, params={"tag": "C#"}).json()["items"] == [csharp]
            assert client.get(base, params={"tag": "C#入門"}).json()["items"] == [csharp]
            assert client.get(base, params={"tag": "C入門"}).json()["items"] == []

            current_user = outsider
            assert client.get(base).json()["items"] == []
            assert client.get(f"{base}/{root_id}").status_code == 404
            assert client.get(f"{base}/{root_id}/replies").status_code == 404
            assert client.get(f"{base}/{root_id}/related").status_code == 404
            assert client.post(base, json={"body": "outside", "replyToId": root_id}).status_code == 404
            assert client.post(base, json={"body": "他団体", "tags": ["写真", "Python"]}).status_code == 201
            current_user = first
            related = client.get(f"{base}/{root_id}/related").json()
            assert [item["post"] for item in related] == [candidate, reply]
            assert [item["reason"]["commonTags"] for item in related] == [["Python", "写真"], ["写真"]]
            assert all(item["score"] > 0 and item["reason"]["summary"] for item in related)
            assert client.get(f"{base}/{root_id}/related", params={"limit": 1}).json()[0]["post"] == candidate
            assert client.get(f"{base}/{untagged['id']}/related").json() == []
            current_user = unjoined
            assert client.get(base).status_code == 403
            assert client.get(f"{base}/{root_id}/related").status_code == 403

        with pytest.raises(IntegrityError), engine.begin() as connection:
            connection.execute(
                text("""
                    INSERT INTO feed_posts (organization_id, author_id, body, reply_to_id, root_post_id)
                    VALUES (:org, :author, 'outside', :root, :root)
                """),
                {"org": other_org, "author": outsider, "root": root_id},
            )
    finally:
        try:
            with engine.begin() as connection:
                for organization in (org, other_org):
                    connection.execute(text("DELETE FROM organizations WHERE id = :id"), {"id": organization})
                for user in (first, second, outsider):
                    connection.execute(text("DELETE FROM users WHERE id = :id"), {"id": user})
        finally:
            engine.dispose()
