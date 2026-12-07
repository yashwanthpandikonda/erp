"""initial_schema_32_tables

Revision ID: 88bf666d969f
Revises: 
Create Date: 2026-10-27 11:59:03.551432

Agreed 32-table relational enterprise schema for Callers ERP (PostgreSQL 16 target).
Incorporates all approved enterprise rules, findings F-01 to F-19, and owner decisions O1 to O8.
Includes temporal team leadership history with partial unique index enforcing
one active team per Team Leader across the organization.
"""
from typing import Sequence, Union
from pathlib import Path
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '88bf666d969f'
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def get_schema_sql() -> str:
    """Loads the approved 32-table DDL script from SCHEMA_FINAL_PROPOSAL.sql."""
    # Find repository root
    possible_paths = [
        Path(__file__).resolve().parents[3] / "SCHEMA_FINAL_PROPOSAL.sql",
        Path("SCHEMA_FINAL_PROPOSAL.sql").resolve(),
    ]
    for p in possible_paths:
        if p.exists():
            return p.read_text(encoding="utf-8")
    raise FileNotFoundError("SCHEMA_FINAL_PROPOSAL.sql not found in repository root.")


def upgrade() -> None:
    """Applies the approved 32-table PostgreSQL 16 schema."""
    ddl = get_schema_sql()
    # Execute the raw DDL statements in Alembic
    op.execute(sa.text(ddl))


def downgrade() -> None:
    """Reversibly removes all 32 tables, triggers, functions, and sequences."""
    downgrade_sql = """
    -- 1. Drop Triggers
    DROP TRIGGER IF EXISTS admin_team_access_guard ON admin_team_access CASCADE;
    DROP TRIGGER IF EXISTS requests_guard ON requests CASCADE;
    DROP TRIGGER IF EXISTS incentive_adjustment_guard ON incentive_adjustments CASCADE;
    DROP TRIGGER IF EXISTS ledger_guard ON incentive_ledger CASCADE;
    DROP TRIGGER IF EXISTS cap_not_exceeded_by_rates ON incentive_caps CASCADE;
    DROP TRIGGER IF EXISTS rate_within_cap ON branch_incentive_rates CASCADE;
    DROP TRIGGER IF EXISTS stage_update_steps ON stage_update_details CASCADE;
    DROP TRIGGER IF EXISTS request_decision_apply ON request_decisions CASCADE;
    DROP TRIGGER IF EXISTS request_decision_guard ON request_decisions CASCADE;
    DROP TRIGGER IF EXISTS students_no_delete ON students CASCADE;
    DROP TRIGGER IF EXISTS requests_no_delete ON requests CASCADE;
    DROP TRIGGER IF EXISTS applications_no_delete ON applications CASCADE;
    DROP TRIGGER IF EXISTS incentive_adjustments_immutable ON incentive_adjustments CASCADE;
    DROP TRIGGER IF EXISTS stage_events_immutable ON stage_events CASCADE;
    DROP TRIGGER IF EXISTS request_decisions_immutable ON request_decisions CASCADE;
    DROP TRIGGER IF EXISTS audit_logs_immutable ON audit_logs CASCADE;
    DROP TRIGGER IF EXISTS incentive_adjustments_no_truncate ON incentive_adjustments CASCADE;
    DROP TRIGGER IF EXISTS incentive_ledger_no_truncate ON incentive_ledger CASCADE;
    DROP TRIGGER IF EXISTS stage_events_no_truncate ON stage_events CASCADE;
    DROP TRIGGER IF EXISTS request_decisions_no_truncate ON request_decisions CASCADE;
    DROP TRIGGER IF EXISTS students_no_truncate ON students CASCADE;
    DROP TRIGGER IF EXISTS requests_no_truncate ON requests CASCADE;
    DROP TRIGGER IF EXISTS applications_no_truncate ON applications CASCADE;
    DROP TRIGGER IF EXISTS audit_logs_no_truncate ON audit_logs CASCADE;

    -- 2. Drop Functions
    DROP FUNCTION IF EXISTS trg_admin_team_access_guard() CASCADE;
    DROP FUNCTION IF EXISTS trg_requests_guard() CASCADE;
    DROP FUNCTION IF EXISTS trg_incentive_adjustment_guard() CASCADE;
    DROP FUNCTION IF EXISTS trg_ledger_guard() CASCADE;
    DROP FUNCTION IF EXISTS trg_cap_not_exceeded_by_rates() CASCADE;
    DROP FUNCTION IF EXISTS trg_rate_within_cap() CASCADE;
    DROP FUNCTION IF EXISTS trg_stage_update_steps() CASCADE;
    DROP FUNCTION IF EXISTS trg_request_decision_apply() CASCADE;
    DROP FUNCTION IF EXISTS trg_request_decision_guard() CASCADE;
    DROP FUNCTION IF EXISTS trg_forbid_delete() CASCADE;
    DROP FUNCTION IF EXISTS trg_forbid_change() CASCADE;
    DROP FUNCTION IF EXISTS trg_forbid_truncate() CASCADE;
    DROP FUNCTION IF EXISTS next_code(TEXT, REGCLASS) CASCADE;

    -- 3. Drop 32 Tables in Reverse Dependency Order
    DROP TABLE IF EXISTS audit_logs CASCADE;
    DROP TABLE IF EXISTS notifications CASCADE;
    DROP TABLE IF EXISTS team_targets CASCADE;
    DROP TABLE IF EXISTS branch_targets CASCADE;
    DROP TABLE IF EXISTS incentive_adjustments CASCADE;
    DROP TABLE IF EXISTS incentive_ledger CASCADE;
    DROP TABLE IF EXISTS branch_incentive_rates CASCADE;
    DROP TABLE IF EXISTS incentive_caps CASCADE;
    DROP TABLE IF EXISTS stage_events CASCADE;
    DROP TABLE IF EXISTS request_decisions CASCADE;
    DROP TABLE IF EXISTS lifecycle_change_details CASCADE;
    DROP TABLE IF EXISTS cancellation_details CASCADE;
    DROP TABLE IF EXISTS change_request_details CASCADE;
    DROP TABLE IF EXISTS stage_update_details CASCADE;
    DROP TABLE IF EXISTS requests CASCADE;
    DROP TABLE IF EXISTS applications CASCADE;
    DROP TABLE IF EXISTS student_match_reviews CASCADE;
    DROP TABLE IF EXISTS students CASCADE;
    DROP TABLE IF EXISTS workflow_stages CASCADE;
    DROP TABLE IF EXISTS workflow_versions CASCADE;
    DROP TABLE IF EXISTS team_colleges CASCADE;
    DROP TABLE IF EXISTS branch_colleges CASCADE;
    DROP TABLE IF EXISTS colleges CASCADE;
    DROP TABLE IF EXISTS admin_team_access CASCADE;
    DROP TABLE IF EXISTS team_memberships CASCADE;
    DROP TABLE IF EXISTS team_leadership CASCADE;
    DROP TABLE IF EXISTS teams CASCADE;
    DROP TABLE IF EXISTS login_attempts CASCADE;
    DROP TABLE IF EXISTS auth_sessions CASCADE;
    DROP TABLE IF EXISTS users CASCADE;
    DROP TABLE IF EXISTS branches CASCADE;
    DROP TABLE IF EXISTS roles CASCADE;

    -- 4. Drop Sequences
    DROP SEQUENCE IF EXISTS adjustment_no_seq CASCADE;
    DROP SEQUENCE IF EXISTS request_no_seq CASCADE;
    DROP SEQUENCE IF EXISTS app_no_seq CASCADE;
    DROP SEQUENCE IF EXISTS student_no_seq CASCADE;
    """
    op.execute(sa.text(downgrade_sql))
