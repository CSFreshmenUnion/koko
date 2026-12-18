"""Add created_by owner column to organizations for organization administration."""

from alembic import op

revision = "0013_organization_admin"
down_revision = "0012_multiple_organizations"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("SET LOCAL statement_timeout = '30s'")
    op.execute(
        "ALTER TABLE organizations ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES users(id) ON DELETE SET NULL"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS organizations_created_by_idx ON organizations(created_by) WHERE created_by IS NOT NULL"
    )


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("SET LOCAL statement_timeout = '30s'")
    op.execute("DROP INDEX IF EXISTS organizations_created_by_idx")
    op.execute("ALTER TABLE organizations DROP COLUMN IF EXISTS created_by")
