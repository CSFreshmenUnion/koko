"""Fixtures for tests that run against a migrated PostgreSQL database."""

from os import environ
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from app.auth import get_authenticated_user_id
from app.db import create_db_engine, get_db_engine
from app.main import app
from tests.db_guard import (
    UnsafeTestDatabaseError,
    is_truthy_env,
    resolve_test_database_url_or_skip,
    validate_test_database_url,
)


def pytest_configure(config: pytest.Config) -> None:
    try:
        validate_test_database_url(
            environ.get("TEST_DATABASE_URL"),
            require_db=is_truthy_env(environ.get("REQUIRE_DB_TESTS")),
            allow_remote=is_truthy_env(environ.get("ALLOW_REMOTE_TEST_DB")),
        )
    except UnsafeTestDatabaseError as error:
        raise pytest.UsageError(str(error)) from None


class World:
    """Create fictional organizations and users, and switch the signed-in user."""

    def __init__(self, engine: Engine, client: TestClient) -> None:
        self.engine = engine
        self.client = client
        self.current_user: UUID | None = None
        self.organizations: list[UUID] = []
        self.users: list[UUID] = []

    def organization(self, name: str = "テスト団体") -> UUID:
        organization_id = uuid4()
        with self.engine.begin() as connection:
            connection.execute(
                text("INSERT INTO organizations (id, name, invite_code_hash) VALUES (:id, :name, :hash)"),
                {"id": organization_id, "name": name, "hash": str(organization_id)},
            )
        self.organizations.append(organization_id)
        return organization_id

    def user(self, organization_id: UUID | None = None, name: str = "テストメンバー") -> UUID:
        user_id = uuid4()
        with self.engine.begin() as connection:
            connection.execute(
                text("INSERT INTO users (id, display_name) VALUES (:id, :name)"), {"id": user_id, "name": name}
            )
            if organization_id is not None:
                connection.execute(
                    text("INSERT INTO memberships (organization_id, user_id) VALUES (:org, :user)"),
                    {"org": organization_id, "user": user_id},
                )
        self.users.append(user_id)
        return user_id

    def sign_in(self, user_id: UUID) -> TestClient:
        self.current_user = user_id
        return self.client


@pytest.fixture
def world(monkeypatch):
    test_database_url = resolve_test_database_url_or_skip()
    monkeypatch.setenv("DATABASE_URL", test_database_url)
    engine = create_db_engine()
    with TestClient(app) as client:
        state = World(engine, client)
        monkeypatch.setitem(app.dependency_overrides, get_authenticated_user_id, lambda: state.current_user)
        monkeypatch.setitem(app.dependency_overrides, get_db_engine, lambda: engine)
        try:
            yield state
        finally:
            try:
                with engine.begin() as connection:
                    connection.execute(
                        text("DELETE FROM organizations WHERE id = ANY(:ids)"), {"ids": state.organizations}
                    )
                    connection.execute(text("DELETE FROM users WHERE id = ANY(:ids)"), {"ids": state.users})
            finally:
                engine.dispose()
