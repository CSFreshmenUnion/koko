"""Store results, questions and impressions shared in activities."""

from alembic import op

revision = "0009_activity_posts"
down_revision = "0008_activities"
branch_labels = None
depends_on = None

TABLES = ("activity_posts",)


def upgrade() -> None:
    op.execute("""
        CREATE TABLE activity_posts (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            activity_id uuid NOT NULL REFERENCES activities ON DELETE CASCADE,
            author_id uuid NOT NULL REFERENCES users,
            kind text NOT NULL CHECK (kind IN ('result', 'question', 'impression')),
            content varchar(2000) NOT NULL CHECK (length(btrim(content)) > 0),
            created_at timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("""
        CREATE INDEX activity_posts_order ON activity_posts (activity_id, created_at, id)
    """)
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("activity_posts")
