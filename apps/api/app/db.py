"""PostgreSQL connection shared by the API and migration tools."""

import argparse
from functools import lru_cache
from os import environ
from pathlib import Path
from typing import Literal

from alembic.script import ScriptDirectory
from sqlalchemy import Connection, Engine, URL, create_engine, make_url, text
from sqlalchemy.exc import (
    ArgumentError,
    DisconnectionError,
    InterfaceError,
    OperationalError,
    ProgrammingError,
    SQLAlchemyError,
    TimeoutError as SATimeoutError,
)

DEFAULT_CONNECT_TIMEOUT_SECONDS = 5
DEFAULT_POOL_TIMEOUT_SECONDS = 5
DEFAULT_STATEMENT_TIMEOUT_MS = 10000
DEFAULT_LOCK_TIMEOUT_MS = 3000
DEFAULT_READINESS_TIMEOUT_MS = 3000
LOCAL_DB_HOSTS = frozenset({"localhost", "127.0.0.1", "::1", "db", "host.docker.internal"})
SAFE_REMOTE_SSLMODES = frozenset({"require", "verify-ca", "verify-full"})

TRANSIENT_DB_SQLSTATES = frozenset(
    {
        "08000",
        "08001",
        "08003",
        "08004",
        "08006",
        "08007",
        "08P01",
        "53000",
        "53100",
        "53200",
        "53300",
        "53400",
        "55P03",
        "57014",
        "57P01",
        "57P02",
        "57P03",
    }
)

ReadinessState = Literal["ok", "database_unavailable", "schema_not_ready"]


class DatabaseConfigurationError(ValueError):
    """Raised when database URL or timeout configuration is missing or invalid."""


def _parse_bounded_int(env_name: str, default: int, *, minimum: int, maximum: int) -> int:
    raw_value = environ.get(env_name, "").strip()
    if not raw_value:
        return default
    try:
        parsed = int(raw_value)
    except ValueError:
        raise DatabaseConfigurationError(
            f"{env_name} must be an integer between {minimum} and {maximum}."
        ) from None
    if parsed < minimum or parsed > maximum:
        raise DatabaseConfigurationError(f"{env_name} must be an integer between {minimum} and {maximum}.")
    return parsed


def get_request_timeouts() -> tuple[int, int]:
    """Return configured per-transaction (statement_timeout_ms, lock_timeout_ms)."""
    statement_timeout_ms = _parse_bounded_int(
        "DB_STATEMENT_TIMEOUT_MS", DEFAULT_STATEMENT_TIMEOUT_MS, minimum=100, maximum=120000
    )
    lock_timeout_ms = _parse_bounded_int("DB_LOCK_TIMEOUT_MS", DEFAULT_LOCK_TIMEOUT_MS, minimum=100, maximum=60000)
    return statement_timeout_ms, lock_timeout_ms


def get_readiness_timeout_ms() -> int:
    """Return timeout in milliseconds for readiness checks."""
    return _parse_bounded_int("DB_READINESS_TIMEOUT_MS", DEFAULT_READINESS_TIMEOUT_MS, minimum=100, maximum=30000)


def apply_request_timeouts(
    connection: Connection,
    *,
    statement_timeout_ms: int | None = None,
    lock_timeout_ms: int | None = None,
) -> None:
    """Set transaction-scoped statement and lock timeouts compatible with transaction poolers."""
    default_statement_ms, default_lock_ms = get_request_timeouts()
    stmt_ms = default_statement_ms if statement_timeout_ms is None else int(statement_timeout_ms)
    lock_ms = default_lock_ms if lock_timeout_ms is None else int(lock_timeout_ms)
    if stmt_ms < 100 or stmt_ms > 120000:
        raise DatabaseConfigurationError("statement_timeout_ms must be between 100 and 120000.")
    if lock_ms < 100 or lock_ms > 60000:
        raise DatabaseConfigurationError("lock_timeout_ms must be between 100 and 60000.")
    # SET LOCAL resets automatically on COMMIT/ROLLBACK so session state never leaks across pooled requests.
    connection.execute(text(f"SET LOCAL statement_timeout = {stmt_ms}"))
    connection.execute(text(f"SET LOCAL lock_timeout = {lock_ms}"))


def _extract_sqlstate(error: SQLAlchemyError) -> str | None:
    orig = getattr(error, "orig", None)
    if orig is None:
        return None
    sqlstate = getattr(orig, "sqlstate", None) or getattr(orig, "pgcode", None)
    return str(sqlstate) if sqlstate else None


def is_transient_db_error(error: SQLAlchemyError) -> bool:
    """Distinguish connectivity/pool/lock/statement-timeout outages from logical DB errors."""
    if isinstance(error, (OperationalError, SATimeoutError, DisconnectionError, InterfaceError)):
        return True
    sqlstate = _extract_sqlstate(error)
    return sqlstate in TRANSIENT_DB_SQLSTATES if sqlstate else False


@lru_cache(maxsize=1)
def get_expected_schema_revisions() -> frozenset[str]:
    """Return expected Alembic head revision IDs bundled with the API."""
    migrations_dir = Path(__file__).resolve().parents[1] / "migrations"
    heads = ScriptDirectory(str(migrations_dir)).get_heads()
    return frozenset(heads)


def check_database_readiness(
    engine: Engine, *, expected_revisions: frozenset[str] | None = None
) -> ReadinessState:
    """Check DB connectivity and Alembic schema head compatibility within a short timeout."""
    expected = expected_revisions if expected_revisions is not None else get_expected_schema_revisions()
    readiness_timeout_ms = get_readiness_timeout_ms()
    try:
        with engine.begin() as connection:
            apply_request_timeouts(
                connection,
                statement_timeout_ms=readiness_timeout_ms,
                lock_timeout_ms=readiness_timeout_ms,
            )
            connection.execute(text("SELECT 1")).scalar_one()
            try:
                applied_rows = connection.execute(text("SELECT version_num FROM alembic_version")).scalars().all()
            except ProgrammingError as error:
                if _extract_sqlstate(error) == "42P01":
                    return "schema_not_ready"
                raise
    except SQLAlchemyError:
        return "database_unavailable"

    applied = frozenset(str(revision) for revision in applied_rows if revision)
    if not expected or applied != expected:
        return "schema_not_ready"
    return "ok"


def _is_truthy(value: str | None) -> bool:
    return (value or "").strip().lower() in {"1", "true", "yes", "on"}


def is_local_db_host(host: str | None) -> bool:
    return (host or "").strip().lower() in LOCAL_DB_HOSTS


def validate_remote_tls(url: URL) -> None:
    """Require TLS (require/verify-ca/verify-full) for non-local PostgreSQL connections without echoing secrets."""
    if is_local_db_host(url.host):
        return
    sslmode = str(url.query.get("sslmode") or "").strip().lower()
    if sslmode not in SAFE_REMOTE_SSLMODES:
        raise DatabaseConfigurationError(
            "Remote PostgreSQL connections require sslmode=require, verify-ca, or verify-full."
        )


def create_db_engine() -> Engine:
    connection_string = environ.get("DATABASE_URL", "").strip()
    if not connection_string:
        raise DatabaseConfigurationError("DATABASE_URL is required.")

    try:
        url = make_url(connection_string)
    except ArgumentError:
        raise DatabaseConfigurationError("DATABASE_URL must be a valid PostgreSQL URL.") from None
    if url.drivername not in {"postgres", "postgresql", "postgresql+psycopg"}:
        raise DatabaseConfigurationError("DATABASE_URL must use PostgreSQL with psycopg.")
    if _is_truthy(environ.get("DB_REQUIRE_TLS_REMOTE")):
        validate_remote_tls(url)

    connect_timeout = _parse_bounded_int(
        "DB_CONNECT_TIMEOUT_SECONDS", DEFAULT_CONNECT_TIMEOUT_SECONDS, minimum=1, maximum=60
    )
    pool_timeout = _parse_bounded_int(
        "DB_POOL_TIMEOUT_SECONDS", DEFAULT_POOL_TIMEOUT_SECONDS, minimum=1, maximum=60
    )

    return create_engine(
        url.set(drivername="postgresql+psycopg"),
        pool_pre_ping=True,
        pool_timeout=pool_timeout,
        connect_args={"connect_timeout": connect_timeout},
    )


@lru_cache(maxsize=1)
def get_db_engine() -> Engine:
    return create_db_engine()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check-schema",
        action="store_true",
        help="Verify that alembic_version matches the API's expected Alembic heads.",
    )
    parser.add_argument(
        "--check-tls",
        action="store_true",
        help="Verify safe TLS sslmode and active TLS session for non-local PostgreSQL hosts.",
    )
    args = parser.parse_args()
    try:
        engine = create_db_engine()
        try:
            if args.check_tls:
                validate_remote_tls(engine.url)
            if args.check_schema:
                status = check_database_readiness(engine)
                if status == "database_unavailable":
                    raise SystemExit("PostgreSQL connection check failed. Verify DATABASE_URL and network access.")
                if status == "schema_not_ready":
                    raise SystemExit("PostgreSQL schema is not at the expected Alembic head revision.")
            if args.check_tls:
                with engine.connect() as connection:
                    connection.execute(text("SELECT 1")).scalar_one()
                    pgconn = getattr(getattr(connection.connection, "driver_connection", None), "pgconn", None)
                    ssl_in_use = bool(getattr(pgconn, "ssl_in_use", False))
                    if not is_local_db_host(engine.url.host) and not ssl_in_use:
                        raise SystemExit("Remote PostgreSQL connection is not using TLS.")
            elif not args.check_schema:
                with engine.connect() as connection:
                    connection.execute(text("SELECT 1")).scalar_one()
        finally:
            engine.dispose()
    except ValueError as error:
        raise SystemExit(str(error)) from None
    except SQLAlchemyError:
        raise SystemExit("PostgreSQL connection check failed. Verify DATABASE_URL and network access.") from None
    if args.check_schema and args.check_tls:
        tls_label = "remote TLS active" if not is_local_db_host(engine.url.host) else "local host"
        print(f"PostgreSQL readiness OK ({tls_label}).")
    elif args.check_tls:
        tls_label = "remote TLS active" if not is_local_db_host(engine.url.host) else "local host"
        print(f"PostgreSQL TLS OK ({tls_label}).")
    elif args.check_schema:
        print("PostgreSQL readiness OK.")
    else:
        print("PostgreSQL connection OK.")


if __name__ == "__main__":
    main()
