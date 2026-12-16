from os import environ
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.auth import get_authenticated_user_id
from app.db import create_db_engine, get_db_engine
from app.invitations import hash_invite_code, issue_invite
from app.main import app


def test_me_requires_authentication():
    with TestClient(app) as client:
        response = client.get("/api/v1/me")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "UNAUTHENTICATED"


@pytest.mark.skipif(not environ.get("TEST_DATABASE_URL"), reason="requires a migrated test database")
def test_me_creates_profile_once_and_returns_membership(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", environ["TEST_DATABASE_URL"])
    engine = create_db_engine()
    user_id, organization_id = uuid4(), None
    monkeypatch.setitem(app.dependency_overrides, get_authenticated_user_id, lambda: user_id)
    monkeypatch.setitem(app.dependency_overrides, get_db_engine, lambda: engine)
    try:
        with TestClient(app) as client:
            first = client.get("/api/v1/me")
            assert first.status_code == 200
            assert first.json()["id"] == str(user_id)
            assert first.json()["organization"] is None
            assert first.json()["profileCompleted"] is False
            assert client.patch("/api/v1/me", json={"displayName": "テスト"}).status_code == 403
            assert client.get("/api/v1/me").json() == first.json()

            with engine.begin() as connection:
                organization_id, code = issue_invite(connection, name="Test Org", organization_id=None)
                stored_hash = connection.execute(
                    text("SELECT invite_code_hash FROM organizations WHERE id = :id"),
                    {"id": organization_id},
                ).scalar_one()
                assert stored_hash == hash_invite_code(code)
                assert stored_hash != code
            invalid = client.post("/api/v1/organizations/join", json={"inviteCode": "unknown"})
            assert invalid.status_code == 404
            assert invalid.json()["error"]["code"] == "INVALID_INVITE_CODE"
            request = {"inviteCode": f" {code.upper()} "}
            joined = client.post("/api/v1/organizations/join", json=request)
            assert joined.status_code == 200
            duplicate = client.post("/api/v1/organizations/join", json=request)
            assert duplicate.status_code == 409
            assert duplicate.json()["error"]["code"] == "ALREADY_JOINED"
            assert client.get("/api/v1/me").json()["organization"] == {
                "id": str(organization_id),
                "name": "Test Org",
            }

            with engine.begin() as connection:
                connection.execute(
                    text("""
                        UPDATE invite_attempts
                        SET window_start = date_trunc('minute', statement_timestamp()), attempts = 10
                        WHERE user_id = :id
                    """),
                    {"id": user_id},
                )
            limited = client.post("/api/v1/organizations/join", json=request)
            assert limited.status_code == 429
            assert limited.json()["error"]["code"] == "RATE_LIMITED"
            assert 1 <= int(limited.headers["Retry-After"]) <= 60

            with engine.begin() as connection:
                connection.execute(
                    text("UPDATE invite_attempts SET window_start = window_start - INTERVAL '1 minute' WHERE user_id = :id"),
                    {"id": user_id},
                )
            assert client.post("/api/v1/organizations/join", json=request).status_code == 409
            with engine.begin() as connection:
                rotated_id, new_code = issue_invite(connection, name=None, organization_id=organization_id)
                assert rotated_id == organization_id
            assert client.post("/api/v1/organizations/join", json=request).status_code == 404
            assert client.post("/api/v1/organizations/join", json={"inviteCode": new_code}).status_code == 409
            assert client.patch("/api/v1/me", json={"displayName": " "}).status_code == 400
            assert client.patch("/api/v1/me", json={"displayName": "a" * 31}).status_code == 400
            saved = client.patch("/api/v1/me", json={"displayName": " テスト "})
            assert saved.status_code == 200
            assert saved.json()["displayName"] == "テスト"
            assert saved.json()["profileCompleted"] is True
            assert client.get("/api/v1/me").json() == saved.json()
    finally:
        try:
            with engine.begin() as connection:
                connection.execute(text("DELETE FROM users WHERE id = :id"), {"id": user_id})
                if organization_id is not None:
                    connection.execute(text("DELETE FROM organizations WHERE id = :id"), {"id": organization_id})
        finally:
            engine.dispose()
