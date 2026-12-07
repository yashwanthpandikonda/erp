"""v1_1_feature_enhancements

Revision ID: a1b2c3d4e5f6
Revises: 99cf777e070a
Create Date: 2026-11-02 17:00:00.000000

Adds V1.1 schema enhancements:
- branches: address, pin_code, phone, email, target_enrollments
- roles: ASSISTANT_MANAGER, CAMPUS_COORDINATOR
- colleges: approval_status, institution_type, popular_programs, estimated_annual_intake,
  submitted_by_id, submitted_branch_id, reviewed_by_id, reviewed_at, rejection_reason
- admission_targets: flexible team and individual targets (daily, weekly, monthly)
- target_history: audit log for target changes
- campus_daily_updates: daily morning/evening visitor counts by campus coordinator
- scheduled_reports_log: automated weekly/monthly email report logging and deduplication
- login_otp_challenges: secure hashed SMS OTP challenges for mandatory 2FA
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = 'a1b2c3d4e5f6'
down_revision: Union[str, None] = '99cf777e070a'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Enhance branches table with operational contact and target columns
    op.execute(sa.text("""
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'branches' AND column_name = 'address') THEN
                ALTER TABLE branches ADD COLUMN address TEXT;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'branches' AND column_name = 'pin_code') THEN
                ALTER TABLE branches ADD COLUMN pin_code TEXT;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'branches' AND column_name = 'phone') THEN
                ALTER TABLE branches ADD COLUMN phone TEXT;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'branches' AND column_name = 'email') THEN
                ALTER TABLE branches ADD COLUMN email TEXT;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'branches' AND column_name = 'target_enrollments') THEN
                ALTER TABLE branches ADD COLUMN target_enrollments INTEGER NOT NULL DEFAULT 100;
            END IF;
        END $$;
    """))

    # 2. Add new roles: ASSISTANT_MANAGER and CAMPUS_COORDINATOR
    op.execute(sa.text("""
        ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_code_check;
        ALTER TABLE roles ADD CONSTRAINT roles_code_check 
            CHECK (code IN ('SUPER_ADMIN', 'BRANCH_ADMIN', 'MANAGER', 'ASSISTANT_MANAGER', 'TEAM_LEADER', 'CALLER', 'CAMPUS_COORDINATOR'));

        INSERT INTO roles (code, name, rank)
        VALUES ('ASSISTANT_MANAGER', 'Assistant Manager', 6)
        ON CONFLICT (code) DO NOTHING;

        INSERT INTO roles (code, name, rank)
        VALUES ('CAMPUS_COORDINATOR', 'Campus Coordinator', 7)
        ON CONFLICT (code) DO NOTHING;
    """))

    # 3. Enhance colleges table with Super Admin approval workflow fields
    op.execute(sa.text("""
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'colleges' AND column_name = 'approval_status') THEN
                ALTER TABLE colleges ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'APPROVED';
            END IF;
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'colleges' AND column_name = 'institution_type') THEN
                ALTER TABLE colleges ADD COLUMN institution_type TEXT;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'colleges' AND column_name = 'popular_programs') THEN
                ALTER TABLE colleges ADD COLUMN popular_programs TEXT;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'colleges' AND column_name = 'estimated_annual_intake') THEN
                ALTER TABLE colleges ADD COLUMN estimated_annual_intake INTEGER;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'colleges' AND column_name = 'submitted_by_id') THEN
                ALTER TABLE colleges ADD COLUMN submitted_by_id BIGINT REFERENCES users(id);
            END IF;
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'colleges' AND column_name = 'submitted_branch_id') THEN
                ALTER TABLE colleges ADD COLUMN submitted_branch_id BIGINT REFERENCES branches(id);
            END IF;
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'colleges' AND column_name = 'reviewed_by_id') THEN
                ALTER TABLE colleges ADD COLUMN reviewed_by_id BIGINT REFERENCES users(id);
            END IF;
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'colleges' AND column_name = 'reviewed_at') THEN
                ALTER TABLE colleges ADD COLUMN reviewed_at TIMESTAMPTZ;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'colleges' AND column_name = 'rejection_reason') THEN
                ALTER TABLE colleges ADD COLUMN rejection_reason TEXT;
            END IF;
        END $$;
    """))

    # 4. Admission targets table (Daily, Weekly, Monthly for Teams and Callers)
    op.execute(sa.text("""
        CREATE TABLE IF NOT EXISTS admission_targets (
            id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            target_type TEXT NOT NULL CHECK (target_type IN ('TEAM', 'INDIVIDUAL')),
            team_id BIGINT REFERENCES teams(id),
            user_id BIGINT REFERENCES users(id),
            branch_id BIGINT NOT NULL REFERENCES branches(id),
            period_type TEXT NOT NULL CHECK (period_type IN ('DAILY', 'WEEKLY', 'MONTHLY')),
            target_admissions INTEGER NOT NULL CHECK (target_admissions >= 0),
            set_by BIGINT NOT NULL REFERENCES users(id),
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT uq_target_team_period UNIQUE (target_type, team_id, period_type),
            CONSTRAINT uq_target_user_period UNIQUE (target_type, user_id, period_type)
        );

        CREATE TABLE IF NOT EXISTS target_history (
            id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            target_id BIGINT NOT NULL,
            target_type TEXT NOT NULL,
            entity_id BIGINT NOT NULL,
            period_type TEXT NOT NULL,
            old_target INTEGER,
            new_target INTEGER NOT NULL,
            changed_by BIGINT NOT NULL REFERENCES users(id),
            change_reason TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
    """))

    # 5. Campus daily updates table for Campus Coordinator role
    op.execute(sa.text("""
        CREATE TABLE IF NOT EXISTS campus_daily_updates (
            id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            date DATE NOT NULL,
            coordinator_user_id BIGINT NOT NULL REFERENCES users(id),
            branch_id BIGINT NOT NULL REFERENCES branches(id),
            expected_visitors INTEGER NOT NULL DEFAULT 0 CHECK (expected_visitors >= 0),
            morning_submitted_at TIMESTAMPTZ,
            actual_visitors INTEGER CHECK (actual_visitors IS NULL OR actual_visitors >= 0),
            converted_admissions INTEGER CHECK (converted_admissions IS NULL OR converted_admissions >= 0),
            evening_submitted_at TIMESTAMPTZ,
            submission_status TEXT NOT NULL DEFAULT 'PENDING_MORNING' 
                CHECK (submission_status IN ('PENDING_MORNING', 'MORNING_SUBMITTED', 'COMPLETED')),
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT uq_campus_branch_date UNIQUE (branch_id, date),
            CONSTRAINT chk_converted_lte_actual CHECK (
                actual_visitors IS NULL OR converted_admissions IS NULL OR converted_admissions <= actual_visitors
            )
        );
    """))

    # 6. Scheduled reports log table
    op.execute(sa.text("""
        CREATE TABLE IF NOT EXISTS scheduled_reports_log (
            id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            report_type TEXT NOT NULL CHECK (report_type IN ('WEEKLY', 'MONTHLY')),
            period_start DATE NOT NULL,
            period_end DATE NOT NULL,
            recipient_user_id BIGINT NOT NULL REFERENCES users(id),
            recipient_email TEXT NOT NULL,
            branch_id BIGINT REFERENCES branches(id),
            status TEXT NOT NULL CHECK (status IN ('SENT', 'FAILED', 'RETRYING')),
            error_message TEXT,
            metrics_snapshot JSONB,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT uq_report_delivery UNIQUE (report_type, period_start, period_end, recipient_user_id)
        );
    """))

    # 7. Login OTP challenges table for mandatory SMS 2FA
    op.execute(sa.text("""
        CREATE TABLE IF NOT EXISTS login_otp_challenges (
            id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            challenge_id TEXT NOT NULL UNIQUE,
            user_id BIGINT NOT NULL REFERENCES users(id),
            phone TEXT NOT NULL,
            otp_hash TEXT NOT NULL,
            salt TEXT NOT NULL DEFAULT '',
            expires_at TIMESTAMPTZ NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0,
            is_used BOOLEAN NOT NULL DEFAULT FALSE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_otp_challenge_lookup ON login_otp_challenges(challenge_id);
    """))


def downgrade() -> None:
    op.execute(sa.text("""
        DROP TABLE IF EXISTS login_otp_challenges;
        DROP TABLE IF EXISTS scheduled_reports_log;
        DROP TABLE IF EXISTS campus_daily_updates;
        DROP TABLE IF EXISTS target_history;
        DROP TABLE IF EXISTS admission_targets;
    """))
