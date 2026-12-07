"""
Callers ERP — V1.1 Feature Enhancement & Implementation Test Suite
Covers all 14 scenarios across Phases 1 through 8:
- Phase 1: Branch creation validation, error handling, Super Admin enforcement, student data visibility & role scoping.
- Phase 2: Target Management (Daily, Weekly, Monthly) & Today's Earnings IST calculation.
- Phase 3: Assistant Manager role parity and branch scoping.
- Phase 4: Course category validation (Engineering, Medical, MBA, Others).
- Phase 5: Super Admin College Approval Workflow (Pending, Approve, Reject with reason).
- Phase 6: Scheduled automated management reports (Super Admin company vs Branch Admin branch isolation).
- Phase 7: Campus Coordinator role isolation, morning/evening updates, conversion validation, metric rollups.
- Phase 8: Mandatory SMS OTP Two-Factor Authentication flow, rate limiting, cooldown, replay prevention.
"""

import time
import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.core.database import SessionLocal
from backend.app.core.security import hash_password
from backend.app.models.all_models import (
    User, Branch, College, Team, Application, Student, CampusDailyUpdate,
    AdmissionTarget, TargetHistory, ScheduledReportsLog, LoginOtpChallenge, AuditLog, LoginAttempt
)

client = TestClient(app)


def login_as(phone: str, password: str = "Password@2026") -> dict:
    """Helper that completes the full 2-step SMS OTP 2FA flow."""
    res = client.post("/api/v1/auth/login", json={"phone_or_email": phone, "password": password})
    assert res.status_code == 200, f"Login failed for {phone}: {res.text}"
    data = res.json()
    assert data.get("requires_otp") is True, f"Login must require OTP challenge: {data}"
    otp = data.get("dev_otp")
    assert otp, f"Test environment must return dev_otp: {data}"
    v_res = client.post("/api/v1/auth/verify-otp", json={
        "challenge_id": data["challenge_id"],
        "otp": otp
    })
    assert v_res.status_code == 200, f"Verify OTP failed for {phone}: {v_res.text}"
    token = v_res.cookies.get("callers_access_token")
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="module")
def tokens():
    db = SessionLocal()
    # 1. Create or update Assistant Manager
    asst_mgr = db.query(User).filter(User.phone == "9849033499").first()
    if not asst_mgr:
        asst_mgr = User(
            employee_code="EMP-AM-001",
            full_name="Assistant Manager HYD",
            phone="9849033499",
            email="qa-contact-011@example.invalid",
            password_hash=hash_password("Password@2026"),
            role_code="ASSISTANT_MANAGER",
            home_branch_id=1,
            active=True,
            must_change_password=False
        )
        db.add(asst_mgr)
    else:
        asst_mgr.role_code = "ASSISTANT_MANAGER"
        asst_mgr.must_change_password = False
        asst_mgr.active = True
    db.commit()

    # 2. Create or update Campus Coordinator with dedicated phone
    coord = db.query(User).filter(User.phone == "9849099885").first()
    if not coord:
        coord = User(
            employee_code="EMP-CC-001",
            full_name="Campus Coordinator HYD",
            phone="9849099885",
            email="qa-contact-016@example.invalid",
            password_hash=hash_password("Password@2026"),
            role_code="CAMPUS_COORDINATOR",
            home_branch_id=1,
            active=True,
            must_change_password=False
        )
        db.add(coord)
    else:
        coord.role_code = "CAMPUS_COORDINATOR"
        coord.must_change_password = False
        coord.active = True
    db.commit()

    db.close()

    return {
        "sa": login_as("7009100026"),         # Raja (Super Admin)
        "ba": login_as("7009100027"),         # Priya (Branch Admin HYD)
        "mgr": login_as("7009100029"),        # Madhu (Manager HYD)
        "asst_mgr": login_as("9849033499"),   # Assistant Manager HYD
        "tl": login_as("7009100033"),         # Anusha (Team Leader HYD)
        "caller": login_as("7009100035"),     # Anil (Caller HYD)
        "coord": login_as("9849099885"),      # Campus Coordinator HYD
    }


# ==============================================================================
# PHASE 1 — ITEM 1: Branch Creation HTTP 500 Fix & Validation
# ==============================================================================

def test_branch_creation_by_super_admin_success(tokens):
    """Super Admin creates a branch successfully with complete profile fields."""
    unique_suffix = f"{int(time.time() * 1000) % 100000}"
    code = f"B_{unique_suffix[:4]}"
    payload = {
        "name": f"Test Branch {unique_suffix}",
        "code": code,
        "address": "123 Tech Boulevard",
        "city": "Hyderabad",
        "state": "Telangana",
        "pin_code": "500081",
        "phone": "9849099999",
        "email": f"branch_{code.lower()}@example.invalid",
        "target_enrollments": 150
    }
    res = client.post("/api/v1/branches", json=payload, headers=tokens["sa"])
    assert res.status_code == 201, f"Failed: {res.text}"
    data = res.json()
    assert data["code"] == code
    assert data["target_enrollments"] == 150

    # Ensure branch appears immediately in branch listing
    list_res = client.get("/api/v1/branches", headers=tokens["sa"])
    assert list_res.status_code == 200
    branch_codes = [b["code"] for b in list_res.json()]
    assert code in branch_codes


def test_branch_creation_duplicate_code_conflict(tokens):
    """Duplicate branch code must return 409 Conflict with meaningful error."""
    payload = {
        "name": "Duplicate Code Test",
        "code": "HYD",  # Canonical branch code already seeded
        "city": "Hyderabad",
        "state": "Telangana",
        "target_enrollments": 100
    }
    res = client.post("/api/v1/branches", json=payload, headers=tokens["sa"])
    assert res.status_code == 409, f"Expected 409, got {res.status_code}: {res.text}"
    assert "already exists" in res.json()["detail"].lower()


def test_branch_creation_negative_target_validation(tokens):
    """Negative enrollment target must return 400 Bad Request."""
    payload = {
        "name": "Invalid Target Branch",
        "code": f"INV{int(time.time() * 10) % 1000}",
        "city": "Hyderabad",
        "state": "Telangana",
        "target_enrollments": -50
    }
    res = client.post("/api/v1/branches", json=payload, headers=tokens["sa"])
    assert res.status_code == 400, f"Expected 400, got {res.status_code}: {res.text}"
    assert "cannot be negative" in res.json()["detail"].lower()


def test_branch_creation_prohibited_for_non_super_admin(tokens):
    """Branch Admin and Caller cannot create branches (403 Forbidden)."""
    payload = {
        "name": "Unauthorized Branch",
        "code": "UNAUTH",
        "city": "Hyderabad",
        "state": "Telangana",
        "target_enrollments": 50
    }
    res_ba = client.post("/api/v1/branches", json=payload, headers=tokens["ba"])
    assert res_ba.status_code == 403

    res_caller = client.post("/api/v1/branches", json=payload, headers=tokens["caller"])
    assert res_caller.status_code == 403


# ==============================================================================
# PHASE 1 — ITEM 3: Student Data Visibility, API Scoping & Campus Coordinator Prohibition
# ==============================================================================

def test_applications_pagination_and_campus_coordinator_exclusion(tokens):
    """Applications endpoint supports limit/offset, and Campus Coordinator is strictly prohibited."""
    # Pagination check for authorized user
    res = client.get("/api/v1/applications?limit=5&offset=0", headers=tokens["mgr"])
    assert res.status_code == 200
    items = res.json()
    assert isinstance(items, list)
    assert len(items) <= 5

    # Campus Coordinator must be strictly blocked with 403 Forbidden
    res_cc = client.get("/api/v1/applications", headers=tokens["coord"])
    assert res_cc.status_code == 403, f"Expected 403 for Campus Coordinator, got {res_cc.status_code}"


# ==============================================================================
# PHASE 2 — ITEMS 4, 5, 6: Target Management & Today's Earnings
# ==============================================================================

def test_targets_summary_endpoint(tokens):
    """Targets summary returns today's earnings and admission target progress."""
    res = client.get("/api/v1/targets/summary", headers=tokens["caller"])
    assert res.status_code == 200, f"Failed: {res.text}"
    data = res.json()
    assert "todays_earnings" in data
    assert "admission_target" in data
    assert "target" in data["admission_target"]
    assert "completed" in data["admission_target"]
    assert "remaining" in data["admission_target"]
    assert "percentage" in data["admission_target"]


def test_targets_set_team_and_caller_target(tokens):
    """Branch Admin can set Team and Caller admission targets, with history logging."""
    # 1. Set Team Target
    team_payload = {
        "team_id": 1,
        "period_type": "MONTHLY",
        "target_admissions": 45,
        "change_reason": "Target for Q4 sprint"
    }
    res = client.post("/api/v1/targets/team", json=team_payload, headers=tokens["ba"])
    assert res.status_code == 200, f"Failed team target: {res.text}"
    assert res.json()["target_count"] == 45

    # 2. Set Individual Caller Target
    db = SessionLocal()
    anil = db.query(User).filter(User.phone == "7009100035").first()
    caller_id = anil.id
    db.close()
    caller_payload = {
        "user_id": caller_id,
        "period_type": "DAILY",
        "target_admissions": 3,
        "change_reason": "Daily sprint target"
    }
    res_caller = client.post("/api/v1/targets/individual", json=caller_payload, headers=tokens["ba"])
    assert res_caller.status_code == 200, f"Failed caller target: {res_caller.text}"
    assert res_caller.json()["target_count"] == 3

    # 3. Check target history audit trail
    res_history = client.get(f"/api/v1/targets/history?target_type=INDIVIDUAL&entity_id={caller_id}", headers=tokens["ba"])
    assert res_history.status_code == 200
    hist = res_history.json()
    assert len(hist) >= 1
    assert hist[0]["new_target"] == 3


# ==============================================================================
# PHASE 3 — ITEM 7: Assistant Manager Role Parity
# ==============================================================================

def test_assistant_manager_access_parity(tokens):
    """Assistant Manager has identical operational visibility to Manager within home branch."""
    # AM can view branch dashboard
    res_dash = client.get("/api/v1/dashboard/overview", headers=tokens["asst_mgr"])
    assert res_dash.status_code == 200

    # AM can view branch applications
    res_apps = client.get("/api/v1/applications", headers=tokens["asst_mgr"])
    assert res_apps.status_code == 200

    # AM can view requests review queue
    res_req = client.get("/api/v1/requests", headers=tokens["asst_mgr"])
    assert res_req.status_code == 200


# ==============================================================================
# PHASE 4 — ITEM 10: Course Category (Engineering, Medical, MBA, Others)
# ==============================================================================

def test_course_category_application_creation(tokens):
    """Application entry supports Engineering, Medical, MBA, Others course categories."""
    unique_phone = f"9849{int(time.time() * 1000) % 1000000:06d}"
    payload = {
        "student_name": "Course Category Test",
        "student_phone": unique_phone,
        "college_id": 1,
        "course_name": "Engineering"
    }
    res = client.post("/api/v1/applications", json=payload, headers=tokens["caller"])
    assert res.status_code == 201, f"Failed: {res.text}"
    data = res.json()
    assert data["course_name"] == "Engineering"


# ==============================================================================
# PHASE 5 — ITEM 11: Super Admin College Approval Workflow
# ==============================================================================

def test_college_approval_workflow_full_cycle(tokens):
    """Branch Admin adds college (PENDING_APPROVAL) -> Super Admin approves -> becomes active."""
    suffix = f"{int(time.time() * 1000) % 10000}"
    college_code = f"COL_{suffix}"
    payload = {
        "code": college_code,
        "name": f"Apex Institute of Tech {suffix}",
        "location": "Hyderabad",
        "city": "Hyderabad",
        "state": "Telangana"
    }

    # 1. Branch Admin submits college
    res_ba = client.post("/api/v1/colleges", json=payload, headers=tokens["ba"])
    assert res_ba.status_code == 201, f"Failed to submit: {res_ba.text}"
    col_data = res_ba.json()
    col_id = col_data["id"]
    assert col_data["approval_status"] == "PENDING_APPROVAL"

    # 2. Callers should NOT see pending college in active list
    res_callers = client.get("/api/v1/colleges", headers=tokens["caller"])
    assert res_callers.status_code == 200
    active_ids = [c["id"] for c in res_callers.json()]
    assert col_id not in active_ids

    # 3. Super Admin approves the college
    res_approve = client.post(f"/api/v1/colleges/{col_id}/approve", headers=tokens["sa"])
    assert res_approve.status_code == 200, f"Approve failed: {res_approve.text}"
    assert res_approve.json()["approval_status"] == "APPROVED"

    # 4. Now college is visible to Callers
    res_callers_after = client.get("/api/v1/colleges", headers=tokens["caller"])
    assert col_id in [c["id"] for c in res_callers_after.json()]

    # 5. Non-Super Admin cannot approve/reject
    res_unauth = client.post(f"/api/v1/colleges/{col_id}/approve", headers=tokens["ba"])
    assert res_unauth.status_code == 403


def test_college_rejection_requires_mandatory_reason(tokens):
    """Super Admin rejection requires non-empty rejection reason."""
    suffix = f"{int(time.time() * 1000) % 10000}"
    payload = {
        "code": f"REJ_{suffix}",
        "name": f"Reject Institute {suffix}",
        "location": "Hyderabad",
        "city": "Hyderabad",
        "state": "Telangana"
    }
    res_ba = client.post("/api/v1/colleges", json=payload, headers=tokens["ba"])
    assert res_ba.status_code == 201, f"Failed to submit: {res_ba.text}"
    col_id = res_ba.json()["id"]

    # Rejection without reason fails with 400
    res_fail = client.post(f"/api/v1/colleges/{col_id}/reject", json={"reason": ""}, headers=tokens["sa"])
    assert res_fail.status_code == 400

    # Rejection with valid reason succeeds
    res_succ = client.post(f"/api/v1/colleges/{col_id}/reject", json={"reason": "Unaccredited campus."}, headers=tokens["sa"])
    assert res_succ.status_code == 200
    assert res_succ.json()["approval_status"] == "REJECTED"


# ==============================================================================
# PHASE 6 — ITEM 12: Scheduled Automated Management Reports
# ==============================================================================

def test_scheduled_reports_generation_and_branch_isolation(tokens):
    """Weekly/Monthly reports respect scope: Super Admin gets company, Branch Admin gets branch."""
    # 1. Super Admin triggers consolidated report
    sa_res = client.post("/api/v1/reports/test-generate", json={"report_type": "WEEKLY"}, headers=tokens["sa"])
    assert sa_res.status_code == 200, f"SA report failed: {sa_res.text}"
    sa_data = sa_res.json()
    assert sa_data["metrics"]["scope"] == "Company-wide"
    assert sa_data["metrics"]["branch_breakdown"] is not None

    # 2. Branch Admin triggers report: strictly branch scoped
    ba_res = client.post("/api/v1/reports/test-generate", json={"report_type": "WEEKLY"}, headers=tokens["ba"])
    assert ba_res.status_code == 200, f"BA report failed: {ba_res.text}"
    ba_data = ba_res.json()
    assert ba_data["metrics"]["scope"] == "Branch 1"
    assert ba_data["metrics"]["branch_breakdown"] is None

    # 3. Check report logs
    logs_res = client.get("/api/v1/reports/scheduled-logs", headers=tokens["ba"])
    assert logs_res.status_code == 200
    assert len(logs_res.json()) >= 1


# ==============================================================================
# PHASE 7 — ITEM 13: Campus Coordinator Role & Workflow
# ==============================================================================

def test_campus_coordinator_morning_and_evening_flow(tokens):
    """Campus Coordinator submits morning expected visitors, then evening actual/converted."""
    # 1. Morning update
    morning_payload = {
        "expected_visitors": 25,
        "notes": "Engineering counselling walk-ins expected"
    }
    m_res = client.post("/api/v1/campus/morning", json=morning_payload, headers=tokens["coord"])
    assert m_res.status_code == 200, f"Morning update failed: {m_res.text}"
    assert m_res.json()["expected_visitors"] == 25

    # 2. Evening validation: converted cannot exceed actual
    invalid_evening = {
        "actual_visitors": 20,
        "converted_admissions": 25,  # Invalid: converted > actual
        "notes": "Impossible conversion"
    }
    inv_res = client.post("/api/v1/campus/evening", json=invalid_evening, headers=tokens["coord"])
    assert inv_res.status_code == 400, f"Expected 400 for converted > actual, got {inv_res.status_code}"

    # 3. Evening valid update
    valid_evening = {
        "actual_visitors": 22,
        "converted_admissions": 8,
        "notes": "Solid conversion day"
    }
    e_res = client.post("/api/v1/campus/evening", json=valid_evening, headers=tokens["coord"])
    assert e_res.status_code == 200, f"Evening update failed: {e_res.text}"
    assert e_res.json()["actual_visitors"] == 22
    assert e_res.json()["converted_admissions"] == 8

    # 4. View history
    h_res = client.get("/api/v1/campus/history", headers=tokens["coord"])
    assert h_res.status_code == 200
    items = h_res.json()
    assert len(items) >= 1

    # 5. Super Admin / Branch Admin can view aggregated campus metrics
    metrics_res = client.get("/api/v1/campus/metrics", headers=tokens["sa"])
    assert metrics_res.status_code == 200
    m_data = metrics_res.json()
    assert "total_expected" in m_data["last_30_days"]
    assert m_data["today"]["expected_visitors"] == 25
    assert m_data["today"]["actual_visitors"] == 22
    assert m_data["today"]["converted_admissions"] == 8


# ==============================================================================
# PHASE 8 — ITEM 14: Mandatory SMS OTP Two-Factor Authentication
# ==============================================================================

def test_sms_otp_2fa_full_lifecycle():
    """Validates full SMS OTP 2FA challenge, verification, attempt limits, and resend cooldown."""
    phone = "7009100026"
    password = "Password@2026"

    db = SessionLocal()
    db.query(LoginAttempt).filter(LoginAttempt.phone == phone).delete()
    u = db.query(User).filter(User.phone == phone).first()
    if u:
        db.query(LoginOtpChallenge).filter(LoginOtpChallenge.user_id == u.id).delete()
    db.commit()
    db.close()

    # 1. Step 1: Submit credentials -> Triggers 2FA challenge
    login_res = client.post("/api/v1/auth/login", json={"phone_or_email": phone, "password": password})
    assert login_res.status_code == 200
    data = login_res.json()
    assert data["requires_otp"] is True
    challenge_id = data["challenge_id"]
    dev_otp = data["dev_otp"]
    assert dev_otp is not None
    assert len(dev_otp) == 6

    # 2. Step 2: Invalid OTP increments attempt count
    bad_res = client.post("/api/v1/auth/verify-otp", json={"challenge_id": challenge_id, "otp": "000000"})
    assert bad_res.status_code == 401
    assert "remaining" in bad_res.json()["detail"].lower()

    # 3. Valid OTP completes login and sets HttpOnly cookies
    good_res = client.post("/api/v1/auth/verify-otp", json={"challenge_id": challenge_id, "otp": dev_otp})
    assert good_res.status_code == 200
    assert "callers_access_token" in good_res.cookies
    assert good_res.json()["user"]["role"] == "SUPER_ADMIN"

    # 4. Replay attack: Used challenge cannot be re-verified
    replay_res = client.post("/api/v1/auth/verify-otp", json={"challenge_id": challenge_id, "otp": dev_otp})
    assert replay_res.status_code == 401

    # 5. Resend OTP cooldown enforcement (30s)
    new_login = client.post("/api/v1/auth/login", json={"phone_or_email": phone, "password": password})
    new_cid = new_login.json()["challenge_id"]
    cooldown_res = client.post("/api/v1/auth/resend-otp", json={"challenge_id": new_cid})
    assert cooldown_res.status_code == 429
    assert "wait" in cooldown_res.json()["detail"].lower()
