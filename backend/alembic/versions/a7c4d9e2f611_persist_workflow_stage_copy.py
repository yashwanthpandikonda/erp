"""Persist workflow stage descriptions and completion requirements.

Revision ID: a7c4d9e2f611
Revises: f2a6c9d1e8b4
"""

from alembic import op
import sqlalchemy as sa


revision = "a7c4d9e2f611"
down_revision = "f2a6c9d1e8b4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("workflow_stages", sa.Column("description", sa.Text(), nullable=True))
    op.add_column("workflow_stages", sa.Column("completion_requirements", sa.Text(), nullable=True))


def downgrade() -> None:
    raise RuntimeError("This forward-only release correction preserves published workflow history.")
