"""Align nullable geography and optional target values with the reference schema.

Revision ID: f2a6c9d1e8b4
Revises: ed9b47c12a56
"""

from alembic import op
import sqlalchemy as sa


revision = "f2a6c9d1e8b4"
down_revision = "ed9b47c12a56"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # These values are optional in docs/reference_schema.sql. Dropping NOT NULL
    # preserves existing values and restores the supported nullable API contract.
    for table, column, data_type in (
        ("colleges", "location", sa.Text()),
        ("colleges", "state", sa.Text()),
        ("branch_targets", "target_applications", sa.Integer()),
        ("branch_targets", "target_campus_visits", sa.Integer()),
        ("branch_targets", "target_initial_admissions", sa.Integer()),
        ("branch_targets", "target_final_enrollments", sa.Integer()),
        ("team_targets", "target_applications", sa.Integer()),
        ("team_targets", "target_final_enrollments", sa.Integer()),
    ):
        op.alter_column(
            table,
            column,
            existing_type=data_type,
            existing_nullable=False,
            nullable=True,
        )


def downgrade() -> None:
    raise RuntimeError(
        "This forward-only correction preserves nullable records. "
        "Do not reintroduce NOT NULL without a reviewed data migration."
    )
