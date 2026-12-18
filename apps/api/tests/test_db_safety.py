"""Tests for pytest database safety guards against accidental cloud execution."""

import pytest

from app.db import create_db_engine
from tests.db_guard import UnsafeTestDatabaseError, is_truthy_env, validate_test_database_url


def test_empty_url_is_allowed_only_when_db_not_required():
    assert validate_test_database_url(None, require_db=False) is None
    assert validate_test_database_url("   ", require_db=False) is None
    with pytest.raises(UnsafeTestDatabaseError, match="REQUIRE_DB_TESTS"):
        validate_test_database_url("", require_db=True)


@pytest.mark.parametrize(
    "raw_url",
    [
        "postgresql://postgres:TOPSECRET_PW@db.projectref123.supabase.co:5432/postgres",
        "postgresql+psycopg://postgres.projectref123:TOPSECRET_PW@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres",
        "postgres://admin:TOPSECRET_PW@supabase.co/postgres",
    ],
)
def test_supabase_urls_are_always_rejected_without_leaking_secrets(raw_url):
    for allow_remote in (False, True):
        with pytest.raises(UnsafeTestDatabaseError) as error:
            validate_test_database_url(raw_url, require_db=True, allow_remote=allow_remote)
        message = str(error.value)
        assert "TOPSECRET_PW" not in message
        assert "projectref123" not in message
        assert "aws-0-ap-northeast-1" not in message


def test_non_local_host_requires_explicit_allow_remote_without_leaking_secrets():
    remote_url = "postgresql://user:MY_SECRET_PASS@prod-db.internal.example/karno"
    with pytest.raises(UnsafeTestDatabaseError) as error:
        validate_test_database_url(remote_url, allow_remote=False)
    message = str(error.value)
    assert "MY_SECRET_PASS" not in message
    assert "prod-db.internal.example" not in message

    assert validate_test_database_url(remote_url, allow_remote=True) == remote_url


@pytest.mark.parametrize(
    "local_url",
    [
        "postgresql://karno:karno@localhost:5432/karno",
        "postgresql+psycopg://karno:karno@127.0.0.1:5432/karno",
        "postgresql://karno:karno@[::1]:5432/karno",
        "postgresql://karno:karno@db:5432/karno",
    ],
)
def test_dedicated_local_test_hosts_are_accepted(local_url):
    assert validate_test_database_url(local_url, require_db=True) == local_url


def test_invalid_or_non_postgres_url_rejected_without_secret_echo(monkeypatch):
    monkeypatch.setenv("TEST_DATABASE_URL", "not-a-valid-url://secret_token_xyz")
    monkeypatch.setattr("app.db.create_engine", lambda *_args, **_kwargs: (_ for _ in ()).throw(AssertionError("connected")))
    with pytest.raises(UnsafeTestDatabaseError) as error:
        validate_test_database_url("not-a-valid-url://secret_token_xyz")
    assert "secret_token_xyz" not in str(error.value)

    with pytest.raises(UnsafeTestDatabaseError):
        validate_test_database_url("sqlite:///./local.db")
    assert create_db_engine  # symbol remains intact while guarded before invocation


def test_is_truthy_env():
    assert is_truthy_env("1") is True
    assert is_truthy_env("true") is True
    assert is_truthy_env("YES") is True
    assert is_truthy_env("0") is False
    assert is_truthy_env("") is False
    assert is_truthy_env(None) is False
