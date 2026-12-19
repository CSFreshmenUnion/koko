"""Tests for DB error envelopes (#88), readiness (#89), SQL timeouts (#93), and request IDs (#96)."""

import json
import logging
from contextlib import contextmanager
from io import BytesIO
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import (
    DBAPIError,
    IntegrityError,
    OperationalError,
    ProgrammingError,
    TimeoutError as SATimeoutError,
)

from app import auth, db as app_db
from app.access import get_connection
from app.auth import get_authenticated_user_id
from app.db import DatabaseConfigurationError, get_db_engine, get_expected_schema_revisions
from app.main import app


class _SqlstateOrig(Exception):
    def __init__(self, message: str, sqlstate: str) -> None:
        super().__init__(message)
        self.sqlstate = sqlstate


class _FakeResult:
    def __init__(self, *, scalar_value=None, scalars_list=None) -> None:
        self._scalar_value = scalar_value
        self._scalars_list = scalars_list if scalars_list is not None else []

    def scalar_one(self):
        return self._scalar_value

    def scalars(self):
        return self

    def all(self):
        return list(self._scalars_list)


class _FakeConnection:
    def __init__(self, *, on_execute) -> None:
        self._on_execute = on_execute

    def execute(self, statement, params=None):
        return self._on_execute(str(statement), params)


class _FakeEngine:
    def __init__(self, *, on_execute=None, on_begin_error=None) -> None:
        self._on_execute = on_execute
        self._on_begin_error = on_begin_error
        self.rolled_back = False

    @contextmanager
    def begin(self):
        if self._on_begin_error is not None:
            raise self._on_begin_error
        conn = _FakeConnection(on_execute=self._on_execute)
        try:
            yield conn
        except Exception:
            self.rolled_back = True
            raise


def test_db_operational_error_returns_json_503_without_secrets(monkeypatch):
    def failing_connection():
        raise OperationalError(
            "SELECT * FROM users WHERE password = 'TOPSECRET_DB_PASSWORD'",
            {"password": "TOPSECRET_DB_PASSWORD"},
            Exception("FATAL: password authentication failed for TOPSECRET_DB_PASSWORD"),
        )

    monkeypatch.setitem(app.dependency_overrides, get_authenticated_user_id, lambda: uuid4())
    monkeypatch.setitem(app.dependency_overrides, get_connection, failing_connection)
    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.get("/api/v1/members")

    assert response.status_code == 503
    assert response.headers["content-type"].startswith("application/json")
    assert response.headers["X-Request-ID"]
    assert response.json()["error"]["code"] == "DATABASE_UNAVAILABLE"
    assert "TOPSECRET_DB_PASSWORD" not in response.text
    assert "SELECT" not in response.text


def test_db_pool_timeout_and_sqlstate_timeouts_return_503_with_rollback(monkeypatch):
    fake_engine = _FakeEngine(
        on_execute=lambda sql, _params: (
            _FakeResult()
            if sql.startswith("SET LOCAL")
            else (_ for _ in ()).throw(SATimeoutError("pool limit reached SECRET_HOST"))
        )
    )
    monkeypatch.setitem(app.dependency_overrides, get_authenticated_user_id, lambda: uuid4())
    monkeypatch.setitem(app.dependency_overrides, get_db_engine, lambda: fake_engine)
    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.get("/api/v1/members")

    assert response.status_code == 503
    assert fake_engine.rolled_back is True
    assert response.json()["error"]["code"] == "DATABASE_UNAVAILABLE"
    assert "SECRET_HOST" not in response.text

    def raise_lock_timeout():
        raise DBAPIError(
            "SELECT ... FOR UPDATE",
            {},
            _SqlstateOrig("lock timeout TOPSECRET_LOCK", "55P03"),
        )

    monkeypatch.setitem(app.dependency_overrides, get_connection, raise_lock_timeout)
    with TestClient(app, raise_server_exceptions=False) as client:
        lock_response = client.get("/api/v1/members")
    assert lock_response.status_code == 503
    assert lock_response.json()["error"]["code"] == "DATABASE_UNAVAILABLE"
    assert "TOPSECRET_LOCK" not in lock_response.text


def test_integrity_error_returns_500_not_503_and_rolls_back(monkeypatch):
    fake_engine = _FakeEngine(
        on_execute=lambda sql, _params: (
            _FakeResult()
            if sql.startswith("SET LOCAL")
            else (_ for _ in ()).throw(
                IntegrityError("INSERT INTO memberships ...", {"invite": "TOPSECRET_SQL"}, Exception("dup"))
            )
        )
    )
    monkeypatch.setitem(app.dependency_overrides, get_authenticated_user_id, lambda: uuid4())
    monkeypatch.setitem(app.dependency_overrides, get_db_engine, lambda: fake_engine)
    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.get("/api/v1/members")

    assert response.status_code == 500
    assert fake_engine.rolled_back is True
    assert response.json()["error"]["code"] == "INTERNAL_ERROR"
    assert "TOPSECRET_SQL" not in response.text
    assert "memberships" not in response.text


def test_database_configuration_error_returns_503_json(monkeypatch):
    def missing_db_url():
        raise DatabaseConfigurationError("DATABASE_URL is required.")

    monkeypatch.setitem(app.dependency_overrides, get_authenticated_user_id, lambda: uuid4())
    monkeypatch.setitem(app.dependency_overrides, get_db_engine, missing_db_url)
    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.get("/api/v1/members")

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "DATABASE_UNAVAILABLE"


def test_readiness_endpoint_statuses_without_leaking_internals(monkeypatch):
    expected_head = next(iter(get_expected_schema_revisions()))

    healthy_engine = _FakeEngine(
        on_execute=lambda sql, _params: (
            _FakeResult(scalar_value=1)
            if sql == "SELECT 1"
            else (_FakeResult(scalars_list=[expected_head]) if "alembic_version" in sql else _FakeResult())
        )
    )
    monkeypatch.setitem(app.dependency_overrides, get_db_engine, lambda: healthy_engine)
    with TestClient(app) as client:
        index_res = client.get("/api")
        assert "/api/ready" in index_res.json()["endpoints"]
        ok_res = client.get("/api/ready")
    assert ok_res.status_code == 200
    assert ok_res.json()["database"] == "ok"
    assert ok_res.json()["schema"] == "ok"

    down_engine = _FakeEngine(
        on_begin_error=OperationalError("SELECT 1", {}, Exception("password=TOPSECRET_DSN"))
    )
    monkeypatch.setitem(app.dependency_overrides, get_db_engine, lambda: down_engine)
    with TestClient(app) as client:
        health_res = client.get("/api/health")
        down_res = client.get("/api/ready")
    assert health_res.status_code == 200
    assert down_res.status_code == 503
    assert down_res.json()["error"]["code"] == "DATABASE_UNAVAILABLE"
    assert "TOPSECRET_DSN" not in down_res.text

    stale_engine = _FakeEngine(
        on_execute=lambda sql, _params: (
            _FakeResult(scalar_value=1)
            if sql == "SELECT 1"
            else (_FakeResult(scalars_list=["0009_activity_posts"]) if "alembic_version" in sql else _FakeResult())
        )
    )
    monkeypatch.setitem(app.dependency_overrides, get_db_engine, lambda: stale_engine)
    with TestClient(app) as client:
        stale_res = client.get("/api/ready")
    assert stale_res.status_code == 503
    assert stale_res.json()["error"]["code"] == "SCHEMA_NOT_READY"
    assert "0009_activity_posts" not in stale_res.text

    missing_alembic_engine = _FakeEngine(
        on_execute=lambda sql, _params: (
            _FakeResult(scalar_value=1)
            if sql == "SELECT 1"
            else (
                (_ for _ in ()).throw(
                    ProgrammingError("SELECT version_num", {}, _SqlstateOrig("relation alembic_version missing", "42P01"))
                )
                if "alembic_version" in sql
                else _FakeResult()
            )
        )
    )
    monkeypatch.setitem(app.dependency_overrides, get_db_engine, lambda: missing_alembic_engine)
    with TestClient(app) as client:
        unmigrated_res = client.get("/api/ready")
    assert unmigrated_res.status_code == 503
    assert unmigrated_res.json()["error"]["code"] == "SCHEMA_NOT_READY"


def test_request_id_propagation_sanitization_and_redacted_logs(monkeypatch, caplog):
    caplog.set_level(logging.INFO, logger="karno.request")
    monkeypatch.setenv("SUPABASE_URL", "https://example.invalid")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "test-key")
    monkeypatch.setattr(auth, "urlopen", lambda *_args, **_kwargs: BytesIO(b'{"role":"bad"}'))

    def failing_connection():
        raise OperationalError(
            "SELECT 1",
            {},
            Exception("postgresql://user:SECRET_PW_LOG@host/db"),
        )

    with TestClient(app, raise_server_exceptions=False) as client:
        ok_res = client.get("/api/health", headers={"X-Request-ID": "trace-ok_01.a"})
        auth_res = client.get(
            "/api/v1/me?inviteCode=SECRET_QUERY",
            headers={"Authorization": "Bearer SUPER_SECRET_JWT", "X-Request-ID": "trace-auth-401"},
        )
        unsafe_ctrl_res = client.get("/api/health", headers={"X-Request-ID": "bad\r\ninjected"})
        oversized_res = client.get("/api/health", headers={"X-Request-ID": "x" * 100})

        monkeypatch.setitem(app.dependency_overrides, get_authenticated_user_id, lambda: uuid4())
        monkeypatch.setitem(app.dependency_overrides, get_connection, failing_connection)
        db_err_res = client.get("/api/v1/members", headers={"X-Request-ID": "trace-db-503"})

    assert ok_res.headers["X-Request-ID"] == "trace-ok_01.a"
    assert auth_res.status_code == 401 and auth_res.headers["X-Request-ID"] == "trace-auth-401"
    assert db_err_res.status_code == 503 and db_err_res.headers["X-Request-ID"] == "trace-db-503"
    assert unsafe_ctrl_res.headers["X-Request-ID"] != "bad\r\ninjected"
    assert "\r" not in unsafe_ctrl_res.headers["X-Request-ID"]
    assert "\n" not in unsafe_ctrl_res.headers["X-Request-ID"]
    assert len(oversized_res.headers["X-Request-ID"]) <= 64

    records = [json.loads(record.message) for record in caplog.records if record.name == "karno.request"]
    by_id = {entry["request_id"]: entry for entry in records}
    assert by_id["trace-ok_01.a"]["status_code"] == 200
    assert by_id["trace-auth-401"]["error_code"] == "UNAUTHENTICATED"
    assert by_id["trace-db-503"]["error_code"] == "DATABASE_UNAVAILABLE"

    joined_logs = "\n".join(record.message for record in caplog.records)
    assert "SUPER_SECRET_JWT" not in joined_logs
    assert "SECRET_QUERY" not in joined_logs
    assert "SECRET_PW_LOG" not in joined_logs


def test_unexpected_exception_returns_500_json_and_logs_without_secrets(monkeypatch, caplog):
    caplog.set_level(logging.INFO, logger="karno.request")

    def boom():
        raise RuntimeError("UNEXPECTED_INTERNAL_SECRET_MSG")

    monkeypatch.setitem(app.dependency_overrides, get_authenticated_user_id, boom)
    with TestClient(app, raise_server_exceptions=False) as client:
        res = client.get("/api/v1/me", headers={"X-Request-ID": "trace-unexpected-500"})

    assert res.status_code == 500
    assert res.headers["content-type"].startswith("application/json")
    assert res.headers["X-Request-ID"] == "trace-unexpected-500"
    assert res.json()["error"]["code"] == "INTERNAL_ERROR"
    assert "UNEXPECTED_INTERNAL_SECRET_MSG" not in res.text

    records = [json.loads(record.message) for record in caplog.records if record.name == "karno.request"]
    matching = [entry for entry in records if entry["request_id"] == "trace-unexpected-500"]
    assert len(matching) == 1
    assert matching[0]["status_code"] == 500 and matching[0]["error_code"] == "INTERNAL_ERROR"
    assert res.headers["Cache-Control"] == "private, no-store"
    assert res.headers["X-Content-Type-Options"] == "nosniff"
    assert "UNEXPECTED_INTERNAL_SECRET_MSG" not in "\n".join(record.message for record in caplog.records)


def test_api_success_and_error_responses_have_security_headers(world):
    client = world.sign_in(world.user(world.organization()))
    success = client.get("/api/v1/posts")
    missing = client.get(f"/api/v1/posts/{uuid4()}")
    health = client.get("/api/health")

    for response in (success, missing):
        assert response.headers["Cache-Control"] == "private, no-store"
        assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert "Cache-Control" not in health.headers
    assert "X-Content-Type-Options" not in health.headers


def test_readiness_on_migrated_postgres_database(world, monkeypatch):
    with TestClient(app) as client:
        ok_res = client.get("/api/ready")
    assert ok_res.status_code == 200
    assert ok_res.json()["database"] == "ok"
    assert ok_res.json()["schema"] == "ok"

    monkeypatch.setattr(app_db, "get_expected_schema_revisions", lambda: frozenset({"9999_unapplied"}))
    with TestClient(app) as client:
        mismatch_res = client.get("/api/ready")
    assert mismatch_res.status_code == 503
    assert mismatch_res.json()["error"]["code"] == "SCHEMA_NOT_READY"


def test_lock_timeout_returns_503_rolls_back_and_recovers_on_postgres(world, monkeypatch):
    org_id = world.organization("ロック競合テスト団体")
    author_id = world.user(org_id, "テスト投稿者")
    client = world.sign_in(author_id)

    created = client.post("/api/v1/posts", json={"title": "初期タイトル", "body": "ロック前の本文"})
    assert created.status_code == 201
    post_id = created.json()["id"]

    monkeypatch.setenv("DB_LOCK_TIMEOUT_MS", "200")
    with world.engine.connect() as locker:
        with locker.begin():
            locker.execute(text("SELECT id FROM feed_posts WHERE id = :id FOR UPDATE"), {"id": post_id}).scalar_one()
            blocked = client.patch(f"/api/v1/posts/{post_id}", json={"body": "タイムアウトで更新されない本文"})
            assert blocked.status_code == 503
            assert blocked.json()["error"]["code"] == "DATABASE_UNAVAILABLE"

    # After lock release, subsequent transaction succeeds cleanly and prior update was rolled back.
    detail = client.get(f"/api/v1/posts/{post_id}")
    assert detail.status_code == 200
    assert detail.json()["body"] == "ロック前の本文"

    recovered = client.patch(f"/api/v1/posts/{post_id}", json={"body": "ロック解放後の更新本文"})
    assert recovered.status_code == 200
    assert recovered.json()["body"] == "ロック解放後の更新本文"


def test_set_local_timeouts_do_not_leak_across_pooled_connections(world, monkeypatch):
    org_id = world.organization("タイムアウト非漏えい団体")
    user_id = world.user(org_id, "ユーザー")
    client = world.sign_in(user_id)

    monkeypatch.setenv("DB_STATEMENT_TIMEOUT_MS", "250")
    monkeypatch.setenv("DB_LOCK_TIMEOUT_MS", "220")
    response = client.get("/api/v1/posts")
    assert response.status_code == 200

    with world.engine.connect() as connection:
        stmt_timeout = connection.execute(text("SHOW statement_timeout")).scalar_one()
        lock_timeout = connection.execute(text("SHOW lock_timeout")).scalar_one()
    assert stmt_timeout != "250ms"
    assert lock_timeout != "220ms"


def test_get_me_applies_request_timeouts(monkeypatch):
    executed_sql: list[str] = []
    user_id = uuid4()

    class _FakeMeResult:
        def __init__(self, mapping=None, scalars_list=None) -> None:
            self._mapping = mapping
            self._scalars_list = scalars_list if scalars_list is not None else []

        def mappings(self):
            return self

        def one(self):
            return self._mapping

        def scalars(self):
            return self

        def all(self):
            return list(self._scalars_list)

    def on_execute(sql: str, _params):
        executed_sql.append(sql.strip())
        if "FROM memberships" in sql:
            return _FakeMeResult(scalars_list=[])
        if "FROM users AS u" in sql:
            return _FakeMeResult(
                mapping={
                    "display_name": "メンバー",
                    "avatar_url": None,
                    "bio": "",
                    "visibility": "org",
                    "profile_completed": False,
                    "organization_id": None,
                    "organization_name": None,
                    "tags": [],
                }
            )
        return _FakeMeResult()

    monkeypatch.setitem(app.dependency_overrides, get_authenticated_user_id, lambda: user_id)
    monkeypatch.setitem(app.dependency_overrides, get_db_engine, lambda: _FakeEngine(on_execute=on_execute))
    with TestClient(app) as client:
        response = client.get("/api/v1/me")

    assert response.status_code == 200
    assert executed_sql[0].startswith("SET LOCAL statement_timeout =")
    assert executed_sql[1].startswith("SET LOCAL lock_timeout =")
    assert executed_sql[2].startswith("INSERT INTO users")
