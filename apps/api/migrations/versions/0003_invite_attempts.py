"""Store the current invite attempt window for each user."""

from alembic import op

revision = "0003_invite_attempts"
down_revision = "0002_user_memberships"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE invite_attempts (
            user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
            window_start timestamptz NOT NULL,
            attempts integer NOT NULL CHECK (attempts > 0)
        )
    """)


def downgrade() -> None:
    op.drop_table("invite_attempts")
