"""Create app users and organization memberships."""

from alembic import op

revision = "0002_user_memberships"
down_revision = "0001_baseline"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE users (
            id uuid PRIMARY KEY,
            display_name varchar(30) NOT NULL,
            avatar_url text,
            bio varchar(500) NOT NULL DEFAULT '',
            profile_completed boolean NOT NULL DEFAULT false,
            created_at timestamptz NOT NULL DEFAULT now()
        )
    """)
    op.execute("""
        CREATE TABLE organizations (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            name varchar(100) NOT NULL,
            description varchar(500) NOT NULL DEFAULT '',
            invite_code_hash text NOT NULL UNIQUE
        )
    """)
    op.execute("""
        CREATE TABLE memberships (
            organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
            user_id uuid NOT NULL UNIQUE REFERENCES users ON DELETE CASCADE,
            role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
            status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'left')),
            PRIMARY KEY (organization_id, user_id)
        )
    """)


def downgrade() -> None:
    op.drop_table("memberships")
    op.drop_table("organizations")
    op.drop_table("users")
