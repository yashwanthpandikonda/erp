"""make_user_email_nullable

Revision ID: 99cf777e070a
Revises: 88bf666d969f
Create Date: 2026-10-30 11:35:00.000000

Makes users.email nullable in PostgreSQL schema, while maintaining unique index when present.
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = '99cf777e070a'
down_revision: Union[str, None] = '88bf666d969f'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Ensure email column is nullable on users table
    op.execute(sa.text("""
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM information_schema.columns 
                WHERE table_name = 'users' AND column_name = 'email' AND is_nullable = 'NO'
            ) THEN
                ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
            END IF;
        END $$;
    """))


def downgrade() -> None:
    op.execute(sa.text("""
        ALTER TABLE users ALTER COLUMN email SET NOT NULL;
    """))
