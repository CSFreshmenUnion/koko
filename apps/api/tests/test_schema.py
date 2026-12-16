import pytest
from sqlalchemy import text
from sqlalchemy.exc import DataError, IntegrityError


def test_post_reply_schema_constraints(world):
    org = world.organization()
    other_org = world.organization("他団体")
    author = world.user(org)
    other_author = world.user(other_org)
    with world.engine.begin() as connection:
        root = connection.execute(text("""
            INSERT INTO feed_posts (organization_id, author_id, body, title)
            VALUES (:org, :author, 'root', 'title') RETURNING id
        """), {"org": org, "author": author}).scalar_one()
        reply = connection.execute(text("""
            INSERT INTO feed_posts (organization_id, author_id, body, reply_to_id, root_post_id)
            VALUES (:org, :author, 'reply', :root, :root) RETURNING id
        """), {"org": org, "author": author, "root": root}).scalar_one()
        nested = connection.execute(text("""
            INSERT INTO feed_posts (organization_id, author_id, body, reply_to_id, root_post_id)
            VALUES (:org, :author, 'nested', :reply, :root) RETURNING id
        """), {"org": org, "author": author, "reply": reply, "root": root}).scalar_one()
        assert connection.execute(text("SELECT count(*) FROM feed_posts WHERE id = ANY(:ids)"), {"ids": [root, reply, nested]}).scalar_one() == 3
        connection.execute(text("INSERT INTO feed_post_tags (post_id, tag) VALUES (:post, 'Python')"), {"post": root})
        with pytest.raises(IntegrityError):
            with connection.begin_nested():
                connection.execute(text("INSERT INTO feed_post_tags (post_id, tag) VALUES (:post, 'Python')"), {"post": root})
        with pytest.raises(IntegrityError):
            with connection.begin_nested():
                connection.execute(text("INSERT INTO feed_posts (organization_id, author_id, body, reply_to_id, root_post_id) VALUES (:org, :author, 'cross', :root, :root)"), {"org": other_org, "author": other_author, "root": root})
        for stmt, params in [
            ("INSERT INTO feed_posts (organization_id, author_id, body) VALUES (:org, :author, :value)", {"org": org, "author": author, "value": "x" * 1001}),
            ("INSERT INTO feed_post_tags (post_id, tag) VALUES (:post, :value)", {"post": root, "value": "x" * 31}),
            ("INSERT INTO feed_posts (organization_id, author_id, body, title) VALUES (:org, :author, 'x', :value)", {"org": org, "author": author, "value": "x" * 101}),
        ]:
            with pytest.raises((IntegrityError, DataError)):
                with connection.begin_nested():
                    connection.execute(text(stmt), params)


def test_all_public_application_tables_have_rls(world):
    with world.engine.connect() as connection:
        rows = connection.execute(text("""
            SELECT c.relname, c.relrowsecurity
            FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> 'alembic_version'
        """)).all()
    assert rows
    assert all(enabled for _, enabled in rows)
