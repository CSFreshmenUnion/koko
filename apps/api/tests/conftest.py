import os

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

BASE_URL = os.environ.get("DATABASE_URL", "postgresql+psycopg://karno:karno@localhost:47314/karno")
TEST_URL = make_url(BASE_URL).set(database="karno_test")
os.environ["DATABASE_URL"] = TEST_URL.render_as_string(hide_password=False)
os.environ["APP_ENV"] = "development"

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

HERE = os.path.dirname(__file__)


@pytest.fixture(scope="session", autouse=True)
def database():
    admin = create_engine(make_url(BASE_URL), isolation_level="AUTOCOMMIT")
    with admin.connect() as conn:
        if not conn.execute(text("select 1 from pg_database where datname = 'karno_test'")).first():
            conn.execute(text("create database karno_test"))
    admin.dispose()
    cfg = Config(os.path.join(HERE, "..", "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(HERE, "..", "migrations"))
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    yield


@pytest.fixture(autouse=True)
def clean(database):
    from app.db import engine
    from app.seed import run

    with engine.begin() as conn:
        tables = conn.execute(text(
            "select tablename from pg_tables where schemaname = 'public' and tablename <> 'alembic_version'")).scalars().all()
        conn.execute(text("truncate " + ", ".join(tables) + " cascade"))
    run()
    yield


@pytest.fixture
def make_client():
    from app.main import app

    def _make(name: str | None = None) -> TestClient:
        """Return a client, signed in as the seed member `name` when given."""
        client = TestClient(app, raise_server_exceptions=False)
        if name:
            users = {u["displayName"]: u["id"] for u in client.get("/api/v1/auth/users").json()}
            res = client.post("/api/v1/auth/select", json={"userId": users[name]})
            assert res.status_code == 200, res.text
        return client

    return _make
