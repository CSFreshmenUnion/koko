"""PostgreSQL connection shared by the API and migration tools."""

from functools import lru_cache
from os import environ

from sqlalchemy import Engine, create_engine, make_url, text
from sqlalchemy.exc import ArgumentError, SQLAlchemyError


def create_db_engine() -> Engine:
    connection_string = environ.get("DATABASE_URL", "").strip()
    if not connection_string:
        raise ValueError("DATABASE_URL is required.")

    try:
        url = make_url(connection_string)
    except ArgumentError:
        raise ValueError("DATABASE_URL must be a valid PostgreSQL URL.") from None
    if url.drivername not in {"postgres", "postgresql", "postgresql+psycopg"}:
        raise ValueError("DATABASE_URL must use PostgreSQL with psycopg.")

    return create_engine(
        url.set(drivername="postgresql+psycopg"),
        pool_pre_ping=True,
        connect_args={"connect_timeout": 5},
    )


@lru_cache(maxsize=1)
def get_db_engine() -> Engine:
    return create_db_engine()


def main() -> None:
    try:
        engine = create_db_engine()
        try:
            with engine.connect() as connection:
                connection.execute(text("SELECT 1")).scalar_one()
        finally:
            engine.dispose()
    except ValueError as error:
        raise SystemExit(str(error)) from None
    except SQLAlchemyError:
        raise SystemExit("PostgreSQL connection check failed. Verify DATABASE_URL and network access.") from None
    print("PostgreSQL connection OK.")


if __name__ == "__main__":
    main()
