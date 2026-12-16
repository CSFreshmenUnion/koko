"""Store profile tags and profile visibility."""

from alembic import op

revision = "0007_profile_tags"
down_revision = "0006_post_title_likes"
branch_labels = None
depends_on = None

TABLES = ("tags", "user_tags",)


def upgrade() -> None:
    op.execute("""
        ALTER TABLE users ADD COLUMN visibility text NOT NULL DEFAULT 'org'
            CHECK (visibility IN ('org', 'private'))
    """)
    op.execute("""
        CREATE TABLE tags (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            name varchar(20) NOT NULL CHECK (length(btrim(name)) > 0)
        )
    """)
    op.execute("""
        CREATE UNIQUE INDEX tags_name_key ON tags (lower(name))
    """)
    op.execute("""
        CREATE TABLE user_tags (
            organization_id uuid NOT NULL,
            user_id uuid NOT NULL,
            tag_id uuid NOT NULL REFERENCES tags,
            kind text NOT NULL CHECK (kind IN ('hobby', 'interest', 'skill', 'learning')),
            visibility text NOT NULL DEFAULT 'org' CHECK (visibility IN ('org', 'private')),
            PRIMARY KEY (organization_id, user_id, tag_id, kind),
            FOREIGN KEY (organization_id, user_id) REFERENCES memberships ON DELETE CASCADE
        )
    """)
    op.execute("""
        CREATE INDEX user_tags_tag ON user_tags (organization_id, tag_id)
    """)
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("user_tags")
    op.drop_table("tags")
    op.execute("ALTER TABLE users DROP COLUMN visibility")
