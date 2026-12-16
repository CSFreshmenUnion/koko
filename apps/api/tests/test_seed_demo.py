from uuid import uuid4

import pytest
from sqlalchemy import create_engine, text

from app import seed_demo


def test_seed_can_run_twice_and_supports_the_demo(world):
    organization = world.organization()
    for _ in range(2):
        with world.engine.begin() as connection:
            seed_demo.seed(connection, organization)
            world.users = list(connection.execute(
                text("SELECT user_id FROM memberships WHERE organization_id = :org"), {"org": organization}
            ).scalars())
            counts = [
                connection.execute(
                    text(f"SELECT count(*) FROM {table} WHERE organization_id = :org"), {"org": organization}
                ).scalar_one()
                for table in ("memberships", "feed_posts", "activities")
            ]
        assert counts == [6, 12, 2]

    client = world.sign_in(world.user(organization))
    posts = client.get("/api/v1/posts").json()["items"]
    assert posts[0]["body"] == seed_demo.POSTS[-1][1]
    first = posts[-1]["id"]
    replies = client.get(f"/api/v1/posts/{first}/replies").json()["items"]
    assert [reply["body"] for reply in replies] == [seed_demo.POSTS[i][1] for i in (6, 7, 8)]
    assert len(client.get(f"/api/v1/posts/{first}/related").json()) == 3


def test_seed_requires_an_existing_organization(world):
    with world.engine.begin() as connection, pytest.raises(ValueError, match="団体"):
        seed_demo.seed(connection, uuid4())


def test_remote_database_requires_a_flag(monkeypatch):
    engine = create_engine("postgresql+psycopg://user:secret@db.example.invalid/app")
    monkeypatch.setattr(seed_demo, "create_db_engine", lambda: engine)
    monkeypatch.setattr("sys.argv", ["seed_demo", "--organization", str(uuid4())])
    with pytest.raises(SystemExit, match="--allow-remote") as error:
        seed_demo.main()
    assert "secret" not in str(error.value)
