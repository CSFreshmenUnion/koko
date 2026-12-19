"""Add organization update time and private, bounded icon storage."""
from alembic import op

revision = "0014_organization_settings"
down_revision = "0013_organization_admin"
branch_labels = None
depends_on = None

def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("SET LOCAL statement_timeout = '30s'")
    op.execute("ALTER TABLE organizations ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP")
    op.execute("""
        CREATE TABLE IF NOT EXISTS organization_icons (
            organization_id uuid PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
            version uuid NOT NULL,
            content bytea NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 2097152),
            updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    """)
    op.execute("ALTER TABLE organization_icons ENABLE ROW LEVEL SECURITY")

def downgrade() -> None:
    # Additive data is retained so rolling back code cannot erase uploaded icons.
    pass
