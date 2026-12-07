"""Align final payment database guard with approved TL-owned workflow.

Revision ID: c5e8a2f104bc
Revises: b4d9e7f2310c
"""

from alembic import op


revision = "c5e8a2f104bc"
down_revision = "b4d9e7f2310c"
branch_labels = None
depends_on = None


_CREATE_FUNCTION = r"""
CREATE OR REPLACE FUNCTION public.trg_stage_update_steps()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  final_payment BOOLEAN;
  stage_can_skip BOOLEAN;
  steps SMALLINT;
  referrer_role TEXT;
BEGIN
  SELECT is_final_payment, can_skip
    INTO final_payment, stage_can_skip
    FROM workflow_stages
   WHERE id = NEW.target_stage_id;

  SELECT r.required_steps, u.role_code
    INTO steps, referrer_role
    FROM requests r
    JOIN applications a ON a.id = r.application_id
    JOIN users u ON u.id = a.assigned_referrer_id
   WHERE r.id = NEW.request_id;

  IF final_payment AND NEW.marks_not_applicable THEN
    RAISE EXCEPTION 'The final-payment stage cannot be marked Not Applicable'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.marks_not_applicable AND NOT stage_can_skip THEN
    RAISE EXCEPTION 'Stage % is mandatory and cannot be marked Not Applicable', NEW.target_stage_id
      USING ERRCODE = 'check_violation';
  END IF;

  IF final_payment THEN
    IF referrer_role = 'TEAM_LEADER' THEN
      IF steps <> 1 THEN
        RAISE EXCEPTION 'Wrong number of approval steps for TL final payment (needs 1, got %)', steps
          USING ERRCODE = 'check_violation';
      END IF;
    ELSIF steps <> 2 THEN
      RAISE EXCEPTION 'Wrong number of approval steps for this stage (final payment needs 2, others 1)'
        USING ERRCODE = 'check_violation';
    END IF;
  ELSIF steps <> 1 THEN
    RAISE EXCEPTION 'Non-final stage updates require 1 approval step'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;
"""


def upgrade() -> None:
    op.execute(_CREATE_FUNCTION)


def downgrade() -> None:
    raise RuntimeError(
        "Forward-only safety migration: downgrade would restore a trigger that rejects the approved TL final-payment workflow."
    )
