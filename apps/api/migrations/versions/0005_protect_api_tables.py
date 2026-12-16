"""Protect API tables from direct client-role reads."""

from alembic import op

revision = "0005_protect_api_tables"
down_revision = "0004_feed_posts"
branch_labels = None
depends_on = None

TABLES = ("users", "organizations", "memberships", "invite_attempts", "feed_posts", "feed_post_tags")


def upgrade() -> None:
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    for table in reversed(TABLES):
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
