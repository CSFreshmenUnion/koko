import pytest

from app.db import DatabaseConfigurationError, create_db_engine


def test_database_url_is_required(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with pytest.raises(ValueError, match="DATABASE_URL is required"):
        create_db_engine()


def test_postgresql_url_preserves_ssl_options(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://test:test@localhost/test?sslmode=require")
    engine = create_db_engine()
    try:
        assert engine.url.drivername == "postgresql+psycopg"
        assert engine.url.query["sslmode"] == "require"
    finally:
        engine.dispose()


def test_db_engine_applies_and_validates_timeouts(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://test:test@localhost/test")
    monkeypatch.setenv("DB_CONNECT_TIMEOUT_SECONDS", "7")
    monkeypatch.setenv("DB_POOL_TIMEOUT_SECONDS", "9")
    engine = create_db_engine()
    try:
        assert engine.pool._timeout == 9
    finally:
        engine.dispose()

    monkeypatch.setenv("DB_CONNECT_TIMEOUT_SECONDS", "0")
    with pytest.raises(DatabaseConfigurationError, match="DB_CONNECT_TIMEOUT_SECONDS"):
        create_db_engine()

    monkeypatch.setenv("DB_CONNECT_TIMEOUT_SECONDS", "5")
    monkeypatch.setenv("DB_POOL_TIMEOUT_SECONDS", "not-an-int")
    with pytest.raises(DatabaseConfigurationError, match="DB_POOL_TIMEOUT_SECONDS"):
        create_db_engine()
