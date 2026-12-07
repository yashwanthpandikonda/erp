"""Add runtime schema missing from the deployed migration chain.

Revision ID: b4d9e7f2310c
Revises: a1b2c3d4e5f6
"""

from alembic import op


revision = "b4d9e7f2310c"
down_revision = "a1b2c3d4e5f6"
branch_labels = None
depends_on = None


def upgrade():
    # Earlier runtime startup could have created some of these objects.
    op.execute("""
        ALTER TABLE auth_sessions
            ADD COLUMN IF NOT EXISTS absolute_expires_at TIMESTAMPTZ;
        ALTER TABLE incentive_ledger
            ADD COLUMN IF NOT EXISTS branch_rate_amount NUMERIC(12,2),
            ADD COLUMN IF NOT EXISTS cap_amount NUMERIC(12,2),
            ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ,
            ADD COLUMN IF NOT EXISTS resolved_by_id BIGINT REFERENCES users (id);
        ALTER TABLE login_otp_challenges
            ADD COLUMN IF NOT EXISTS client_ip INET;

        CREATE INDEX IF NOT EXISTS ix_login_otp_challenges_user_created
            ON login_otp_challenges (user_id, created_at);
        CREATE INDEX IF NOT EXISTS ix_login_otp_challenges_ip_created
            ON login_otp_challenges (client_ip, created_at);

        CREATE TABLE IF NOT EXISTS challenges (
            id BIGSERIAL PRIMARY KEY,
            scope_type VARCHAR NOT NULL,
            branch_id BIGINT REFERENCES branches (id),
            title VARCHAR(255) NOT NULL,
            description TEXT,
            required_admissions INTEGER NOT NULL,
            reward_amount NUMERIC(12,2) NOT NULL,
            start_time TIMESTAMPTZ NOT NULL,
            duration_hours INTEGER NOT NULL,
            end_time TIMESTAMPTZ NOT NULL,
            eligibility_criteria VARCHAR NOT NULL,
            status VARCHAR NOT NULL,
            created_by BIGINT NOT NULL REFERENCES users (id),
            created_at TIMESTAMPTZ NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL
        );

        CREATE TABLE IF NOT EXISTS challenge_participants (
            id BIGSERIAL PRIMARY KEY,
            challenge_id BIGINT NOT NULL REFERENCES challenges (id) ON DELETE CASCADE,
            user_id BIGINT NOT NULL REFERENCES users (id),
            response_status VARCHAR NOT NULL,
            responded_at TIMESTAMPTZ NOT NULL,
            completed_admissions INTEGER NOT NULL,
            is_completed BOOLEAN NOT NULL,
            completed_at TIMESTAMPTZ,
            reward_status VARCHAR NOT NULL,
            reward_approved_by BIGINT REFERENCES users (id),
            reward_approved_at TIMESTAMPTZ,
            reward_notes TEXT,
            created_at TIMESTAMPTZ NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL
        );

        CREATE TABLE IF NOT EXISTS challenge_admission_logs (
            id BIGSERIAL PRIMARY KEY,
            challenge_id BIGINT NOT NULL REFERENCES challenges (id) ON DELETE CASCADE,
            participant_id BIGINT NOT NULL REFERENCES challenge_participants (id) ON DELETE CASCADE,
            application_id BIGINT NOT NULL REFERENCES applications (id),
            counted_at TIMESTAMPTZ NOT NULL
        );
    """)


def downgrade():
    raise RuntimeError("This forward-only revision preserves deployed data.")

