"""Validate existing limits without modifying stored data."""
from alembic import op
revision = "0011_validate_feed_limits"
down_revision = "0010_social_management"
branch_labels = depends_on = None

def upgrade():
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("SET LOCAL statement_timeout = '30s'")
    op.execute("ALTER TABLE feed_posts VALIDATE CONSTRAINT feed_posts_body_limit")
    op.execute("ALTER TABLE feed_post_tags VALIDATE CONSTRAINT feed_post_tags_tag_limit")

def downgrade():
    pass
