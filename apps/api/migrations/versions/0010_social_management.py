"""Preserve deleted conversations and add organization-scoped follows."""

from alembic import op

revision = "0010_social_management"
down_revision = "0009_activity_posts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        ALTER TABLE feed_posts
            ADD COLUMN updated_at timestamptz,
            ADD COLUMN deleted_at timestamptz,
            DROP CONSTRAINT feed_posts_body_check,
            ADD CONSTRAINT feed_posts_content_state CHECK (
                (deleted_at IS NULL AND length(btrim(body)) > 0)
                OR (deleted_at IS NOT NULL AND body = '' AND title IS NULL)
            )
    """)
    op.execute("""
        CREATE INDEX feed_posts_author_order
        ON feed_posts (organization_id, author_id, created_at DESC, id DESC)
        WHERE deleted_at IS NULL
    """)
    op.execute("CREATE INDEX feed_post_likes_user_order ON feed_post_likes (user_id, created_at DESC, post_id DESC)")
    op.execute("""
        CREATE TABLE member_follows (
            organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
            follower_id uuid NOT NULL,
            followed_id uuid NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (organization_id, follower_id, followed_id),
            CHECK (follower_id <> followed_id),
            FOREIGN KEY (organization_id, follower_id)
                REFERENCES memberships (organization_id, user_id) ON DELETE CASCADE,
            FOREIGN KEY (organization_id, followed_id)
                REFERENCES memberships (organization_id, user_id) ON DELETE CASCADE
        )
    """)
    op.execute("ALTER TABLE member_follows ENABLE ROW LEVEL SECURITY")
    op.execute("""
        CREATE INDEX member_follows_following_order
        ON member_follows (organization_id, follower_id, created_at DESC, followed_id DESC)
    """)
    op.execute("""
        CREATE INDEX member_follows_followers_order
        ON member_follows (organization_id, followed_id, created_at DESC, follower_id DESC)
    """)


def downgrade() -> None:
    op.drop_table("member_follows")
    op.execute("DROP INDEX feed_post_likes_user_order")
    op.execute("DROP INDEX feed_posts_author_order")
    # Original content is intentionally not recoverable after deletion.
    op.execute("ALTER TABLE feed_posts DROP CONSTRAINT feed_posts_content_state")
    op.execute("UPDATE feed_posts SET body = '削除された投稿' WHERE deleted_at IS NOT NULL")
    op.execute("""
        ALTER TABLE feed_posts DROP COLUMN deleted_at, DROP COLUMN updated_at,
            ADD CONSTRAINT feed_posts_body_check CHECK (length(btrim(body)) > 0)
    """)
