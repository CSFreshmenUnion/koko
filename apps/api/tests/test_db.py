import pytest
from sqlalchemy import make_url

from app.db import DatabaseConfigurationError, create_db_engine, validate_remote_tls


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


@pytest.mark.parametrize("host", ["localhost", "127.0.0.1", "[::1]", "db", "host.docker.internal"])
def test_local_db_hosts_do_not_require_sslmode(monkeypatch, host):
    monkeypatch.setenv("DB_REQUIRE_TLS_REMOTE", "1")
    monkeypatch.setenv("DATABASE_URL", f"postgresql://test:test@{host}/test")
    engine = create_db_engine()
    engine.dispose()


@pytest.mark.parametrize("suffix", ["", "?sslmode=disable", "?sslmode=allow", "?sslmode=prefer"])
def test_remote_db_rejects_unsafe_sslmode_without_leaking_secrets(monkeypatch, suffix):
    url_text = f"postgresql://user:SUPER_SECRET_PW@db.remote.example.com:5432/prod{suffix}"
    with pytest.raises(DatabaseConfigurationError) as error:
        validate_remote_tls(make_url(url_text))
    assert "SUPER_SECRET_PW" not in str(error.value)
    assert "db.remote.example.com" not in str(error.value)

    monkeypatch.setenv("DB_REQUIRE_TLS_REMOTE", "true")
    monkeypatch.setenv("DATABASE_URL", url_text)
    with pytest.raises(DatabaseConfigurationError) as engine_error:
        create_db_engine()
    assert "SUPER_SECRET_PW" not in str(engine_error.value)


@pytest.mark.parametrize("sslmode", ["require", "verify-ca", "verify-full"])
def test_remote_db_accepts_safe_sslmode(monkeypatch, sslmode):
    monkeypatch.setenv("DB_REQUIRE_TLS_REMOTE", "1")
    monkeypatch.setenv("DATABASE_URL", f"postgresql://test:test@db.remote.example.com:5432/prod?sslmode={sslmode}")
    engine = create_db_engine()
    try:
        assert engine.url.query["sslmode"] == sslmode
    finally:
        engine.dispose()
