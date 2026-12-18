"""Guard rails preventing pytest from connecting to non-local or Supabase databases."""

from os import environ

import pytest
from sqlalchemy import make_url
from sqlalchemy.exc import ArgumentError

LOCAL_TEST_DB_HOSTS = frozenset({"localhost", "127.0.0.1", "::1", "db"})
FORBIDDEN_CLOUD_HOST_SUFFIXES = (".supabase.co", ".supabase.com")


class UnsafeTestDatabaseError(RuntimeError):
    """Raised when TEST_DATABASE_URL is missing under strict mode or targets a forbidden host."""


def is_truthy_env(value: str | None) -> bool:
    return (value or "").strip().lower() in {"1", "true", "yes", "on"}


def validate_test_database_url(
    raw_url: str | None,
    *,
    require_db: bool = False,
    allow_remote: bool = False,
) -> str | None:
    """Validate TEST_DATABASE_URL without echoing credentials or hostnames in errors."""
    cleaned = (raw_url or "").strip()
    if not cleaned:
        if require_db:
            raise UnsafeTestDatabaseError("REQUIRE_DB_TESTS is enabled, but TEST_DATABASE_URL is not set.")
        return None

    try:
        url = make_url(cleaned)
    except ArgumentError:
        raise UnsafeTestDatabaseError("TEST_DATABASE_URL is not a valid PostgreSQL URL.") from None

    if url.drivername not in {"postgres", "postgresql", "postgresql+psycopg"}:
        raise UnsafeTestDatabaseError("TEST_DATABASE_URL must use a PostgreSQL driver.")

    host = (url.host or "").strip().lower()
    if not host:
        raise UnsafeTestDatabaseError("TEST_DATABASE_URL must specify a database host.")

    if host in {"supabase.co", "supabase.com"} or host.endswith(FORBIDDEN_CLOUD_HOST_SUFFIXES):
        raise UnsafeTestDatabaseError("Refusing to run pytest against a Supabase database host.")

    if host not in LOCAL_TEST_DB_HOSTS and not allow_remote:
        raise UnsafeTestDatabaseError(
            "TEST_DATABASE_URL must point to a dedicated local test database host (localhost, 127.0.0.1, ::1, or db)."
        )

    return cleaned


def resolve_test_database_url_or_skip() -> str:
    """Return a validated TEST_DATABASE_URL, or skip/fail appropriately inside a test or fixture."""
    try:
        url = validate_test_database_url(
            environ.get("TEST_DATABASE_URL"),
            require_db=is_truthy_env(environ.get("REQUIRE_DB_TESTS")),
            allow_remote=is_truthy_env(environ.get("ALLOW_REMOTE_TEST_DB")),
        )
    except UnsafeTestDatabaseError as error:
        pytest.fail(str(error))
    if url is None:
        pytest.skip("requires a migrated local test database")
    return url
