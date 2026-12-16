"""Add post titles, size limits and likes."""

from alembic import op

revision = "0006_post_title_likes"
down_revision = "0005_protect_api_tables"
branch_labels = None
depends_on = None

TABLES = ("feed_post_likes",)


def upgrade() -> None:
    op.execute("""
        ALTER TABLE feed_posts
            ADD COLUMN title varchar(100) CHECK (length(btrim(title)) > 0),
            ADD CONSTRAINT feed_posts_body_limit CHECK (char_length(body) <= 1000) NOT VALID
    """)
    op.execute("""
        ALTER TABLE feed_post_tags
            ADD CONSTRAINT feed_post_tags_tag_limit CHECK (char_length(tag) <= 30) NOT VALID
    """)
    op.execute("""
        CREATE INDEX feed_post_tags_tag_key ON feed_post_tags (lower(tag))
    """)
    op.execute("""
        CREATE INDEX feed_posts_direct_replies ON feed_posts (reply_to_id) WHERE reply_to_id IS NOT NULL
    """)
    op.execute("""
        CREATE TABLE feed_post_likes (
            post_id uuid NOT NULL REFERENCES feed_posts ON DELETE CASCADE,
            user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
            created_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (post_id, user_id)
        )
    """)
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.execute("DROP INDEX feed_posts_direct_replies")
    op.execute("DROP INDEX feed_post_tags_tag_key")
    op.execute("ALTER TABLE feed_post_tags DROP CONSTRAINT feed_post_tags_tag_limit")
    op.execute("ALTER TABLE feed_posts DROP CONSTRAINT feed_posts_body_limit, DROP COLUMN title")
    op.drop_table("feed_post_likes")
