"""Store posts, replies and their tags."""

from alembic import op

revision = "0004_feed_posts"
down_revision = "0003_invite_attempts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE feed_posts (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
            author_id uuid NOT NULL REFERENCES users,
            body text NOT NULL CHECK (length(btrim(body)) > 0),
            reply_to_id uuid,
            root_post_id uuid,
            created_at timestamptz NOT NULL DEFAULT now(),
            UNIQUE (organization_id, id),
            CHECK ((reply_to_id IS NULL) = (root_post_id IS NULL)),
            FOREIGN KEY (organization_id, reply_to_id) REFERENCES feed_posts (organization_id, id),
            FOREIGN KEY (organization_id, root_post_id) REFERENCES feed_posts (organization_id, id)
        )
    """)
    op.execute("""
        CREATE INDEX feed_posts_feed_order ON feed_posts (organization_id, created_at DESC, id DESC)
        WHERE root_post_id IS NULL
    """)
    op.execute("""
        CREATE INDEX feed_posts_reply_order ON feed_posts (organization_id, root_post_id, created_at, id)
        WHERE root_post_id IS NOT NULL
    """)
    op.execute("""
        CREATE TABLE feed_post_tags (
            post_id uuid NOT NULL REFERENCES feed_posts ON DELETE CASCADE,
            tag text NOT NULL CHECK (length(btrim(tag)) > 0),
            PRIMARY KEY (post_id, tag)
        )
    """)


def downgrade() -> None:
    op.drop_table("feed_post_tags")
    op.drop_table("feed_posts")
