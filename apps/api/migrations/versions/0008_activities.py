"""Store activities, their members and tags."""

from alembic import op

revision = "0008_activities"
down_revision = "0007_profile_tags"
branch_labels = None
depends_on = None

TABLES = ("activities", "activity_members", "activity_tags",)


def upgrade() -> None:
    op.execute("""
        CREATE TABLE activities (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
            creator_id uuid NOT NULL REFERENCES users,
            title varchar(50) NOT NULL CHECK (length(btrim(title)) > 0),
            description varchar(1000) NOT NULL CHECK (length(btrim(description)) > 0),
            capacity integer NOT NULL CHECK (capacity BETWEEN 2 AND 100),
            duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 5 AND 15),
            status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'completed', 'cancelled')),
            started_at timestamptz,
            created_at timestamptz NOT NULL DEFAULT now(),
            UNIQUE (organization_id, id)
        )
    """)
    op.execute("""
        CREATE INDEX activities_list_order ON activities (organization_id, created_at DESC, id DESC)
    """)
    op.execute("""
        CREATE TABLE activity_members (
            organization_id uuid NOT NULL,
            activity_id uuid NOT NULL,
            user_id uuid NOT NULL,
            status text NOT NULL CHECK (status IN ('invited', 'joined', 'declined')),
            joined_at timestamptz,
            PRIMARY KEY (activity_id, user_id),
            FOREIGN KEY (organization_id, activity_id) REFERENCES activities (organization_id, id) ON DELETE CASCADE,
            FOREIGN KEY (organization_id, user_id) REFERENCES memberships ON DELETE CASCADE
        )
    """)
    op.execute("""
        CREATE TABLE activity_tags (
            activity_id uuid NOT NULL REFERENCES activities ON DELETE CASCADE,
            tag_id uuid NOT NULL REFERENCES tags,
            PRIMARY KEY (activity_id, tag_id)
        )
    """)
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("activity_tags")
    op.drop_table("activity_members")
    op.drop_table("activities")
