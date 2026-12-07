-- =====================================================================
-- Callers ERP — Final Schema Proposal (Target: PostgreSQL 16)
-- Target: PostgreSQL 16 with btree_gist extension.
-- Status: Formal Schema Proposal (Phase 2 Final - Pending Owner Approval)
-- Incorporates all approved business rules, findings F-01 to F-19,
-- and resolutions for open items O1 through O8.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ---------------------------------------------------------------------
-- 1. Identity and Organisation (9 Tables)
-- ---------------------------------------------------------------------

CREATE TABLE roles (
    code        TEXT PRIMARY KEY CHECK (code IN ('SUPER_ADMIN','BRANCH_ADMIN','MANAGER','TEAM_LEADER','CALLER')),
    name        TEXT NOT NULL,
    rank        SMALLINT NOT NULL UNIQUE  -- 5=SUPER_ADMIN, 4=BRANCH_ADMIN, 3=MANAGER, 2=TEAM_LEADER, 1=CALLER
);

CREATE TABLE branches (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code        TEXT NOT NULL UNIQUE,     -- 'HYD','BZA','KKD','TPT'
    name        TEXT NOT NULL,
    city        TEXT NOT NULL,
    state       TEXT NOT NULL,
    active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE users (
    id                    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    employee_code         TEXT NOT NULL UNIQUE,
    full_name             TEXT NOT NULL,
    phone                 TEXT NOT NULL UNIQUE CHECK (phone ~ '^[6-9][0-9]{9}$'),  -- 10-digit Indian mobile, no +91
    email                 TEXT,                                                     -- optional, unique when present
    password_hash         TEXT NOT NULL,
    role_code             TEXT NOT NULL REFERENCES roles(code),
    home_branch_id        BIGINT REFERENCES branches(id),
    designation           TEXT,
    active                BOOLEAN NOT NULL DEFAULT TRUE,
    must_change_password  BOOLEAN NOT NULL DEFAULT TRUE,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (role_code = 'SUPER_ADMIN' OR home_branch_id IS NOT NULL)
);
CREATE UNIQUE INDEX uq_users_email ON users (lower(email)) WHERE email IS NOT NULL;

CREATE TABLE auth_sessions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    refresh_token_hash  TEXT NOT NULL UNIQUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_used_at        TIMESTAMPTZ,
    expires_at          TIMESTAMPTZ NOT NULL,
    revoked_at          TIMESTAMPTZ,
    ip_address          INET,
    user_agent          TEXT
);
CREATE INDEX ix_sessions_user ON auth_sessions (user_id) WHERE revoked_at IS NULL;

CREATE TABLE login_attempts (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    phone         TEXT NOT NULL,
    ip_address    INET,
    succeeded     BOOLEAN NOT NULL,
    attempted_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_login_attempts_phone_time ON login_attempts (phone, attempted_at DESC);

CREATE TABLE teams (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    branch_id   BIGINT NOT NULL REFERENCES branches(id),
    name        TEXT NOT NULL,
    active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_by  BIGINT NOT NULL REFERENCES users(id),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (branch_id, name),
    UNIQUE (id, branch_id)
);

CREATE TABLE team_leadership (
    id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    team_id          BIGINT NOT NULL REFERENCES teams(id),
    user_id          BIGINT NOT NULL REFERENCES users(id),
    leadership_role  TEXT NOT NULL CHECK (leadership_role IN ('TEAM_LEADER','MANAGER')),
    started_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at         TIMESTAMPTZ,
    assigned_by      BIGINT NOT NULL REFERENCES users(id),
    CHECK (ended_at IS NULL OR ended_at > started_at)
);
CREATE UNIQUE INDEX uq_team_active_leader ON team_leadership (team_id, leadership_role) WHERE ended_at IS NULL;
CREATE UNIQUE INDEX uq_tl_one_team ON team_leadership (user_id) WHERE ended_at IS NULL AND leadership_role = 'TEAM_LEADER';

CREATE TABLE team_memberships (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    team_id      BIGINT NOT NULL REFERENCES teams(id),
    user_id      BIGINT NOT NULL REFERENCES users(id),
    started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at     TIMESTAMPTZ,
    assigned_by  BIGINT NOT NULL REFERENCES users(id),
    CHECK (ended_at IS NULL OR ended_at > started_at)
);
CREATE UNIQUE INDEX uq_member_one_active_team ON team_memberships (user_id) WHERE ended_at IS NULL;

CREATE TABLE admin_team_access (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    admin_user_id  BIGINT NOT NULL REFERENCES users(id),
    team_id        BIGINT NOT NULL REFERENCES teams(id),
    granted_by     BIGINT NOT NULL REFERENCES users(id),
    granted_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at     TIMESTAMPTZ
);
CREATE UNIQUE INDEX uq_admin_team_active ON admin_team_access (admin_user_id, team_id) WHERE revoked_at IS NULL;

-- ---------------------------------------------------------------------
-- 2. Colleges and Versioned Workflows (5 Tables)
-- ---------------------------------------------------------------------

CREATE TABLE colleges (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code        TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL,
    location    TEXT,
    state       TEXT,
    active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE branch_colleges (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    branch_id     BIGINT NOT NULL REFERENCES branches(id),
    college_id    BIGINT NOT NULL REFERENCES colleges(id),
    active        BOOLEAN NOT NULL DEFAULT TRUE,
    allocated_by  BIGINT NOT NULL REFERENCES users(id),
    allocated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (branch_id, college_id)
);

CREATE TABLE team_colleges (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    team_id      BIGINT NOT NULL REFERENCES teams(id),
    college_id   BIGINT NOT NULL REFERENCES colleges(id),
    active       BOOLEAN NOT NULL DEFAULT TRUE,
    assigned_by  BIGINT NOT NULL REFERENCES users(id),
    assigned_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (team_id, college_id)
);

CREATE TABLE workflow_versions (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    college_id    BIGINT NOT NULL REFERENCES colleges(id) ON DELETE RESTRICT,
    version_no    INT NOT NULL CHECK (version_no > 0),
    is_active     BOOLEAN NOT NULL DEFAULT FALSE,
    change_notes  TEXT,
    created_by    BIGINT NOT NULL REFERENCES users(id),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    activated_at  TIMESTAMPTZ,
    UNIQUE (college_id, version_no),
    UNIQUE (id, college_id)
);
CREATE UNIQUE INDEX uq_one_active_workflow ON workflow_versions (college_id) WHERE is_active;

CREATE TABLE workflow_stages (
    id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    workflow_version_id  BIGINT NOT NULL REFERENCES workflow_versions(id) ON DELETE RESTRICT,
    stage_order          INT NOT NULL CHECK (stage_order > 0),
    name                 TEXT NOT NULL,
    stage_type           TEXT NOT NULL CHECK (stage_type IN (
                           'APPLICATION','APPLICATION_FEE','DOCUMENTATION','ENTRANCE_EXAM',
                           'CAMPUS_VISIT','COUNSELLING','INITIAL_ADMISSION','FINAL_ENROLLMENT','OTHER')),
    is_required          BOOLEAN NOT NULL DEFAULT TRUE,
    can_skip             BOOLEAN NOT NULL DEFAULT FALSE,   -- may be marked Not Applicable only when TRUE
    is_final_payment     BOOLEAN NOT NULL DEFAULT FALSE,   -- qualifying milestone for incentives + two-step approval
    required_fields      JSONB NOT NULL DEFAULT '[]'::jsonb,
    UNIQUE (workflow_version_id, stage_order),
    UNIQUE (id, workflow_version_id),
    CHECK (NOT (is_final_payment AND can_skip))
);
CREATE UNIQUE INDEX uq_one_final_payment_stage ON workflow_stages (workflow_version_id) WHERE is_final_payment;

-- ---------------------------------------------------------------------
-- 3. Students and Applications (3 Tables)
-- ---------------------------------------------------------------------

CREATE SEQUENCE student_no_seq    START 1000;
CREATE SEQUENCE app_no_seq        START 1000;
CREATE SEQUENCE request_no_seq    START 1000;
CREATE SEQUENCE adjustment_no_seq START 1000;

CREATE OR REPLACE FUNCTION next_code(prefix TEXT, seq REGCLASS) RETURNS TEXT
LANGUAGE plpgsql VOLATILE AS $$
DECLARE n BIGINT := nextval(seq);
BEGIN
  RETURN prefix || '-' || to_char(timezone('Asia/Kolkata', now()), 'YYYY') || '-'
         || lpad(n::text, GREATEST(6, length(n::text)), '0');
END $$;

CREATE TABLE students (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_no    TEXT NOT NULL UNIQUE DEFAULT next_code('STU', 'student_no_seq'),
    full_name     TEXT NOT NULL,
    phone         TEXT NOT NULL CHECK (phone ~ '^[6-9][0-9]{9}$'),   -- family members may share phone
    email         TEXT,
    parent_name   TEXT,
    parent_phone  TEXT CHECK (parent_phone IS NULL OR parent_phone ~ '^[6-9][0-9]{9}$'),
    city          TEXT,
    state         TEXT,
    twelfth_score TEXT,
    created_by    BIGINT NOT NULL REFERENCES users(id),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_students_phone ON students (phone);
CREATE INDEX ix_students_parent_phone ON students (parent_phone) WHERE parent_phone IS NOT NULL;

-- Flagged duplicate reviews (eliminates reverse symmetric duplicates via student_id < matched_student_id)
CREATE TABLE student_match_reviews (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id         BIGINT NOT NULL REFERENCES students(id),
    matched_student_id BIGINT NOT NULL REFERENCES students(id),
    match_reason       TEXT NOT NULL,
    status             TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','SAME_STUDENT','DIFFERENT_STUDENTS')),
    flagged_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    reviewed_by        BIGINT REFERENCES users(id),
    reviewed_at        TIMESTAMPTZ,
    CHECK (student_id < matched_student_id),
    UNIQUE (student_id, matched_student_id)
);

CREATE TABLE applications (
    id                          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    app_no                      TEXT NOT NULL UNIQUE DEFAULT next_code('APP', 'app_no_seq'),
    student_id                  BIGINT NOT NULL REFERENCES students(id),
    college_id                  BIGINT NOT NULL REFERENCES colleges(id),
    branch_id                   BIGINT NOT NULL REFERENCES branches(id),
    team_id                     BIGINT NOT NULL,
    workflow_version_id         BIGINT NOT NULL,
    course_of_interest          TEXT NOT NULL,
    lead_source                 TEXT NOT NULL CHECK (lead_source IN
                                  ('WALK_IN','WEBSITE','EDUCATION_FAIR','REFERRAL','SOCIAL_MEDIA','INBOUND_CALL')),
    created_by_id               BIGINT NOT NULL REFERENCES users(id),
    assigned_referrer_id        BIGINT NOT NULL REFERENCES users(id),   -- caller or TL currently responsible
    review_status               TEXT NOT NULL DEFAULT 'PENDING_REVIEW'
                                  CHECK (review_status IN ('DRAFT','PENDING_REVIEW','APPROVED','REJECTED')),
    lifecycle_status            TEXT NOT NULL DEFAULT 'ACTIVE'
                                  CHECK (lifecycle_status IN ('ACTIVE','ON_HOLD','NOT_INTERESTED','JOINED_ANOTHER_COLLEGE','CANCELLED')),
    furthest_approved_stage_id  BIGINT,
    notes                       TEXT,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
    lock_version                INT NOT NULL DEFAULT 1,
    FOREIGN KEY (team_id, branch_id)              REFERENCES teams (id, branch_id),
    FOREIGN KEY (workflow_version_id, college_id) REFERENCES workflow_versions (id, college_id),
    FOREIGN KEY (branch_id, college_id)           REFERENCES branch_colleges (branch_id, college_id),
    FOREIGN KEY (furthest_approved_stage_id, workflow_version_id) REFERENCES workflow_stages (id, workflow_version_id),
    UNIQUE (id, workflow_version_id),
    UNIQUE (id, branch_id)
);
-- Rule D1: exactly one active application per student and college (pending cancellation still blocks)
CREATE UNIQUE INDEX uq_active_application_per_student_college
    ON applications (student_id, college_id)
    WHERE lifecycle_status <> 'CANCELLED' AND review_status <> 'REJECTED';
CREATE INDEX ix_apps_branch_team_status ON applications (branch_id, team_id, review_status, lifecycle_status);
CREATE INDEX ix_apps_referrer ON applications (assigned_referrer_id);
CREATE INDEX ix_apps_college ON applications (college_id);
CREATE INDEX ix_apps_created_at ON applications (created_at);

-- ---------------------------------------------------------------------
-- 4. Requests and Decisions (6 Tables)
-- ---------------------------------------------------------------------

CREATE TABLE requests (
    id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    request_no           TEXT NOT NULL UNIQUE DEFAULT next_code('REQ', 'request_no_seq'),
    application_id       BIGINT NOT NULL REFERENCES applications(id),
    request_type         TEXT NOT NULL CHECK (request_type IN
                           ('NEW_APPLICATION','STAGE_UPDATE','CHANGE_REQUEST','CANCELLATION','LIFECYCLE_CHANGE','REOPEN')),
    submitted_by_id      BIGINT NOT NULL REFERENCES users(id),
    submitted_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    required_steps       SMALLINT NOT NULL DEFAULT 1 CHECK (required_steps IN (1,2)),
    status               TEXT NOT NULL DEFAULT 'PENDING'
                           CHECK (status IN ('PENDING','PARTIALLY_APPROVED','APPROVED','REJECTED')),
    closed_at            TIMESTAMPTZ,
    resubmitted_from_id  BIGINT,
    UNIQUE (id, application_id),
    CHECK (resubmitted_from_id IS NULL OR resubmitted_from_id <> id),
    CHECK ((status IN ('APPROVED','REJECTED')) = (closed_at IS NOT NULL)),
    FOREIGN KEY (resubmitted_from_id, application_id) REFERENCES requests (id, application_id)
);
CREATE UNIQUE INDEX uq_one_open_request_per_type
    ON requests (application_id, request_type) WHERE status IN ('PENDING','PARTIALLY_APPROVED');
CREATE INDEX ix_requests_open ON requests (status, submitted_at) WHERE status IN ('PENDING','PARTIALLY_APPROVED');

CREATE TABLE stage_update_details (
    request_id           BIGINT PRIMARY KEY,
    application_id       BIGINT NOT NULL,
    workflow_version_id  BIGINT NOT NULL,
    target_stage_id      BIGINT NOT NULL,
    marks_not_applicable BOOLEAN NOT NULL DEFAULT FALSE,
    actual_event_at      TIMESTAMPTZ,              -- NULL shows "Not recorded"
    evidence_reference   TEXT,
    field_values         JSONB NOT NULL DEFAULT '{}'::jsonb,
    remarks              TEXT,
    FOREIGN KEY (request_id, application_id)              REFERENCES requests (id, application_id),
    FOREIGN KEY (application_id, workflow_version_id)     REFERENCES applications (id, workflow_version_id),
    FOREIGN KEY (target_stage_id, workflow_version_id)    REFERENCES workflow_stages (id, workflow_version_id)
);

CREATE TABLE change_request_details (
    request_id      BIGINT PRIMARY KEY,
    application_id  BIGINT NOT NULL,
    change_type     TEXT NOT NULL CHECK (change_type IN ('STUDENT_DETAILS','COURSE_CHANGE')),
    old_values      JSONB NOT NULL,
    new_values      JSONB NOT NULL,
    FOREIGN KEY (request_id, application_id) REFERENCES requests (id, application_id)
);

CREATE TABLE cancellation_details (
    request_id                   BIGINT PRIMARY KEY,
    application_id               BIGINT NOT NULL,
    workflow_version_id          BIGINT NOT NULL,
    reason_code                  TEXT NOT NULL CHECK (reason_code IN
                                   ('STUDENT_WITHDREW','JOINED_ANOTHER_COLLEGE','CANCELLED_BY_COLLEGE','NOT_INTERESTED','OTHER')),
    notes                        TEXT,
    actual_cancellation_date     DATE,
    furthest_stage_at_request_id BIGINT,
    FOREIGN KEY (request_id, application_id) REFERENCES requests (id, application_id),
    FOREIGN KEY (application_id, workflow_version_id) REFERENCES applications (id, workflow_version_id),
    FOREIGN KEY (furthest_stage_at_request_id, workflow_version_id) REFERENCES workflow_stages(id, workflow_version_id),
    CHECK (reason_code <> 'OTHER' OR (notes IS NOT NULL AND length(trim(notes)) > 0))
);

CREATE TABLE lifecycle_change_details (
    request_id        BIGINT PRIMARY KEY,
    application_id    BIGINT NOT NULL,
    requested_status  TEXT NOT NULL CHECK (requested_status IN ('ACTIVE','ON_HOLD','NOT_INTERESTED','JOINED_ANOTHER_COLLEGE')),
    reason            TEXT NOT NULL CHECK (length(trim(reason)) > 0),
    FOREIGN KEY (request_id, application_id) REFERENCES requests (id, application_id)
);

CREATE TABLE request_decisions (
    id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    request_id       BIGINT NOT NULL REFERENCES requests(id),
    step_no          SMALLINT NOT NULL CHECK (step_no IN (1,2)),
    acting_capacity  TEXT NOT NULL CHECK (acting_capacity IN ('TEAM_LEADER','MANAGER','BRANCH_ADMIN','SUPER_ADMIN')),
    decided_by_id    BIGINT NOT NULL REFERENCES users(id),
    decision         TEXT NOT NULL CHECK (decision IN ('APPROVED','REJECTED')),
    reason           TEXT,
    decided_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (request_id, step_no),
    UNIQUE (request_id, decided_by_id),
    CHECK (decision <> 'REJECTED' OR (reason IS NOT NULL AND length(trim(reason)) > 0))
);

-- ---------------------------------------------------------------------
-- 5. Stage History (1 Table)
-- ---------------------------------------------------------------------

CREATE TABLE stage_events (
    id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    application_id       BIGINT NOT NULL,
    workflow_version_id  BIGINT NOT NULL,
    stage_id             BIGINT NOT NULL,
    event_type           TEXT NOT NULL CHECK (event_type IN ('APPROVED','NOT_APPLICABLE')),
    request_id           BIGINT REFERENCES requests(id),
    actual_event_at      TIMESTAMPTZ,
    submitted_at         TIMESTAMPTZ,
    approved_at          TIMESTAMPTZ,
    approved_by_id       BIGINT REFERENCES users(id),
    data_quality         TEXT NOT NULL DEFAULT 'OK' CHECK (data_quality IN ('OK','NEEDS_REVIEW')),
    quality_note         TEXT,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (application_id, workflow_version_id) REFERENCES applications (id, workflow_version_id),
    FOREIGN KEY (stage_id, workflow_version_id)       REFERENCES workflow_stages (id, workflow_version_id),
    UNIQUE (application_id, stage_id),
    CHECK (data_quality = 'NEEDS_REVIEW'
           OR (request_id IS NOT NULL AND approved_at IS NOT NULL AND approved_by_id IS NOT NULL))
);

-- ---------------------------------------------------------------------
-- 6. Incentives Domain (4 Tables)
-- ---------------------------------------------------------------------

CREATE TABLE incentive_caps (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    college_id      BIGINT NOT NULL REFERENCES colleges(id),
    max_amount      NUMERIC(12,2) NOT NULL CHECK (max_amount > 0),
    effective_from  DATE NOT NULL,
    effective_to    DATE,                               -- NULL = open-ended; exclusive end
    set_by          BIGINT NOT NULL REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (effective_to IS NULL OR effective_to > effective_from),
    EXCLUDE USING gist (college_id WITH =, daterange(effective_from, effective_to, '[)') WITH &&)
);

CREATE TABLE branch_incentive_rates (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    branch_id       BIGINT NOT NULL,
    college_id      BIGINT NOT NULL,
    amount          NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
    effective_from  DATE NOT NULL,
    effective_to    DATE,
    configured_by   BIGINT NOT NULL REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (branch_id, college_id) REFERENCES branch_colleges (branch_id, college_id),
    CHECK (effective_to IS NULL OR effective_to > effective_from),
    EXCLUDE USING gist (branch_id WITH =, college_id WITH =, daterange(effective_from, effective_to, '[)') WITH &&)
);

CREATE TABLE incentive_ledger (
    id                     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    application_id         BIGINT NOT NULL UNIQUE REFERENCES applications(id),
    owner_user_id          BIGINT NOT NULL REFERENCES users(id),     -- permanent snapshot of referrer at qualification
    qualifying_request_id  BIGINT NOT NULL UNIQUE REFERENCES requests(id),
    rate_id                BIGINT REFERENCES branch_incentive_rates(id),
    cap_id                 BIGINT REFERENCES incentive_caps(id),
    amount                 NUMERIC(12,2),                            -- snapshot; NULL when NOT_CONFIGURED
    status                 TEXT NOT NULL CHECK (status IN ('EARNED','NOT_CONFIGURED','LOST')),
    qualified_at           TIMESTAMPTZ NOT NULL,
    lost_at                TIMESTAMPTZ,
    lost_by_request_id     BIGINT,
    UNIQUE (id, application_id),
    FOREIGN KEY (lost_by_request_id, application_id) REFERENCES requests(id, application_id),
    CHECK ((amount IS NULL) = (rate_id IS NULL)),
    CHECK (status <> 'EARNED' OR amount IS NOT NULL),
    CHECK (status <> 'NOT_CONFIGURED' OR amount IS NULL),
    CHECK ((status = 'LOST') = (lost_at IS NOT NULL AND lost_by_request_id IS NOT NULL))
);
CREATE INDEX ix_ledger_owner_status ON incentive_ledger (owner_user_id, status);

-- Table 32: Audited Discretionary Adjustments for Super Admin Raja (Open Items O4 & O8)
CREATE TABLE incentive_adjustments (
    id                     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    adjustment_no          TEXT NOT NULL UNIQUE DEFAULT next_code('ADJ', 'adjustment_no_seq'),
    ledger_id              BIGINT NOT NULL,
    application_id         BIGINT NOT NULL,
    adjustment_type        TEXT NOT NULL CHECK (adjustment_type IN ('NOT_CONFIGURED_SETTLEMENT', 'REOPENED_REINSTATEMENT', 'DISCRETIONARY_OVERRIDE')),
    decision               TEXT NOT NULL CHECK (decision IN ('APPROVED', 'REJECTED')),
    adjusted_amount        NUMERIC(12,2) CHECK (adjusted_amount >= 0),
    rate_id                BIGINT REFERENCES branch_incentive_rates(id),
    cap_id                 BIGINT REFERENCES incentive_caps(id),
    reopened_request_id    BIGINT,
    decided_by_id          BIGINT NOT NULL REFERENCES users(id),
    justification          TEXT NOT NULL CHECK (length(trim(justification)) >= 10),
    decided_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (ledger_id, application_id) REFERENCES incentive_ledger (id, application_id),
    FOREIGN KEY (reopened_request_id, application_id) REFERENCES requests (id, application_id),
    CHECK ((decision = 'APPROVED' AND adjusted_amount IS NOT NULL) OR (decision = 'REJECTED' AND adjusted_amount IS NULL)),
    UNIQUE (ledger_id, adjustment_type)
);

-- ---------------------------------------------------------------------
-- 7. Targets, Notifications, and Audit (4 Tables)
-- ---------------------------------------------------------------------

CREATE TABLE branch_targets (
    id                         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    branch_id                  BIGINT NOT NULL REFERENCES branches(id),
    period_month               DATE NOT NULL CHECK (extract(day FROM period_month) = 1),
    target_applications        INT CHECK (target_applications >= 0),
    target_campus_visits       INT CHECK (target_campus_visits >= 0),
    target_initial_admissions  INT CHECK (target_initial_admissions >= 0),
    target_final_enrollments   INT CHECK (target_final_enrollments >= 0),
    set_by                     BIGINT NOT NULL REFERENCES users(id),
    created_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (branch_id, period_month)
);

CREATE TABLE team_targets (
    id                         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    team_id                    BIGINT NOT NULL REFERENCES teams(id),
    period_month               DATE NOT NULL CHECK (extract(day FROM period_month) = 1),
    target_applications        INT CHECK (target_applications >= 0),
    target_final_enrollments   INT CHECK (target_final_enrollments >= 0),
    set_by                     BIGINT NOT NULL REFERENCES users(id),
    created_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (team_id, period_month)
);

CREATE TABLE notifications (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    recipient_user_id  BIGINT NOT NULL REFERENCES users(id),
    notification_type  TEXT NOT NULL,
    title              TEXT NOT NULL,
    body               TEXT NOT NULL,
    application_id     BIGINT REFERENCES applications(id),
    request_id         BIGINT REFERENCES requests(id),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    read_at            TIMESTAMPTZ
);
CREATE UNIQUE INDEX uq_notification_dedupe ON notifications (recipient_user_id, request_id, notification_type) WHERE request_id IS NOT NULL;
CREATE INDEX ix_notifications_unread ON notifications (recipient_user_id, created_at DESC) WHERE read_at IS NULL;

CREATE TABLE audit_logs (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    occurred_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    actor_user_id  BIGINT REFERENCES users(id),
    actor_role     TEXT NOT NULL,
    branch_id      BIGINT REFERENCES branches(id),
    action         TEXT NOT NULL,
    entity_type    TEXT NOT NULL,
    entity_id      TEXT NOT NULL,
    request_id     BIGINT REFERENCES requests(id),
    before_values  JSONB,
    after_values   JSONB,
    ip_address     INET
);
CREATE INDEX ix_audit_entity ON audit_logs (entity_type, entity_id);
CREATE INDEX ix_audit_branch_time ON audit_logs (branch_id, occurred_at DESC);
CREATE INDEX ix_audit_actor ON audit_logs (actor_user_id);

-- =====================================================================
-- 8. Triggers & Data Integrity Functions
-- =====================================================================

-- 8.1 Universal Immutability and Truncate Guards
CREATE OR REPLACE FUNCTION trg_forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% records are permanently immutable and cannot be updated or deleted', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE OR REPLACE FUNCTION trg_forbid_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% records cannot be deleted', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE OR REPLACE FUNCTION trg_forbid_truncate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'TRUNCATE operation forbidden on protected table %', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END $$;

-- Attach Truncate Guards to all 8 protected history and core tables
CREATE TRIGGER audit_logs_no_truncate            BEFORE TRUNCATE ON audit_logs            FOR EACH STATEMENT EXECUTE FUNCTION trg_forbid_truncate();
CREATE TRIGGER applications_no_truncate          BEFORE TRUNCATE ON applications          FOR EACH STATEMENT EXECUTE FUNCTION trg_forbid_truncate();
CREATE TRIGGER requests_no_truncate              BEFORE TRUNCATE ON requests              FOR EACH STATEMENT EXECUTE FUNCTION trg_forbid_truncate();
CREATE TRIGGER students_no_truncate              BEFORE TRUNCATE ON students              FOR EACH STATEMENT EXECUTE FUNCTION trg_forbid_truncate();
CREATE TRIGGER request_decisions_no_truncate     BEFORE TRUNCATE ON request_decisions     FOR EACH STATEMENT EXECUTE FUNCTION trg_forbid_truncate();
CREATE TRIGGER stage_events_no_truncate          BEFORE TRUNCATE ON stage_events          FOR EACH STATEMENT EXECUTE FUNCTION trg_forbid_truncate();
CREATE TRIGGER incentive_ledger_no_truncate      BEFORE TRUNCATE ON incentive_ledger      FOR EACH STATEMENT EXECUTE FUNCTION trg_forbid_truncate();
CREATE TRIGGER incentive_adjustments_no_truncate  BEFORE TRUNCATE ON incentive_adjustments  FOR EACH STATEMENT EXECUTE FUNCTION trg_forbid_truncate();

-- Attach Delete & Update Guards
CREATE TRIGGER audit_logs_immutable              BEFORE UPDATE OR DELETE ON audit_logs              FOR EACH ROW EXECUTE FUNCTION trg_forbid_change();
CREATE TRIGGER request_decisions_immutable       BEFORE UPDATE OR DELETE ON request_decisions       FOR EACH ROW EXECUTE FUNCTION trg_forbid_change();
CREATE TRIGGER stage_events_immutable            BEFORE UPDATE OR DELETE ON stage_events            FOR EACH ROW EXECUTE FUNCTION trg_forbid_change();
CREATE TRIGGER incentive_adjustments_immutable   BEFORE UPDATE OR DELETE ON incentive_adjustments   FOR EACH ROW EXECUTE FUNCTION trg_forbid_change();

CREATE TRIGGER applications_no_delete            BEFORE DELETE ON applications                      FOR EACH ROW EXECUTE FUNCTION trg_forbid_delete();
CREATE TRIGGER requests_no_delete                BEFORE DELETE ON requests                          FOR EACH ROW EXECUTE FUNCTION trg_forbid_delete();
CREATE TRIGGER students_no_delete                BEFORE DELETE ON students                          FOR EACH ROW EXECUTE FUNCTION trg_forbid_delete();

-- 8.2 Comprehensive Decision Guard (Role Scopes, Self-Approval, Hierarchy, Routing)
CREATE OR REPLACE FUNCTION trg_request_decision_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  r requests%ROWTYPE;
  a applications%ROWTYPE;
  u users%ROWTYPE;
  referrer users%ROWTYPE;
  approved_steps INT;
  prev_decision request_decisions%ROWTYPE;
BEGIN
  -- 1. Lock the parent request row
  SELECT * INTO r FROM requests WHERE id = NEW.request_id FOR UPDATE;
  IF r.id IS NULL THEN
    RAISE EXCEPTION 'Request % not found', NEW.request_id USING ERRCODE = 'foreign_key_violation';
  END IF;

  SELECT * INTO a FROM applications WHERE id = r.application_id;

  -- 2. Open status check
  IF r.status NOT IN ('PENDING','PARTIALLY_APPROVED') THEN
    RAISE EXCEPTION 'Request % is already closed (%)', r.request_no, r.status USING ERRCODE = 'check_violation';
  END IF;

  -- 3. Step order sequence
  SELECT count(*) INTO approved_steps FROM request_decisions WHERE request_id = r.id AND decision = 'APPROVED';
  IF NEW.step_no <> approved_steps + 1 OR NEW.step_no > r.required_steps THEN
    RAISE EXCEPTION 'Step % is not the next step for request % (expected %)',
      NEW.step_no, r.request_no, approved_steps + 1 USING ERRCODE = 'check_violation';
  END IF;

  -- 4. Reviewer active status & existence
  SELECT * INTO u FROM users WHERE id = NEW.decided_by_id;
  IF u.id IS NULL OR NOT u.active THEN
    RAISE EXCEPTION 'Reviewer % is not an active user', NEW.decided_by_id USING ERRCODE = 'check_violation';
  END IF;

  -- 5. Role Capabilities & Caller Exclusion
  IF u.role_code = 'CALLER' THEN
    RAISE EXCEPTION 'Callers do not have approval authority' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.acting_capacity = 'SUPER_ADMIN' AND u.role_code <> 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'User % (role %) cannot act as SUPER_ADMIN', u.employee_code, u.role_code USING ERRCODE = 'insufficient_privilege';
  ELSIF NEW.acting_capacity = 'BRANCH_ADMIN' AND u.role_code NOT IN ('BRANCH_ADMIN', 'SUPER_ADMIN') THEN
    RAISE EXCEPTION 'User % (role %) cannot act as BRANCH_ADMIN', u.employee_code, u.role_code USING ERRCODE = 'insufficient_privilege';
  ELSIF NEW.acting_capacity = 'MANAGER' AND u.role_code NOT IN ('MANAGER', 'SUPER_ADMIN') THEN
    RAISE EXCEPTION 'User % (role %) cannot act as MANAGER', u.employee_code, u.role_code USING ERRCODE = 'insufficient_privilege';
  ELSIF NEW.acting_capacity = 'TEAM_LEADER' AND u.role_code NOT IN ('TEAM_LEADER', 'MANAGER', 'SUPER_ADMIN') THEN
    RAISE EXCEPTION 'User % (role %) cannot act as TEAM_LEADER', u.employee_code, u.role_code USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- 6. Self-approval guard (submitter, creator, or assigned referrer)
  IF NEW.decided_by_id IN (r.submitted_by_id, a.created_by_id, a.assigned_referrer_id) THEN
    RAISE EXCEPTION 'Self-approval is not allowed: reviewer % is submitter, creator, or referrer',
      NEW.decided_by_id USING ERRCODE = 'check_violation';
  END IF;

  -- 7. Branch boundary isolation (defense-in-depth)
  IF u.role_code <> 'SUPER_ADMIN' AND u.home_branch_id <> a.branch_id THEN
    RAISE EXCEPTION 'Cross-branch review forbidden: reviewer branch % does not match application branch %',
      u.home_branch_id, a.branch_id USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- 8. Two-step approval routing & hierarchy enforcement
  IF r.required_steps = 2 THEN
    SELECT * INTO referrer FROM users WHERE id = a.assigned_referrer_id;

    -- Scenario: TL Personal Referral (Approved Direction O1)
    -- Step 1 must be Manager; Step 2 must be Branch Admin (or Super Admin)
    IF referrer.role_code = 'TEAM_LEADER' THEN
      IF NEW.step_no = 1 AND NEW.acting_capacity NOT IN ('MANAGER', 'SUPER_ADMIN') THEN
        RAISE EXCEPTION 'For TL personal referrals, Step 1 must be reviewed by a MANAGER' USING ERRCODE = 'check_violation';
      ELSIF NEW.step_no = 2 AND NEW.acting_capacity NOT IN ('BRANCH_ADMIN', 'SUPER_ADMIN') THEN
        RAISE EXCEPTION 'For TL personal referrals, Step 2 must be reviewed by a BRANCH_ADMIN' USING ERRCODE = 'check_violation';
      END IF;
    ELSE
      -- Standard Caller Referral: Step 1 TL/Manager; Step 2 Manager/Admin
      -- Hierarchy preservation: Step 2 capacity must not be subordinate to Step 1
      IF NEW.step_no = 2 THEN
        SELECT * INTO prev_decision FROM request_decisions WHERE request_id = r.id AND step_no = 1;
        IF prev_decision.acting_capacity = 'MANAGER' AND NEW.acting_capacity = 'TEAM_LEADER' THEN
          RAISE EXCEPTION 'Hierarchy inversion: Step 2 cannot be TEAM_LEADER when Step 1 was MANAGER' USING ERRCODE = 'check_violation';
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END $$;
CREATE TRIGGER request_decision_guard BEFORE INSERT ON request_decisions
  FOR EACH ROW EXECUTE FUNCTION trg_request_decision_guard();

-- 8.3 Request Decision Application
CREATE OR REPLACE FUNCTION trg_request_decision_apply() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE req_steps SMALLINT;
BEGIN
  SELECT required_steps INTO req_steps FROM requests WHERE id = NEW.request_id;
  IF NEW.decision = 'REJECTED' THEN
    UPDATE requests SET status = 'REJECTED', closed_at = NEW.decided_at WHERE id = NEW.request_id;
  ELSIF NEW.step_no = req_steps THEN
    UPDATE requests SET status = 'APPROVED', closed_at = NEW.decided_at WHERE id = NEW.request_id;
  ELSE
    UPDATE requests SET status = 'PARTIALLY_APPROVED' WHERE id = NEW.request_id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER request_decision_apply AFTER INSERT ON request_decisions
  FOR EACH ROW EXECUTE FUNCTION trg_request_decision_apply();

-- 8.4 Stage Update Steps & Mandatory Stage Skipping Guard
CREATE OR REPLACE FUNCTION trg_stage_update_steps() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  final_payment BOOLEAN;
  stage_can_skip BOOLEAN;
  steps SMALLINT;
BEGIN
  SELECT is_final_payment, can_skip INTO final_payment, stage_can_skip
    FROM workflow_stages WHERE id = NEW.target_stage_id;
  SELECT required_steps INTO steps FROM requests WHERE id = NEW.request_id;

  IF final_payment AND NEW.marks_not_applicable THEN
    RAISE EXCEPTION 'The final-payment stage cannot be marked Not Applicable' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.marks_not_applicable AND NOT stage_can_skip THEN
    RAISE EXCEPTION 'Stage % is mandatory and cannot be marked Not Applicable', NEW.target_stage_id USING ERRCODE = 'check_violation';
  END IF;

  IF (final_payment AND steps <> 2) OR (NOT final_payment AND steps <> 1) THEN
    RAISE EXCEPTION 'Wrong number of approval steps for this stage (final payment needs 2, others 1)' USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END $$;
CREATE TRIGGER stage_update_steps BEFORE INSERT OR UPDATE ON stage_update_details
  FOR EACH ROW EXECUTE FUNCTION trg_stage_update_steps();

-- 8.5 Full Lifespan Temporal Incentive Validation: Rates Within Caps
CREATE OR REPLACE FUNCTION trg_rate_within_cap() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  rate_range DATERANGE := daterange(NEW.effective_from, NEW.effective_to, '[)');
  exceeding_caps INT;
  covered_subrange_count INT;
  gap_exists BOOLEAN;
BEGIN
  -- Concurrency: lock matching college caps FOR SHARE
  PERFORM 1 FROM incentive_caps WHERE college_id = NEW.college_id FOR SHARE;

  -- 1. Check if rate exceeds any active cap during any overlapping interval
  SELECT count(*) INTO exceeding_caps
    FROM incentive_caps
   WHERE college_id = NEW.college_id
     AND daterange(effective_from, effective_to, '[)') && rate_range
     AND NEW.amount > max_amount;

  IF exceeding_caps > 0 THEN
    RAISE EXCEPTION 'Rate % exceeds an active cap during overlapping period for college %',
      NEW.amount, NEW.college_id USING ERRCODE = 'check_violation';
  END IF;

  -- 2. Check that at least one cap exists covering the start date
  SELECT count(*) INTO covered_subrange_count
    FROM incentive_caps
   WHERE college_id = NEW.college_id
     AND daterange(effective_from, effective_to, '[)') @> NEW.effective_from;

  IF covered_subrange_count = 0 THEN
    RAISE EXCEPTION 'No incentive cap set for this college on %', NEW.effective_from USING ERRCODE = 'check_violation';
  END IF;

  -- 3. Check for uncovered temporal gaps across the rate's lifespan
  SELECT NOT isempty(datemultirange(rate_range) - coalesce(range_agg(daterange(effective_from, effective_to, '[)')), '{}'::datemultirange))
    INTO gap_exists
    FROM incentive_caps
   WHERE college_id = NEW.college_id
     AND daterange(effective_from, effective_to, '[)') && rate_range;

  IF gap_exists THEN
    RAISE EXCEPTION 'Rate period % has days without an active cap for college %',
      rate_range, NEW.college_id USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END $$;
CREATE TRIGGER rate_within_cap BEFORE INSERT OR UPDATE ON branch_incentive_rates
  FOR EACH ROW EXECUTE FUNCTION trg_rate_within_cap();

-- 8.6 Cap Reduction Conflict Guard (Enforces Req O7)
CREATE OR REPLACE FUNCTION trg_cap_not_exceeded_by_rates() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  cap_range DATERANGE := daterange(NEW.effective_from, NEW.effective_to, '[)');
  conflicting_rates INT;
BEGIN
  -- Concurrency: lock matching branch rates FOR SHARE
  PERFORM 1 FROM branch_incentive_rates WHERE college_id = NEW.college_id FOR SHARE;

  SELECT count(*) INTO conflicting_rates
    FROM branch_incentive_rates
   WHERE college_id = NEW.college_id
     AND daterange(effective_from, effective_to, '[)') && cap_range
     AND amount > NEW.max_amount;

  IF conflicting_rates > 0 THEN
    RAISE EXCEPTION 'Cannot set cap to %: % active branch rate(s) exceed this cap during overlapping dates',
      NEW.max_amount, conflicting_rates USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END $$;
CREATE TRIGGER cap_not_exceeded_by_rates BEFORE INSERT OR UPDATE ON incentive_caps
  FOR EACH ROW EXECUTE FUNCTION trg_cap_not_exceeded_by_rates();

-- 8.7 Incentive Ledger Guard & Approved Cancellation Verification
CREATE OR REPLACE FUNCTION trg_ledger_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  req requests%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Incentive ledger rows cannot be deleted' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Immutability of ownership, amounts, and initial qualifications
  IF NEW.owner_user_id <> OLD.owner_user_id OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.rate_id IS DISTINCT FROM OLD.rate_id OR NEW.cap_id IS DISTINCT FROM OLD.cap_id
     OR NEW.qualified_at <> OLD.qualified_at OR NEW.application_id <> OLD.application_id
     OR NEW.qualifying_request_id <> OLD.qualifying_request_id THEN
    RAISE EXCEPTION 'Incentive ownership, qualifying request, and amount are permanent' USING ERRCODE = 'check_violation';
  END IF;

  -- Once LOST, cannot be reversed
  IF OLD.status = 'LOST' THEN
    RAISE EXCEPTION 'LOST incentive status is irreversible' USING ERRCODE = 'check_violation';
  END IF;

  -- The only status transition permitted on the ledger is -> LOST
  IF NEW.status <> 'LOST' THEN
    RAISE EXCEPTION 'Only a change to LOST is allowed' USING ERRCODE = 'check_violation';
  END IF;

  -- Rigorous verification of cancellation request
  IF NEW.lost_by_request_id IS NULL OR NEW.lost_at IS NULL THEN
    RAISE EXCEPTION 'LOST status requires lost_at timestamp and lost_by_request_id' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO req FROM requests WHERE id = NEW.lost_by_request_id;
  IF req.id IS NULL THEN
    RAISE EXCEPTION 'Cancellation request % not found', NEW.lost_by_request_id USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF req.application_id <> NEW.application_id THEN
    RAISE EXCEPTION 'Cancellation request % belongs to application %, not %',
      req.id, req.application_id, NEW.application_id USING ERRCODE = 'check_violation';
  END IF;

  IF req.request_type <> 'CANCELLATION' THEN
    RAISE EXCEPTION 'Request % is %, but only CANCELLATION can mark an incentive LOST',
      req.id, req.request_type USING ERRCODE = 'check_violation';
  END IF;

  IF req.status <> 'APPROVED' THEN
    RAISE EXCEPTION 'Cancellation request % must be APPROVED to mark incentive LOST (current status: %)',
      req.id, req.status USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END $$;
CREATE TRIGGER ledger_guard BEFORE UPDATE OR DELETE ON incentive_ledger
  FOR EACH ROW EXECUTE FUNCTION trg_ledger_guard();

-- 8.8 Discretionary Incentive Adjustments Guard (Super Admin Raja Only)
CREATE OR REPLACE FUNCTION trg_incentive_adjustment_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  u users%ROWTYPE;
  l incentive_ledger%ROWTYPE;
  c incentive_caps%ROWTYPE;
  r requests%ROWTYPE;
BEGIN
  -- 1. Deciding user must be an active SUPER_ADMIN (Raja)
  SELECT * INTO u FROM users WHERE id = NEW.decided_by_id;
  IF u.id IS NULL OR u.role_code <> 'SUPER_ADMIN' OR NOT u.active THEN
    RAISE EXCEPTION 'Only an active SUPER_ADMIN may authorize incentive adjustments' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- 2. Fetch parent ledger row
  SELECT * INTO l FROM incentive_ledger WHERE id = NEW.ledger_id;

  -- 3. Validation by adjustment type
  IF NEW.adjustment_type = 'NOT_CONFIGURED_SETTLEMENT' THEN
    IF l.status <> 'NOT_CONFIGURED' THEN
      RAISE EXCEPTION 'Cannot perform NOT_CONFIGURED_SETTLEMENT on ledger entry with status %', l.status USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW.adjustment_type = 'REOPENED_REINSTATEMENT' THEN
    IF l.status <> 'LOST' THEN
      RAISE EXCEPTION 'Cannot perform REOPENED_REINSTATEMENT on ledger entry with status % (must be LOST)', l.status USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.reopened_request_id IS NULL THEN
      RAISE EXCEPTION 'REOPENED_REINSTATEMENT requires reopened_request_id' USING ERRCODE = 'check_violation';
    END IF;
    SELECT * INTO r FROM requests WHERE id = NEW.reopened_request_id;
    IF r.request_type <> 'REOPEN' OR r.status <> 'APPROVED' THEN
      RAISE EXCEPTION 'Request % must be an APPROVED REOPEN request', NEW.reopened_request_id USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- 4. Amount cap verification if approved
  IF NEW.decision = 'APPROVED' AND NEW.cap_id IS NOT NULL THEN
    SELECT * INTO c FROM incentive_caps WHERE id = NEW.cap_id;
    IF NEW.adjusted_amount > c.max_amount THEN
      RAISE EXCEPTION 'Adjusted amount % exceeds cap %', NEW.adjusted_amount, c.max_amount USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END $$;
CREATE TRIGGER incentive_adjustment_guard BEFORE INSERT ON incentive_adjustments
  FOR EACH ROW EXECUTE FUNCTION trg_incentive_adjustment_guard();

-- 8.9 Request Submission & Resubmission Invariants
CREATE OR REPLACE FUNCTION trg_requests_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  prior_req requests%ROWTYPE;
  app applications%ROWTYPE;
BEGIN
  SELECT * INTO app FROM applications WHERE id = NEW.application_id;

  -- Reopen request can only be submitted if application is currently CANCELLED
  IF NEW.request_type = 'REOPEN' AND app.lifecycle_status <> 'CANCELLED' THEN
    RAISE EXCEPTION 'Cannot request REOPEN for application % with lifecycle status % (must be CANCELLED)',
      app.app_no, app.lifecycle_status USING ERRCODE = 'check_violation';
  END IF;

  -- Cancellation request cannot be submitted if application is already CANCELLED
  IF NEW.request_type = 'CANCELLATION' AND app.lifecycle_status = 'CANCELLED' THEN
    RAISE EXCEPTION 'Application % is already CANCELLED', app.app_no USING ERRCODE = 'check_violation';
  END IF;

  -- Resubmission source must be REJECTED and belong to the same application
  IF NEW.resubmitted_from_id IS NOT NULL THEN
    SELECT * INTO prior_req FROM requests WHERE id = NEW.resubmitted_from_id;
    IF prior_req.status <> 'REJECTED' THEN
      RAISE EXCEPTION 'Cannot resubmit from request % with status % (must be REJECTED)',
        prior_req.id, prior_req.status USING ERRCODE = 'check_violation';
    END IF;
    IF prior_req.request_type <> NEW.request_type THEN
      RAISE EXCEPTION 'Resubmission request type % does not match prior request type %',
        NEW.request_type, prior_req.request_type USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END $$;
CREATE TRIGGER requests_guard BEFORE INSERT ON requests
  FOR EACH ROW EXECUTE FUNCTION trg_requests_guard();

-- 8.10 Admin Team Access Home Branch Guard
CREATE OR REPLACE FUNCTION trg_admin_team_access_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  u users%ROWTYPE;
  t teams%ROWTYPE;
BEGIN
  SELECT * INTO u FROM users WHERE id = NEW.admin_user_id;
  SELECT * INTO t FROM teams WHERE id = NEW.team_id;

  IF u.role_code <> 'SUPER_ADMIN' AND u.home_branch_id <> t.branch_id THEN
    RAISE EXCEPTION 'Admin % (branch %) cannot be granted access to team % in branch %',
      u.employee_code, u.home_branch_id, t.name, t.branch_id USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END $$;
CREATE TRIGGER admin_team_access_guard BEFORE INSERT OR UPDATE ON admin_team_access
  FOR EACH ROW EXECUTE FUNCTION trg_admin_team_access_guard();

-- =====================================================================
-- 9. Production Database Roles & Least-Privilege Grants
-- =====================================================================

/*
-- Create separate migration owner and application runtime roles
CREATE ROLE callers_migrator WITH LOGIN PASSWORD 'CHANGE_IN_PRODUCTION_MIGRATOR_SECRET';
CREATE ROLE callers_app      WITH LOGIN PASSWORD 'CHANGE_IN_PRODUCTION_APP_SECRET';

-- Revoke default public schema access
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO callers_app;

-- Grant standard DML to the application role
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO callers_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO callers_app;

-- Explicitly revoke TRUNCATE on ALL tables
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM callers_app;

-- Explicitly revoke DELETE on all business entity and history tables
REVOKE DELETE ON applications, requests, students, incentive_ledger, incentive_adjustments FROM callers_app;

-- Explicitly revoke UPDATE and DELETE on immutable audit and history tables
REVOKE UPDATE, DELETE ON audit_logs, request_decisions, stage_events, incentive_adjustments FROM callers_app;
*/
