"""Version routine approval policies and pin new requests to immutable versions."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "ed9b47c12a56"
down_revision = "d8a1f7c2b915"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "approval_policy_versions",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("request_type", sa.Text(), nullable=False),
        sa.Column("version_no", sa.Integer(), nullable=False),
        sa.Column("reviewer_roles", postgresql.ARRAY(sa.Text()), nullable=False),
        sa.Column("published_by_id", sa.BigInteger(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("request_type", "version_no", name="uq_approval_policy_type_version"),
        sa.CheckConstraint(
            "request_type IN ('NEW_APPLICATION','CHANGE_REQUEST','LIFECYCLE_CHANGE','CANCELLATION')",
            name="ck_approval_policy_supported_type",
        ),
        sa.CheckConstraint(
            "version_no > 0 AND cardinality(reviewer_roles) > 0 AND "
            "reviewer_roles <@ ARRAY['TEAM_LEADER','MANAGER','ASSISTANT_MANAGER','BRANCH_ADMIN']::text[] "
            "AND (request_type = 'CANCELLATION' OR NOT ('BRANCH_ADMIN' = ANY(reviewer_roles)))",
            name="ck_approval_policy_supported_roles",
        ),
    )
    op.add_column("requests", sa.Column("approval_policy_version_id", sa.BigInteger(), nullable=True))
    op.create_foreign_key("fk_request_approval_policy_version", "requests", "approval_policy_versions",
                          ["approval_policy_version_id"], ["id"], ondelete="RESTRICT")
    op.execute("""
        CREATE FUNCTION snapshot_routine_approval_policy() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF TG_OP = 'UPDATE' THEN
            IF NEW.approval_policy_version_id IS DISTINCT FROM OLD.approval_policy_version_id THEN
              RAISE EXCEPTION 'Approval routing snapshot is immutable' USING ERRCODE = 'check_violation';
            END IF;
            RETURN NEW;
          END IF;
          NEW.approval_policy_version_id := NULL;
          IF NEW.required_steps = 1 AND NEW.request_type IN
                ('NEW_APPLICATION','CHANGE_REQUEST','LIFECYCLE_CHANGE','CANCELLATION')
             AND EXISTS (
                SELECT 1 FROM applications a JOIN users u ON u.id = a.assigned_referrer_id
                WHERE a.id = NEW.application_id AND u.role_code IN ('CALLER','TEAM_LEADER')
             ) THEN
            PERFORM pg_advisory_xact_lock(hashtext('approval-policy:' || NEW.request_type));
            SELECT id INTO NEW.approval_policy_version_id FROM approval_policy_versions
              WHERE request_type = NEW.request_type ORDER BY version_no DESC LIMIT 1;
          END IF;
          RETURN NEW;
        END $$;
        CREATE TRIGGER snapshot_routine_approval_policy
            BEFORE INSERT OR UPDATE OF approval_policy_version_id ON requests
            FOR EACH ROW EXECUTE FUNCTION snapshot_routine_approval_policy();
        CREATE FUNCTION prevent_approval_policy_rewrite() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          RAISE EXCEPTION 'Published approval policies are immutable' USING ERRCODE = 'check_violation';
        END $$;
        CREATE TRIGGER prevent_approval_policy_rewrite
            BEFORE UPDATE OR DELETE ON approval_policy_versions
            FOR EACH ROW EXECUTE FUNCTION prevent_approval_policy_rewrite();
    """)


def downgrade():
    raise RuntimeError("Approval policy history must be preserved; use a forward migration.")
