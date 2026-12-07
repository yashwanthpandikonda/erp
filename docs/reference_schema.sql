-- =====================================================================

-- Callers ERP — Reference schema (REQUIREMENTS ONLY, not a migration)

-- Target: PostgreSQL 16. The implementing team converts this into

-- Alembic migration 0001 after approval. Do not run against any shared DB.

-- =====================================================================



CREATE EXTENSION IF NOT EXISTS btree_gist;   -- needed for no-overlap date rules



-- ---------------------------------------------------------------------

-- 1. Identity and organisation

-- ---------------------------------------------------------------------

CREATE TABLE roles (

    code        TEXT PRIMARY KEY CHECK (code IN ('SUPER_ADMIN','BRANCH_ADMIN','MANAGER','TEAM_LEADER','CALLER')),

    name        TEXT NOT NULL,

    rank        SMALLINT NOT NULL UNIQUE

);

INSERT INTO roles (code, name, rank) VALUES
  ('SUPER_ADMIN',  'Super Admin',  5),
  ('BRANCH_ADMIN', 'Branch Admin', 4),
  ('MANAGER',      'Manager',      3),
  ('TEAM_LEADER',  'Team Leader',  2),
  ('CALLER',       'Caller',       1)
ON CONFLICT (code) DO NOTHING;



CREATE TABLE branches (

    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    code        TEXT NOT NULL UNIQUE,                 -- 'HYD','BZA','KKD','TPT'

    name        TEXT NOT NULL,

    city        TEXT NOT NULL,

    state       TEXT NOT NULL,

    active      BOOLEAN NOT NULL DEFAULT TRUE,

    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()

    -- no target column: targets live in branch_targets

);



CREATE TABLE users (

    id                    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    employee_code         TEXT NOT NULL UNIQUE,

    full_name             TEXT NOT NULL,

    phone                 TEXT NOT NULL UNIQUE CHECK (phone ~ '^[6-9][0-9]{9}$'),  -- 10-digit Indian mobile, no +91

    email                 TEXT,                                                     -- optional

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



CREATE TABLE login_attempts (                    -- rate limiting across workers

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

    UNIQUE (id, branch_id)                       -- target for composite FKs

);



-- One source of truth for who leads/manages a team, with history.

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

-- exactly one active TL and one active Manager per team

CREATE UNIQUE INDEX uq_team_active_leader ON team_leadership (team_id, leadership_role) WHERE ended_at IS NULL;

-- a TL leads at most one team at a time (a Manager may manage several)

CREATE UNIQUE INDEX uq_tl_one_team ON team_leadership (user_id) WHERE ended_at IS NULL AND leadership_role = 'TEAM_LEADER';



-- Caller membership with history. A caller's TL = the team's active TL,

-- so "one active TL per caller" follows from "one active team per caller".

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



-- Rule 4: a Branch Admin sees full records only for teams granted here.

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

-- 2. Colleges and versioned workflows (Super Admin governed)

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

    description          TEXT,

    completion_requirements TEXT,

    stage_type           TEXT NOT NULL CHECK (stage_type IN (

                           'APPLICATION','APPLICATION_FEE','DOCUMENTATION','ENTRANCE_EXAM',

                           'CAMPUS_VISIT','COUNSELLING','INITIAL_ADMISSION','FINAL_ENROLLMENT','OTHER')),

    is_required          BOOLEAN NOT NULL DEFAULT TRUE,

    can_skip             BOOLEAN NOT NULL DEFAULT FALSE,   -- may be marked Not Applicable

    is_final_payment     BOOLEAN NOT NULL DEFAULT FALSE,   -- qualifying milestone for incentives + two-step approval

    required_fields      JSONB NOT NULL DEFAULT '[]'::jsonb,

    UNIQUE (workflow_version_id, stage_order),

    UNIQUE (id, workflow_version_id),

    CHECK (NOT (is_final_payment AND can_skip))

);

CREATE UNIQUE INDEX uq_one_final_payment_stage ON workflow_stages (workflow_version_id) WHERE is_final_payment;



-- ---------------------------------------------------------------------

-- 3. Students and applications

-- ---------------------------------------------------------------------

CREATE SEQUENCE student_no_seq START 1000;

CREATE SEQUENCE app_no_seq     START 1000;     -- start above any imported dev IDs

CREATE SEQUENCE request_no_seq START 1000;



CREATE FUNCTION next_code(prefix TEXT, seq REGCLASS) RETURNS TEXT

LANGUAGE plpgsql AS $$

DECLARE n BIGINT := nextval(seq);

BEGIN

  RETURN prefix || '-' || to_char(timezone('Asia/Kolkata', now()), 'YYYY') || '-'

         || lpad(n::text, GREATEST(6, length(n::text)), '0');

END $$;



CREATE TABLE students (

    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    student_no    TEXT NOT NULL UNIQUE DEFAULT next_code('STU', 'student_no_seq'),

    full_name     TEXT NOT NULL,

    phone         TEXT NOT NULL CHECK (phone ~ '^[6-9][0-9]{9}$'),   -- NOT unique: families share phones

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



-- Possible duplicates are flagged for a human; never auto-merged.

CREATE TABLE student_match_reviews (

    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    student_id         BIGINT NOT NULL REFERENCES students(id),

    matched_student_id BIGINT NOT NULL REFERENCES students(id),

    match_reason       TEXT NOT NULL,          -- e.g. 'SAME_PHONE_DIFFERENT_NAME'

    status             TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','SAME_STUDENT','DIFFERENT_STUDENTS')),

    flagged_at         TIMESTAMPTZ NOT NULL DEFAULT now(),

    reviewed_by        BIGINT REFERENCES users(id),

    reviewed_at        TIMESTAMPTZ,

    CHECK (student_id <> matched_student_id),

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

    furthest_approved_stage_id  BIGINT,          -- cache, updated in the same transaction as stage_events

    notes                       TEXT,

    created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),

    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),

    lock_version                INT NOT NULL DEFAULT 1,

    FOREIGN KEY (team_id, branch_id)              REFERENCES teams (id, branch_id),

    FOREIGN KEY (workflow_version_id, college_id) REFERENCES workflow_versions (id, college_id),

    FOREIGN KEY (branch_id, college_id)           REFERENCES branch_colleges (branch_id, college_id),

    FOREIGN KEY (furthest_approved_stage_id, workflow_version_id) REFERENCES workflow_stages (id, workflow_version_id),

    UNIQUE (id, workflow_version_id)

);

-- Rule 1: one non-cancelled, non-rejected application per student and college.

-- A pending cancellation is still lifecycle ACTIVE, so it keeps blocking.

CREATE UNIQUE INDEX uq_active_application_per_student_college

    ON applications (student_id, college_id)

    WHERE lifecycle_status <> 'CANCELLED' AND review_status <> 'REJECTED';

CREATE INDEX ix_apps_branch_team_status ON applications (branch_id, team_id, review_status, lifecycle_status);

CREATE INDEX ix_apps_referrer ON applications (assigned_referrer_id);

CREATE INDEX ix_apps_college ON applications (college_id);

CREATE INDEX ix_apps_created_at ON applications (created_at);



-- ---------------------------------------------------------------------

-- 4. Requests and decisions (one model for every reviewable action)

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

    resubmitted_from_id  BIGINT REFERENCES requests(id),     -- rejected versions are kept, never overwritten

    UNIQUE (id, application_id),

    CHECK ((status IN ('APPROVED','REJECTED')) = (closed_at IS NOT NULL))

);

-- At most one open request of each type per application.

CREATE UNIQUE INDEX uq_one_open_request_per_type

    ON requests (application_id, request_type) WHERE status IN ('PENDING','PARTIALLY_APPROVED');

CREATE INDEX ix_requests_open ON requests (status, submitted_at) WHERE status IN ('PENDING','PARTIALLY_APPROVED');



CREATE TABLE stage_update_details (

    request_id           BIGINT PRIMARY KEY,

    application_id       BIGINT NOT NULL,

    workflow_version_id  BIGINT NOT NULL,

    target_stage_id      BIGINT NOT NULL,

    marks_not_applicable BOOLEAN NOT NULL DEFAULT FALSE,

    actual_event_at      TIMESTAMPTZ,              -- when it really happened; NULL shows "Not recorded"

    evidence_reference   TEXT,                     -- typed by submitter; never labelled "verified"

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

    new_values      JSONB NOT NULL,       -- keys restricted to an allow-list in the service layer

    FOREIGN KEY (request_id, application_id) REFERENCES requests (id, application_id)

);



CREATE TABLE cancellation_details (

    request_id                   BIGINT PRIMARY KEY,

    application_id               BIGINT NOT NULL,

    reason_code                  TEXT NOT NULL CHECK (reason_code IN

                                   ('STUDENT_WITHDREW','JOINED_ANOTHER_COLLEGE','CANCELLED_BY_COLLEGE','NOT_INTERESTED','OTHER')),

    notes                        TEXT,

    actual_cancellation_date     DATE,

    furthest_stage_at_request_id BIGINT REFERENCES workflow_stages(id),

    FOREIGN KEY (request_id, application_id) REFERENCES requests (id, application_id),

    CHECK (reason_code <> 'OTHER' OR (notes IS NOT NULL AND length(trim(notes)) > 0))

);



CREATE TABLE lifecycle_change_details (

    request_id        BIGINT PRIMARY KEY,

    application_id    BIGINT NOT NULL,

    requested_status  TEXT NOT NULL CHECK (requested_status IN ('ACTIVE','ON_HOLD','NOT_INTERESTED','JOINED_ANOTHER_COLLEGE')),

    reason            TEXT NOT NULL CHECK (length(trim(reason)) > 0),

    FOREIGN KEY (request_id, application_id) REFERENCES requests (id, application_id)

);

-- REOPEN requests carry their reason in this same table with requested_status = 'ACTIVE'.



CREATE TABLE request_decisions (

    id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    request_id       BIGINT NOT NULL REFERENCES requests(id),

    step_no          SMALLINT NOT NULL CHECK (step_no IN (1,2)),

    acting_capacity  TEXT NOT NULL CHECK (acting_capacity IN ('TEAM_LEADER','MANAGER','BRANCH_ADMIN','SUPER_ADMIN')),

    decided_by_id    BIGINT NOT NULL REFERENCES users(id),

    decision         TEXT NOT NULL CHECK (decision IN ('APPROVED','REJECTED')),

    reason           TEXT,

    decided_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

    UNIQUE (request_id, step_no),                 -- no duplicate decisions

    UNIQUE (request_id, decided_by_id),           -- two steps need two different people

    CHECK (decision <> 'REJECTED' OR (reason IS NOT NULL AND length(trim(reason)) > 0))

);



-- ---------------------------------------------------------------------

-- 5. Stage history (approved milestones and Not Applicable markings)

-- ---------------------------------------------------------------------

CREATE TABLE stage_events (

    id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    application_id       BIGINT NOT NULL,

    workflow_version_id  BIGINT NOT NULL,

    stage_id             BIGINT NOT NULL,

    event_type           TEXT NOT NULL CHECK (event_type IN ('APPROVED','NOT_APPLICABLE')),

    request_id           BIGINT REFERENCES requests(id),     -- NULL only for imported history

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

    -- live records must be complete; incomplete imported history must be flagged, never back-filled

    CHECK (data_quality = 'NEEDS_REVIEW'

           OR (request_id IS NOT NULL AND approved_at IS NOT NULL AND approved_by_id IS NOT NULL))

);



-- ---------------------------------------------------------------------

-- 6. Incentives: Super Admin caps, Branch Admin rates, ledger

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



-- One row per application, written when the final-payment request is fully approved.

-- "Possible" and "Waiting for approval" are calculated on read, not stored.

CREATE TABLE incentive_ledger (
    id                     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    application_id         BIGINT NOT NULL REFERENCES applications(id),
    owner_user_id          BIGINT NOT NULL REFERENCES users(id),     -- referrer recorded at final approval; never changes
    qualifying_request_id  BIGINT NOT NULL UNIQUE REFERENCES requests(id),
    rate_id                BIGINT REFERENCES branch_incentive_rates(id),
    cap_id                 BIGINT REFERENCES incentive_caps(id),
    branch_rate_amount     NUMERIC(12,2),                            -- branch rate snapshot
    cap_amount             NUMERIC(12,2),                            -- cap snapshot
    amount                 NUMERIC(12,2),                            -- snapshot LEAST(rate, cap); NULL when not configured
    status                 TEXT NOT NULL CHECK (status IN ('EARNED','NOT_CONFIGURED','LOST')),
    qualified_at           TIMESTAMPTZ NOT NULL,
    lost_at                TIMESTAMPTZ,
    lost_by_request_id     BIGINT REFERENCES requests(id),
    resolved_at            TIMESTAMPTZ,
    resolved_by_id         BIGINT REFERENCES users(id),
    CHECK ((amount IS NULL) = (rate_id IS NULL)),
    CHECK (status <> 'EARNED' OR amount IS NOT NULL),
    CHECK (status <> 'NOT_CONFIGURED' OR amount IS NULL),
    CHECK ((status = 'LOST') = (lost_at IS NOT NULL AND lost_by_request_id IS NOT NULL)),
    CHECK (amount IS NULL OR branch_rate_amount IS NULL OR cap_amount IS NULL OR amount = LEAST(branch_rate_amount, cap_amount))
);

ALTER TABLE incentive_ledger ADD CONSTRAINT incentive_ledger_application_id_key UNIQUE (application_id);

CREATE INDEX ix_ledger_owner_status ON incentive_ledger (owner_user_id, status);



-- ---------------------------------------------------------------------

-- 7. Targets, notifications, audit

-- ---------------------------------------------------------------------

CREATE TABLE branch_targets (                       -- set by Super Admin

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



CREATE TABLE team_targets (                         -- set by Branch Admin

    id                         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    team_id                    BIGINT NOT NULL REFERENCES teams(id),

    period_month               DATE NOT NULL CHECK (extract(day FROM period_month) = 1),

    target_applications        INT CHECK (target_applications >= 0),

    target_final_enrollments   INT CHECK (target_final_enrollments >= 0),

    set_by                     BIGINT NOT NULL REFERENCES users(id),

    created_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),

    UNIQUE (team_id, period_month)

);



CREATE TABLE notifications (                        -- always addressed to one user; no role broadcasts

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

    actor_user_id  BIGINT REFERENCES users(id),          -- NULL only for system/migration actions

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

-- 8. Database-enforced rules (triggers)

-- =====================================================================



-- 8.1 Decision guard: open request, correct step order, no self-approval,

--     active reviewer. Team/role scope is checked in the service layer.

CREATE FUNCTION trg_request_decision_guard() RETURNS trigger LANGUAGE plpgsql AS $$

DECLARE r requests%ROWTYPE; a applications%ROWTYPE; approved_steps INT; reviewer_active BOOLEAN;

BEGIN

  SELECT * INTO r FROM requests WHERE id = NEW.request_id FOR UPDATE;

  SELECT * INTO a FROM applications WHERE id = r.application_id;

  IF r.status NOT IN ('PENDING','PARTIALLY_APPROVED') THEN

    RAISE EXCEPTION 'Request % is already closed (%)', r.request_no, r.status USING ERRCODE = 'check_violation';

  END IF;

  SELECT count(*) INTO approved_steps FROM request_decisions WHERE request_id = r.id AND decision = 'APPROVED';

  IF NEW.step_no <> approved_steps + 1 OR NEW.step_no > r.required_steps THEN

    RAISE EXCEPTION 'Step % is not the next step for request %', NEW.step_no, r.request_no USING ERRCODE = 'check_violation';

  END IF;

  IF NEW.decided_by_id IN (r.submitted_by_id, a.created_by_id, a.assigned_referrer_id) THEN

    RAISE EXCEPTION 'Self-approval is not allowed' USING ERRCODE = 'check_violation';

  END IF;

  SELECT active INTO reviewer_active FROM users WHERE id = NEW.decided_by_id;

  IF NOT reviewer_active THEN

    RAISE EXCEPTION 'Inactive users cannot decide requests' USING ERRCODE = 'check_violation';

  END IF;

  RETURN NEW;

END $$;

CREATE TRIGGER request_decision_guard BEFORE INSERT ON request_decisions

  FOR EACH ROW EXECUTE FUNCTION trg_request_decision_guard();



-- 8.2 Move the request's status forward after each decision.

CREATE FUNCTION trg_request_decision_apply() RETURNS trigger LANGUAGE plpgsql AS $$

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



-- Decisions are permanent.

CREATE FUNCTION trg_forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$

BEGIN

  RAISE EXCEPTION '% rows cannot be updated or deleted', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';

END $$;

CREATE TRIGGER request_decisions_immutable BEFORE UPDATE OR DELETE ON request_decisions

  FOR EACH ROW EXECUTE FUNCTION trg_forbid_change();



-- 8.3 Final-payment stage updates need two steps (TL, then assigned Manager);

--     every other stage update needs exactly one.

CREATE FUNCTION trg_stage_update_steps() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  final_payment BOOLEAN;
  steps SMALLINT;
  referrer_role TEXT;
BEGIN
  SELECT is_final_payment INTO final_payment FROM workflow_stages WHERE id = NEW.target_stage_id;
  SELECT r.required_steps, u.role_code INTO steps, referrer_role
    FROM requests r
    JOIN applications a ON a.id = r.application_id
    JOIN users u ON u.id = a.assigned_referrer_id
   WHERE r.id = NEW.request_id;

  IF final_payment AND NEW.marks_not_applicable THEN
    RAISE EXCEPTION 'The final-payment stage cannot be marked Not Applicable' USING ERRCODE = 'check_violation';
  END IF;

  IF final_payment THEN
    IF referrer_role = 'TEAM_LEADER' THEN
      IF steps <> 1 THEN
        RAISE EXCEPTION 'Wrong number of approval steps for TL final payment (needs 1, got %)', steps USING ERRCODE = 'check_violation';
      END IF;
    ELSE
      IF steps <> 2 THEN
        RAISE EXCEPTION 'Wrong number of approval steps for this stage (final payment needs 2, others 1)' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  ELSE
    IF steps <> 1 THEN
      RAISE EXCEPTION 'Non-final stage updates require 1 approval step' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END $$;
CREATE TRIGGER stage_update_steps BEFORE INSERT ON stage_update_details
  FOR EACH ROW EXECUTE FUNCTION trg_stage_update_steps();



-- 8.4 Branch rate must not exceed the cap in force on its start date.

CREATE FUNCTION trg_rate_within_cap() RETURNS trigger LANGUAGE plpgsql AS $$

DECLARE cap NUMERIC(12,2);

BEGIN

  SELECT max_amount INTO cap FROM incentive_caps

   WHERE college_id = NEW.college_id

     AND daterange(effective_from, effective_to, '[)') @> NEW.effective_from;

  IF cap IS NULL THEN

    RAISE EXCEPTION 'No incentive cap set for this college on %', NEW.effective_from USING ERRCODE = 'check_violation';

  END IF;

  IF NEW.amount > cap THEN

    RAISE EXCEPTION 'Rate % exceeds the cap %', NEW.amount, cap USING ERRCODE = 'check_violation';

  END IF;

  RETURN NEW;

END $$;

CREATE TRIGGER rate_within_cap BEFORE INSERT OR UPDATE ON branch_incentive_rates

  FOR EACH ROW EXECUTE FUNCTION trg_rate_within_cap();



-- 8.5 Ledger: ownership, amount and qualification are fixed once written;

--     the only allowed change is EARNED/NOT_CONFIGURED -> LOST.

CREATE FUNCTION trg_ledger_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Incentive ledger rows cannot be deleted' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Immutability of core identifiers
  IF NEW.owner_user_id <> OLD.owner_user_id
     OR NEW.application_id <> OLD.application_id
     OR NEW.qualifying_request_id <> OLD.qualifying_request_id
     OR NEW.qualified_at <> OLD.qualified_at THEN
    RAISE EXCEPTION 'Incentive ownership and amount are permanent' USING ERRCODE = 'check_violation';
  END IF;

  -- Immutability of amount and rate once written
  IF NEW.amount IS DISTINCT FROM OLD.amount OR NEW.rate_id IS DISTINCT FROM OLD.rate_id THEN
    RAISE EXCEPTION 'Incentive ownership and amount are permanent' USING ERRCODE = 'check_violation';
  END IF;

  -- Only allowed status transition otherwise is to LOST
  IF OLD.status = 'LOST' OR NEW.status <> 'LOST' THEN
    RAISE EXCEPTION 'Only a change to LOST is allowed' USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END $$;
CREATE TRIGGER ledger_guard BEFORE UPDATE OR DELETE ON incentive_ledger
  FOR EACH ROW EXECUTE FUNCTION trg_ledger_guard();



-- 8.6 Audit log is append-only (also REVOKE UPDATE, DELETE, TRUNCATE from the app role).

CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs

  FOR EACH ROW EXECUTE FUNCTION trg_forbid_change();

CREATE FUNCTION trg_forbid_truncate() RETURNS trigger LANGUAGE plpgsql AS $$

BEGIN RAISE EXCEPTION 'audit_logs cannot be truncated' USING ERRCODE = 'insufficient_privilege'; END $$;

CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON audit_logs

  FOR EACH STATEMENT EXECUTE FUNCTION trg_forbid_truncate();



-- 8.7 Stage events are permanent history.

CREATE TRIGGER stage_events_immutable BEFORE UPDATE OR DELETE ON stage_events

  FOR EACH ROW EXECUTE FUNCTION trg_forbid_change();



-- 8.8 Applications are never deleted (rule 5).

CREATE FUNCTION trg_forbid_delete() RETURNS trigger LANGUAGE plpgsql AS $$

BEGIN RAISE EXCEPTION '% rows cannot be deleted', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege'; END $$;

CREATE TRIGGER applications_no_delete BEFORE DELETE ON applications FOR EACH ROW EXECUTE FUNCTION trg_forbid_delete();

CREATE TRIGGER requests_no_delete     BEFORE DELETE ON requests     FOR EACH ROW EXECUTE FUNCTION trg_forbid_delete();

CREATE TRIGGER students_no_delete     BEFORE DELETE ON students     FOR EACH ROW EXECUTE FUNCTION trg_forbid_delete();



-- Production role grants (example; the migration owner role is separate):

-- REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs, request_decisions, stage_events FROM app_user;

-- REVOKE DELETE, TRUNCATE ON applications, requests, students, incentive_ledger FROM app_user;
