"""Enforce the documented Rule 17 incentive amount cap.

Revision ID: d8a1f7c2b915
Revises: c5e8a2f104bc

The migration fails before DDL if existing ledger rows violate the immutable
snapshot equation. It never rewrites or deletes financial records.
"""

from alembic import op
import sqlalchemy as sa


revision = "d8a1f7c2b915"
down_revision = "c5e8a2f104bc"
branch_labels = None
depends_on = None


CONSTRAINT_NAME = "ck_incentive_ledger_rule17_amount_matches_rate_cap"
RULE17_EXPRESSION = (
    "amount IS NULL OR branch_rate_amount IS NULL OR cap_amount IS NULL "
    "OR amount = LEAST(branch_rate_amount, cap_amount)"
)


def upgrade() -> None:
    bind = op.get_bind()
    violations = bind.execute(
        sa.text(
            "SELECT count(*) FROM incentive_ledger "
            "WHERE amount IS NOT NULL AND branch_rate_amount IS NOT NULL "
            "AND cap_amount IS NOT NULL "
            "AND amount IS DISTINCT FROM LEAST(branch_rate_amount, cap_amount)"
        )
    ).scalar_one()
    if violations:
        raise RuntimeError(
            "Rule 17 migration stopped: existing incentive ledger rows violate "
            "the rate/cap snapshot equation; no financial data was modified."
        )

    op.execute(
        sa.text(
            f"ALTER TABLE incentive_ledger ADD CONSTRAINT {CONSTRAINT_NAME} "
            f"CHECK ({RULE17_EXPRESSION}) NOT VALID"
        )
    )
    op.execute(
        sa.text(
            f"ALTER TABLE incentive_ledger VALIDATE CONSTRAINT {CONSTRAINT_NAME}"
        )
    )


def downgrade() -> None:
    raise RuntimeError(
        "Forward-only financial integrity migration: downgrade would remove Rule 17 enforcement."
    )
