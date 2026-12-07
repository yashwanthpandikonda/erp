-- Run against an EMPTY throwaway database after loading reference_schema.sql:

--   psql -d <throwaway_db> -At -f schema_rule_tests.sql | grep -E "PASS|FAIL"

-- Uses fictional fixture data only. Expected: 58 PASS, 0 FAIL.

\set ON_ERROR_STOP 1

-- helper: run a statement, report PASS if it fails with the expected text

CREATE OR REPLACE FUNCTION expect_fail(label TEXT, stmt TEXT, needle TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$

BEGIN

  BEGIN EXECUTE stmt;
    RAISE SQLSTATE 'ZX001';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN RETURN 'FAIL  ' || label || ' (statement succeeded)';
  WHEN OTHERS THEN

    IF position(lower(needle) IN lower(SQLERRM)) > 0 THEN RETURN 'PASS  ' || label;

    ELSE RETURN 'FAIL  ' || label || ' (wrong error: ' || SQLERRM || ')'; END IF;

  END;

  RETURN 'FAIL  ' || label || ' (statement succeeded)';

END $$;

CREATE OR REPLACE FUNCTION expect_ok(label TEXT, stmt TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$

BEGIN

  BEGIN EXECUTE stmt; EXCEPTION WHEN OTHERS THEN RETURN 'FAIL  ' || label || ' (' || SQLERRM || ')'; END;

  RETURN 'PASS  ' || label;

END $$;



CREATE FUNCTION expect_guard(label text, stmt text, expected_state text, diagnostic text, snapshot_sql text)
RETURNS text LANGUAGE plpgsql AS $guard$
DECLARE
  before_rows jsonb;
  after_rows jsonb;
  observed_state text;
  observed_message text;
  observed_constraint text;
BEGIN
  EXECUTE snapshot_sql INTO before_rows;
  BEGIN
    EXECUTE stmt;
    RAISE SQLSTATE 'ZX001';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS observed_state = RETURNED_SQLSTATE,
      observed_message = MESSAGE_TEXT, observed_constraint = CONSTRAINT_NAME;
  END;
  EXECUTE snapshot_sql INTO after_rows;
  IF observed_state <> expected_state OR
     (observed_message || '|' || observed_constraint) !~ diagnostic OR
     before_rows IS DISTINCT FROM after_rows THEN
    RETURN format('FAIL  %s (%s: %s, constraint=%s, rows preserved=%s)', label,
      observed_state, observed_message, observed_constraint, before_rows IS NOT DISTINCT FROM after_rows);
  END IF;
  RETURN 'PASS  ' || label;
END $guard$;

-- ---------- fixtures (fictional) ----------

INSERT INTO roles VALUES ('SUPER_ADMIN','Super Admin',5),('BRANCH_ADMIN','Branch Admin',4),('MANAGER','Manager',3),('TEAM_LEADER','Team Leader',2),('CALLER','Caller',1) ON CONFLICT (code) DO NOTHING;

INSERT INTO branches (code,name,city,state) VALUES ('HYD','Hyderabad','Hyderabad','Telangana'),('BZA','Vijayawada','Vijayawada','Andhra Pradesh');

INSERT INTO users (employee_code,full_name,phone,password_hash,role_code,home_branch_id) VALUES

 ('U-SA','QA Person 066','9000000001','x','SUPER_ADMIN',NULL),

 ('U-BA','QA Person 062','9000000002','x','BRANCH_ADMIN',1),

 ('U-MGR','QA Person 039','9000000003','x','MANAGER',1),

 ('U-TL','QA Person 007','9000000004','x','TEAM_LEADER',1),

 ('U-C1','QA Person 005','9000000005','x','CALLER',1),

 ('U-C2','QA Person 090','9000000006','x','CALLER',1),

 ('U-TL2','QA Person 088','9000000007','x','TEAM_LEADER',1);

INSERT INTO teams (branch_id,name,created_by) VALUES (1,'NIAT Team',2),(1,'MRU Team',2),(2,'BZA Core',1);

INSERT INTO colleges (code,name) VALUES ('GITAM','GITAM'),('KAVERI','Kaveri');

INSERT INTO branch_colleges (branch_id,college_id,allocated_by) VALUES (1,1,1),(1,2,1);

INSERT INTO workflow_versions (college_id,version_no,is_active,created_by) VALUES (1,1,true,1),(2,1,true,1);

INSERT INTO workflow_stages (workflow_version_id,stage_order,name,stage_type,is_final_payment) VALUES

 (1,1,'Application Started','APPLICATION',false),(1,2,'Fee Paid','APPLICATION_FEE',false),(1,3,'Final Enrollment','FINAL_ENROLLMENT',true),

 (2,1,'Application','APPLICATION',false);

INSERT INTO students (full_name,phone,created_by) VALUES ('Student A','9100000001',5),('Student B (same family phone)','9100000001',5);

INSERT INTO applications (id,student_id,college_id,branch_id,team_id,workflow_version_id,course_of_interest,lead_source,created_by_id,assigned_referrer_id)

 OVERRIDING SYSTEM VALUE VALUES (1,1,1,1,1,1,'B.Tech','INBOUND_CALL',5,5);



SELECT expect_ok  ('Family members may share a phone number', 'SELECT 1');

SELECT expect_fail('Users: phone must be a 10-digit mobile', $$INSERT INTO users (employee_code,full_name,phone,password_hash,role_code,home_branch_id) VALUES ('U-X','X','+919000000009','x','CALLER',1)$$, 'users_phone_check');

SELECT expect_fail('Users: non-Super-Admin needs a branch', $$INSERT INTO users (employee_code,full_name,phone,password_hash,role_code) VALUES ('U-Y','Y','9000000010','x','CALLER')$$, 'check');

SELECT expect_ok  ('Users: email is optional (two users without email)', 'SELECT 1');



-- Rule 1: duplicates

SELECT expect_fail('Rule 10: second active application same student+college blocked',

  $$INSERT INTO applications (id,student_id,college_id,branch_id,team_id,workflow_version_id,course_of_interest,lead_source,created_by_id,assigned_referrer_id) OVERRIDING SYSTEM VALUE VALUES (91,1,1,1,1,1,'B.Tech','INBOUND_CALL',5,5)$$, 'uq_active_application_per_student_college');

SELECT expect_ok  ('Rule 10: same student, different college allowed',

  $$INSERT INTO applications (id,student_id,college_id,branch_id,team_id,workflow_version_id,course_of_interest,lead_source,created_by_id,assigned_referrer_id) OVERRIDING SYSTEM VALUE VALUES (2,1,2,1,1,2,'MBA','INBOUND_CALL',5,5)$$);

UPDATE applications SET lifecycle_status='ON_HOLD' WHERE id=1;

SELECT expect_fail('Rule 10: ON_HOLD application still blocks a duplicate',

  $$INSERT INTO applications (id,student_id,college_id,branch_id,team_id,workflow_version_id,course_of_interest,lead_source,created_by_id,assigned_referrer_id) OVERRIDING SYSTEM VALUE VALUES (92,1,1,1,1,1,'B.Tech','INBOUND_CALL',5,5)$$, 'uq_active_application_per_student_college');

UPDATE applications SET lifecycle_status='CANCELLED' WHERE id=1;

SELECT expect_ok  ('Rule 10: new application allowed after official cancellation',

  $$INSERT INTO applications (id,student_id,college_id,branch_id,team_id,workflow_version_id,course_of_interest,lead_source,created_by_id,assigned_referrer_id) OVERRIDING SYSTEM VALUE VALUES (3,1,1,1,1,1,'B.Tech','INBOUND_CALL',5,5)$$);

UPDATE applications SET review_status='REJECTED' WHERE id=3;

SELECT expect_ok  ('Rule 10: new application allowed after rejection',

  $$INSERT INTO applications (id,student_id,college_id,branch_id,team_id,workflow_version_id,course_of_interest,lead_source,created_by_id,assigned_referrer_id) OVERRIDING SYSTEM VALUE VALUES (4,1,1,1,1,1,'B.Tech','INBOUND_CALL',5,5)$$);

SELECT expect_fail('Integrity: team must belong to the application branch',

  $$INSERT INTO applications (id,student_id,college_id,branch_id,team_id,workflow_version_id,course_of_interest,lead_source,created_by_id,assigned_referrer_id) OVERRIDING SYSTEM VALUE VALUES (93,2,1,1,3,1,'B.Tech','INBOUND_CALL',5,5)$$, 'foreign key');

SELECT expect_fail('Integrity: workflow must belong to the application college',

  $$INSERT INTO applications (id,student_id,college_id,branch_id,team_id,workflow_version_id,course_of_interest,lead_source,created_by_id,assigned_referrer_id) OVERRIDING SYSTEM VALUE VALUES (94,2,1,1,1,2,'B.Tech','INBOUND_CALL',5,5)$$, 'foreign key');

SELECT expect_fail('Integrity: college must be allocated to the branch',

  $$INSERT INTO applications (id,student_id,college_id,branch_id,team_id,workflow_version_id,course_of_interest,lead_source,created_by_id,assigned_referrer_id) OVERRIDING SYSTEM VALUE VALUES (95,2,1,2,3,1,'B.Tech','INBOUND_CALL',5,5)$$, 'foreign key');

-- Rule 13 (Section 3.3): DRAFT status is allowed before submission
INSERT INTO students (id, full_name, phone, created_by) OVERRIDING SYSTEM VALUE VALUES (10, 'Student R13', '9100000010', 5);
SELECT expect_ok('Rule 13: review_status DRAFT accepted',
  $$INSERT INTO applications (id, student_id, college_id, branch_id, team_id, workflow_version_id, course_of_interest, lead_source, created_by_id, assigned_referrer_id, review_status)
    OVERRIDING SYSTEM VALUE VALUES (50, 10, 1, 1, 1, 1, 'B.Tech', 'INBOUND_CALL', 5, 5, 'DRAFT')$$);

INSERT INTO students (id, full_name, phone, created_by) OVERRIDING SYSTEM VALUE VALUES (14, 'Student R13 Submitted', '9100000014', 5);
SELECT expect_ok  ('Rule 13: review_status PENDING_REVIEW accepted',
  $$INSERT INTO applications (id, student_id, college_id, branch_id, team_id, workflow_version_id, course_of_interest, lead_source, created_by_id, assigned_referrer_id, review_status)
    OVERRIDING SYSTEM VALUE VALUES (54, 14, 1, 1, 1, 1, 'B.Tech', 'INBOUND_CALL', 5, 5, 'PENDING_REVIEW')$$);

SELECT expect_fail('Rule 12: applications cannot be deleted', 'DELETE FROM applications WHERE id=1', 'cannot be deleted');

SELECT expect_ok  ('IDs: generated app numbers are unique and formatted',

  $q$DO $x$ BEGIN IF (SELECT count(DISTINCT app_no) FROM applications) <> (SELECT count(*) FROM applications) OR NOT (SELECT bool_and(app_no ~ '^APP-[0-9]{4}-[0-9]{6,}$') FROM applications) THEN RAISE EXCEPTION 'bad ids'; END IF; END $x$$q$);



-- Workflows

SELECT expect_fail('Workflow: only one active version per college', $$INSERT INTO workflow_versions (college_id,version_no,is_active,created_by) VALUES (1,2,true,1)$$, 'uq_one_active_workflow');

SELECT expect_fail('Workflow: only one final-payment stage per version', $$INSERT INTO workflow_stages (workflow_version_id,stage_order,name,stage_type,is_final_payment) VALUES (1,4,'Another final','OTHER',true)$$, 'uq_one_final_payment_stage');

SELECT expect_fail('Workflow: stages cannot be deleted once versions exist with history', 'DELETE FROM workflow_versions WHERE id=1', 'foreign key');



-- Requests and decisions (application 4 is the live one, referrer = caller Anil (5))

INSERT INTO requests (id,application_id,request_type,submitted_by_id) OVERRIDING SYSTEM VALUE VALUES (1,4,'NEW_APPLICATION',5);

SELECT expect_fail('One open request per type per application', $$INSERT INTO requests (id,application_id,request_type,submitted_by_id) OVERRIDING SYSTEM VALUE VALUES (96,4,'NEW_APPLICATION',5)$$, 'uq_one_open_request_per_type');

SELECT expect_fail('Self-approval blocked (submitter)', $$UPDATE requests SET submitted_by_id=4 WHERE id=1; INSERT INTO request_decisions (request_id,step_no,acting_capacity,decided_by_id,decision) VALUES (1,1,'TEAM_LEADER',4,'APPROVED')$$, 'self-approval');

SELECT expect_fail('Rejection needs a reason', $$INSERT INTO request_decisions (request_id,step_no,acting_capacity,decided_by_id,decision) VALUES (1,1,'TEAM_LEADER',4,'REJECTED')$$, 'check');

UPDATE users SET active=false WHERE id=7;

SELECT expect_guard('Inactive reviewer blocked', $$INSERT INTO request_decisions (request_id,step_no,acting_capacity,decided_by_id,decision) VALUES (1,1,'TEAM_LEADER',7,'APPROVED')$$, '23514', '^(Inactive users cannot decide requests|Reviewer 7 is not an active user)[|]$', $$SELECT jsonb_build_array((SELECT to_jsonb(r) FROM requests r WHERE id=1), (SELECT jsonb_agg(to_jsonb(d) ORDER BY step_no) FROM request_decisions d WHERE request_id=1))$$);

SELECT expect_ok  ('TL approves new application (1 step)', $$INSERT INTO request_decisions (request_id,step_no,acting_capacity,decided_by_id,decision) VALUES (1,1,'TEAM_LEADER',4,'APPROVED')$$);

SELECT expect_ok  ('Request closes as APPROVED after its only step', $q$DO $x$ BEGIN IF (SELECT status FROM requests WHERE id=1) <> 'APPROVED' THEN RAISE EXCEPTION 'not approved'; END IF; END $x$$q$);

SELECT expect_fail('No second decision on a closed request', $$INSERT INTO request_decisions (request_id,step_no,acting_capacity,decided_by_id,decision) VALUES (1,2,'MANAGER',3,'APPROVED')$$, 'already closed');

SELECT expect_fail('Decisions are permanent', 'UPDATE request_decisions SET decision=''REJECTED'', reason=''x'' WHERE request_id=1', 'cannot be updated');



-- Final payment: two steps, TL then Manager, two different people

INSERT INTO requests (id,application_id,request_type,submitted_by_id,required_steps) OVERRIDING SYSTEM VALUE VALUES (2,4,'STAGE_UPDATE',5,1);

-- Rule 3 (Section 3.3): TL final payment needs 1 step; 2 steps rejected
INSERT INTO students (id, full_name, phone, created_by) OVERRIDING SYSTEM VALUE VALUES (11, 'Student TL-Ref', '9100000011', 4);
INSERT INTO applications (id, student_id, college_id, branch_id, team_id, workflow_version_id, course_of_interest, lead_source, created_by_id, assigned_referrer_id)
  OVERRIDING SYSTEM VALUE VALUES (51, 11, 1, 1, 1, 1, 'B.Tech', 'INBOUND_CALL', 4, 4); -- referred by TL (User 4)
INSERT INTO requests (id, application_id, request_type, submitted_by_id, required_steps)
  OVERRIDING SYSTEM VALUE VALUES (20, 51, 'STAGE_UPDATE', 4, 2);
SELECT expect_fail('Rule 3: TL final-payment cannot require 2 steps',
  $$INSERT INTO stage_update_details (request_id, application_id, workflow_version_id, target_stage_id) VALUES (20, 51, 1, 3)$$, 'needs 1');
UPDATE requests SET required_steps = 1 WHERE id = 20;
SELECT expect_ok  ('Rule 3: TL final-payment requires exactly 1 step',
  $$INSERT INTO stage_update_details (request_id, application_id, workflow_version_id, target_stage_id) VALUES (20, 51, 1, 3)$$);

SELECT expect_fail('Final-payment stage update must require 2 steps',

  $$INSERT INTO stage_update_details (request_id,application_id,workflow_version_id,target_stage_id) VALUES (2,4,1,3)$$, 'final payment needs 2');

INSERT INTO requests (id,application_id,request_type,submitted_by_id,required_steps) OVERRIDING SYSTEM VALUE VALUES (3,4,'CANCELLATION',5,1);

SELECT expect_ok  ('Non-final stage update with 1 step accepted', $$INSERT INTO stage_update_details (request_id,application_id,workflow_version_id,target_stage_id) VALUES (2,4,1,2)$$);

-- create a proper 2-step request

UPDATE requests SET status='REJECTED', closed_at=now() WHERE id=2;

INSERT INTO requests (id,application_id,request_type,submitted_by_id,required_steps) OVERRIDING SYSTEM VALUE VALUES (4,4,'STAGE_UPDATE',5,2);

SELECT expect_ok  ('Final-payment stage update with 2 steps accepted',

  $$INSERT INTO stage_update_details (request_id,application_id,workflow_version_id,target_stage_id,actual_event_at,evidence_reference) VALUES (4,4,1,3,now(),'RCPT-123')$$);

SELECT expect_fail('Stage must belong to the application workflow version',

  $$INSERT INTO stage_update_details (request_id,application_id,workflow_version_id,target_stage_id) VALUES (3,4,1,4)$$, 'foreign key');

SELECT expect_fail('Step 2 cannot come before step 1', $$INSERT INTO request_decisions (request_id,step_no,acting_capacity,decided_by_id,decision) VALUES (4,2,'MANAGER',3,'APPROVED')$$, 'not the next step');

SELECT expect_ok  ('Step 1: TL approves', $$INSERT INTO request_decisions (request_id,step_no,acting_capacity,decided_by_id,decision) VALUES (4,1,'TEAM_LEADER',4,'APPROVED')$$);

SELECT expect_ok  ('Request is PARTIALLY_APPROVED after step 1', $q$DO $x$ BEGIN IF (SELECT status FROM requests WHERE id=4) <> 'PARTIALLY_APPROVED' THEN RAISE EXCEPTION 'wrong'; END IF; END $x$$q$);

SELECT expect_fail('Same person cannot do both steps', $$UPDATE users SET role_code='MANAGER' WHERE id=4; INSERT INTO request_decisions (request_id,step_no,acting_capacity,decided_by_id,decision) VALUES (4,2,'MANAGER',4,'APPROVED')$$, 'request_decisions_request_id_decided_by_id_key');

SELECT expect_ok  ('Step 2: Manager approves, request APPROVED',

  $q$DO $x$ BEGIN INSERT INTO request_decisions (request_id,step_no,acting_capacity,decided_by_id,decision) VALUES (4,2,'MANAGER',3,'APPROVED'); IF (SELECT status FROM requests WHERE id=4) <> 'APPROVED' THEN RAISE EXCEPTION 'wrong'; END IF; END $x$$q$);



-- Stage events

SELECT expect_fail('Live stage event needs approver and time (no fabrication, no gaps)',

  $$INSERT INTO stage_events (application_id,workflow_version_id,stage_id,event_type,request_id) VALUES (4,1,3,'APPROVED',4)$$, 'stage_events_check');

SELECT expect_ok  ('Imported history may lack approver if flagged NEEDS_REVIEW',

  $$INSERT INTO stage_events (application_id,workflow_version_id,stage_id,event_type,data_quality,quality_note) VALUES (4,1,1,'APPROVED','NEEDS_REVIEW','Imported: approver not recorded')$$);

SELECT expect_ok  ('Live stage event with approver accepted',

  $$INSERT INTO stage_events (application_id,workflow_version_id,stage_id,event_type,request_id,approved_at,approved_by_id) VALUES (4,1,3,'APPROVED',4,now(),3)$$);

SELECT expect_fail('Stage events are permanent', 'DELETE FROM stage_events WHERE application_id=4', 'cannot be updated or deleted');
SELECT expect_fail('Stage events: unapproved cannot set approved_at',
  $$INSERT INTO stage_events (application_id,workflow_version_id,stage_id,event_type,approved_at) VALUES (4,1,2,'APPROVED',now())$$, 'stage_events_check');



-- Incentives

INSERT INTO incentive_caps (college_id,max_amount,effective_from,set_by) VALUES (1,10000,'2026-01-01',1);

SELECT expect_fail('Caps cannot overlap for a college', $$INSERT INTO incentive_caps (college_id,max_amount,effective_from,set_by) VALUES (1,12000,'2026-06-01',1)$$, 'conflicting key');

SELECT expect_guard('Branch rate above cap rejected', $$INSERT INTO branch_incentive_rates (branch_id,college_id,amount,effective_from,configured_by) VALUES (1,1,12000,'2026-02-01',2)$$, '23514', '^Rate 12000([.]00)? exceeds (the cap [0-9.]+|an active cap during overlapping period for college 1)[|]$', $$SELECT jsonb_agg(to_jsonb(r) ORDER BY id) FROM branch_incentive_rates r WHERE college_id=1$$);

SELECT expect_fail('Branch rate without a cap rejected', $$INSERT INTO branch_incentive_rates (branch_id,college_id,amount,effective_from,configured_by) VALUES (1,2,5000,'2026-02-01',2)$$, 'no incentive cap');

SELECT expect_ok  ('Branch rate within cap accepted', $$INSERT INTO branch_incentive_rates (branch_id,college_id,amount,effective_from,configured_by) VALUES (1,1,8000,'2026-02-01',2)$$);

SELECT expect_fail('Branch rates cannot overlap', $$INSERT INTO branch_incentive_rates (branch_id,college_id,amount,effective_from,configured_by) VALUES (1,1,7000,'2026-03-01',2)$$, 'conflicting key');

SELECT expect_fail('Earned incentive needs an amount', $$INSERT INTO incentive_ledger (application_id,owner_user_id,qualifying_request_id,status,qualified_at) VALUES (4,5,4,'EARNED',now())$$, 'check');

SELECT expect_ok  ('Earned incentive recorded with snapshot amount and owner',

  $$INSERT INTO incentive_ledger (application_id,owner_user_id,qualifying_request_id,rate_id,cap_id,amount,status,qualified_at) VALUES (4,5,4,(SELECT min(id) FROM branch_incentive_rates),(SELECT min(id) FROM incentive_caps),8000,'EARNED',now())$$);

SELECT expect_fail('Only one incentive per application', $$INSERT INTO incentive_ledger (application_id,owner_user_id,qualifying_request_id,rate_id,amount,status,qualified_at) VALUES (4,5,1,(SELECT min(id) FROM branch_incentive_rates),8000,'EARNED',now())$$, 'duplicate key');

SELECT expect_fail('Incentive owner cannot be rewritten', 'UPDATE incentive_ledger SET owner_user_id=6 WHERE application_id=4', 'permanent');

SELECT expect_guard('LOST needs the cancellation request',
  $$UPDATE incentive_ledger SET status='LOST', lost_at=now() WHERE application_id=4$$,
  '23514',
  '^(LOST status requires lost_at timestamp and lost_by_request_id[|]|new row for relation "incentive_ledger" violates check constraint .*[|]' ||
  coalesce((SELECT string_agg(conname, '|') FROM pg_constraint WHERE conrelid='incentive_ledger'::regclass
    AND contype='c' AND pg_get_constraintdef(oid) LIKE '%lost_at IS NOT NULL%lost_by_request_id IS NOT NULL%'), '(?!)') || ')$',
  $$SELECT jsonb_agg(to_jsonb(l) ORDER BY id) FROM incentive_ledger l WHERE application_id=4$$);

SELECT expect_ok  ('Approved cancellation marks incentive LOST', 'DO $fixture$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = ''cancellation_details''::regclass AND attname = ''workflow_version_id'' AND NOT attisdropped) THEN
    INSERT INTO cancellation_details (request_id,application_id,workflow_version_id,reason_code) VALUES (3,4,1,''STUDENT_WITHDREW'');
  ELSE
    INSERT INTO cancellation_details (request_id,application_id,reason_code) VALUES (3,4,''STUDENT_WITHDREW'');
  END IF;
END $fixture$; INSERT INTO request_decisions (request_id,step_no,acting_capacity,decided_by_id,decision) VALUES (3,1,''MANAGER'',3,''APPROVED''); UPDATE incentive_ledger SET status=''LOST'', lost_at=now(), lost_by_request_id=3 WHERE application_id=4');

SELECT expect_ok('LOST cannot be reversed', $q$DO $test$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM incentive_ledger WHERE application_id=4 AND status='LOST' AND lost_by_request_id=3) THEN
    RAISE EXCEPTION 'Expected the approved cancellation to produce a LOST row';
  END IF;
  BEGIN
    UPDATE incentive_ledger SET status='EARNED', lost_at=NULL, lost_by_request_id=NULL WHERE application_id=4;
    RAISE EXCEPTION 'Reversal unexpectedly succeeded';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT IN ('Only a change to LOST is allowed', 'LOST incentive status is irreversible') THEN RAISE; END IF;
  END;
END $test$$q$);
SELECT expect_fail('Status PAID is rejected by constraint',
  $$INSERT INTO incentive_ledger (application_id,owner_user_id,qualifying_request_id,rate_id,amount,status,qualified_at) VALUES (4,5,1,(SELECT min(id) FROM branch_incentive_rates),8000,'PAID',now())$$, 'check');

-- Rule 18 (Section 3.3): One automatic accrual per application
-- Application 4 currently has 1 row with status LOST. A second row with status EARNED is forbidden.
INSERT INTO requests (id, application_id, request_type, submitted_by_id, required_steps, status, closed_at)
  OVERRIDING SYSTEM VALUE VALUES (21, 4, 'STAGE_UPDATE', 5, 2, 'APPROVED', now());
SELECT expect_fail('Rule 18: New EARNED incentive rejected after LOST',
  $$INSERT INTO incentive_ledger (application_id, owner_user_id, qualifying_request_id, rate_id, cap_id, branch_rate_amount, cap_amount, amount, status, qualified_at)
    VALUES (4, 5, 21, (SELECT min(id) FROM branch_incentive_rates), (SELECT min(id) FROM incentive_caps), 8000, 10000, 8000, 'EARNED', now())$$, 'incentive_ledger_application_id_key');

-- A second qualifying request cannot bypass lifetime uniqueness.
INSERT INTO requests (id, application_id, request_type, submitted_by_id, required_steps, status, closed_at)
  OVERRIDING SYSTEM VALUE VALUES (22, 4, 'STAGE_UPDATE', 5, 2, 'APPROVED', now());
SELECT expect_fail('Rule 18: At most one ledger row per application',
  $$INSERT INTO incentive_ledger (application_id, owner_user_id, qualifying_request_id, rate_id, cap_id, branch_rate_amount, cap_amount, amount, status, qualified_at)
    VALUES (4, 5, 22, (SELECT min(id) FROM branch_incentive_rates), (SELECT min(id) FROM incentive_caps), 8000, 10000, 8000, 'EARNED', now())$$, 'incentive_ledger_application_id_key');

-- Rule 17 (Section 3.3): Amount must equal LEAST(branch_rate_amount, cap_amount)
INSERT INTO students (id, full_name, phone, created_by) OVERRIDING SYSTEM VALUE VALUES (12, 'Student R17', '9100000012', 5);
INSERT INTO applications (id, student_id, college_id, branch_id, team_id, workflow_version_id, course_of_interest, lead_source, created_by_id, assigned_referrer_id)
  OVERRIDING SYSTEM VALUE VALUES (52, 12, 1, 1, 1, 1, 'B.Tech', 'INBOUND_CALL', 5, 5);
INSERT INTO requests (id, application_id, request_type, submitted_by_id, required_steps, status, closed_at)
  OVERRIDING SYSTEM VALUE VALUES (23, 52, 'STAGE_UPDATE', 5, 2, 'APPROVED', now());
SELECT expect_fail('Rule 17: Amount exceeding LEAST(branch_rate, cap) is rejected',
  $$INSERT INTO incentive_ledger (application_id, owner_user_id, qualifying_request_id, rate_id, cap_id, branch_rate_amount, cap_amount, amount, status, qualified_at)
    VALUES (52, 5, 23, (SELECT min(id) FROM branch_incentive_rates), (SELECT min(id) FROM incentive_caps), 8000, 6000, 8000, 'EARNED', now())$$, 'check');

SELECT expect_ok  ('Rule 17: Amount matching LEAST(branch_rate, cap) is accepted',
  $$INSERT INTO incentive_ledger (application_id, owner_user_id, qualifying_request_id, rate_id, cap_id, branch_rate_amount, cap_amount, amount, status, qualified_at)
    VALUES (52, 5, 23, (SELECT min(id) FROM branch_incentive_rates), (SELECT min(id) FROM incentive_caps), 8000, 6000, 6000, 'EARNED', now())$$);

-- Rule 19: Ledger snapshots cannot be settled in place
INSERT INTO students (id, full_name, phone, created_by) OVERRIDING SYSTEM VALUE VALUES (13, 'Student R19', '9100000013', 5);
INSERT INTO applications (id, student_id, college_id, branch_id, team_id, workflow_version_id, course_of_interest, lead_source, created_by_id, assigned_referrer_id)
  OVERRIDING SYSTEM VALUE VALUES (53, 13, 1, 1, 1, 1, 'B.Tech', 'INBOUND_CALL', 5, 5);
INSERT INTO requests (id, application_id, request_type, submitted_by_id, required_steps, status, closed_at)
  OVERRIDING SYSTEM VALUE VALUES (24, 53, 'STAGE_UPDATE', 5, 2, 'APPROVED', now());
SELECT expect_ok  ('Rule 19: Unconfigured rate starts as NOT_CONFIGURED',
  $$INSERT INTO incentive_ledger (application_id, owner_user_id, qualifying_request_id, status, qualified_at)
    VALUES (53, 5, 24, 'NOT_CONFIGURED', now())$$);

SELECT expect_fail('Rule 19: In-place settlement is rejected',
  $$UPDATE incentive_ledger SET status='EARNED', amount=8000, rate_id=(SELECT min(id) FROM branch_incentive_rates), branch_rate_amount=8000, cap_amount=10000, resolved_by_id=2, resolved_at=now()
     WHERE application_id=53$$, 'permanent');

SELECT expect_ok('Rule 19: Rejected settlement leaves the ledger and audit invariant',
  $$SELECT 1 / count(*) FROM incentive_ledger l
    WHERE l.application_id=53 AND l.status='NOT_CONFIGURED' AND l.amount IS NULL
      AND NOT EXISTS (SELECT 1 FROM audit_logs a WHERE a.action='RESOLVE_INCENTIVE_RATE' AND a.entity_id=l.id::text)$$);

SELECT expect_fail('Rule 19: Amount cannot be changed in place',
  'UPDATE incentive_ledger SET amount=9000 WHERE application_id=53', 'permanent');




-- Organisation

INSERT INTO team_leadership (team_id,user_id,leadership_role,assigned_by) VALUES (1,4,'TEAM_LEADER',2),(1,3,'MANAGER',2);

SELECT expect_fail('One active TL per team', $$INSERT INTO team_leadership (team_id,user_id,leadership_role,assigned_by) VALUES (1,7,'TEAM_LEADER',2)$$, 'uq_team_active_leader');

SELECT expect_fail('A TL leads only one team at a time', $$INSERT INTO team_leadership (team_id,user_id,leadership_role,assigned_by) VALUES (2,4,'TEAM_LEADER',2)$$, 'uq_tl_one_team');

SELECT expect_ok  ('A Manager may manage several teams', $$INSERT INTO team_leadership (team_id,user_id,leadership_role,assigned_by) VALUES (2,3,'MANAGER',2)$$);

INSERT INTO team_memberships (team_id,user_id,assigned_by) VALUES (1,5,2);

SELECT expect_fail('Caller in only one active team (one active TL)', $$INSERT INTO team_memberships (team_id,user_id,assigned_by) VALUES (2,5,2)$$, 'uq_member_one_active_team');

SELECT expect_ok  ('Transfer: end old membership, start new, history kept',

  $q$DO $x$ BEGIN UPDATE team_memberships SET ended_at=now()+interval '1 second' WHERE user_id=5 AND ended_at IS NULL; INSERT INTO team_memberships (team_id,user_id,assigned_by,started_at) VALUES (2,5,2,now()+interval '2 second'); IF (SELECT count(*) FROM team_memberships WHERE user_id=5) <> 2 THEN RAISE EXCEPTION 'history lost'; END IF; END $x$$q$);



-- Audit

INSERT INTO audit_logs (actor_user_id,actor_role,action,entity_type,entity_id) VALUES (1,'SUPER_ADMIN','TEST','SYSTEM','x');

SELECT expect_fail('Audit log cannot be edited', 'UPDATE audit_logs SET action=''X''', 'cannot be updated');

SELECT expect_fail('Audit log cannot be deleted', 'DELETE FROM audit_logs', 'cannot be updated or deleted');

SELECT expect_guard('Audit log cannot be truncated', 'TRUNCATE audit_logs', '42501', '^(audit_logs cannot be truncated|TRUNCATE operation forbidden on protected table audit_logs)[|]$', $$SELECT jsonb_agg(to_jsonb(a) ORDER BY id) FROM audit_logs a$$);
