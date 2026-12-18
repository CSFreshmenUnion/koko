"""Preserve global profiles and snapshot a separate profile per membership."""
from alembic import op
revision = "0012_multiple_organizations"
down_revision = "0011_validate_feed_limits"
branch_labels = depends_on = None

def upgrade():
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("SET LOCAL statement_timeout = '30s'")
    op.execute("""
      CREATE TABLE IF NOT EXISTS organization_profiles (
        organization_id uuid NOT NULL, user_id uuid NOT NULL,
        display_name varchar(30) NOT NULL CHECK (length(btrim(display_name)) > 0),
        avatar_url text, bio varchar(500) NOT NULL DEFAULT '',
        visibility text NOT NULL DEFAULT 'org' CHECK (visibility IN ('org','private')),
        profile_completed boolean NOT NULL DEFAULT false,
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (organization_id,user_id),
        FOREIGN KEY (organization_id,user_id) REFERENCES memberships ON DELETE CASCADE
      )
    """)
    op.execute("ALTER TABLE organization_profiles ENABLE ROW LEVEL SECURITY")
    op.execute("""
      INSERT INTO organization_profiles
        (organization_id,user_id,display_name,avatar_url,bio,visibility,profile_completed)
      SELECT m.organization_id,u.id,u.display_name,u.avatar_url,u.bio,u.visibility,u.profile_completed
      FROM memberships m JOIN users u ON u.id=m.user_id ON CONFLICT DO NOTHING
    """)
    op.execute("ALTER TABLE memberships DROP CONSTRAINT IF EXISTS memberships_user_id_key")
    op.execute("ALTER TABLE memberships ADD COLUMN IF NOT EXISTS joined_at timestamptz NOT NULL DEFAULT now()")
    op.execute("CREATE INDEX IF NOT EXISTS memberships_user_status ON memberships(user_id,status,organization_id)")
    # Ensures profiles exist even for trusted CLI membership imports; never copies updates.
    op.execute("""
      CREATE OR REPLACE FUNCTION initialize_organization_profile() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO organization_profiles (organization_id,user_id,display_name,avatar_url,bio)
          SELECT NEW.organization_id,id,display_name,avatar_url,bio FROM users WHERE id=NEW.user_id
          ON CONFLICT DO NOTHING;
        RETURN NEW;
      END $$
    """)
    op.execute("""
      CREATE OR REPLACE TRIGGER membership_profile AFTER INSERT ON memberships
      FOR EACH ROW EXECUTE FUNCTION initialize_organization_profile()
    """)

def downgrade():
    # Never discard memberships or profile data to force the old cardinality.
    op.execute("""
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM memberships GROUP BY user_id HAVING count(*)>1) THEN
          RAISE EXCEPTION 'Cannot downgrade while multiple memberships exist';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='memberships_user_id_key'
                       AND conrelid='memberships'::regclass) THEN
          ALTER TABLE memberships ADD CONSTRAINT memberships_user_id_key UNIQUE(user_id);
        END IF;
      END $$
    """)
    # Additive profile table/columns remain for safe re-upgrade; no data is deleted.
