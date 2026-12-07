import datetime
from datetime import timezone, timedelta
import time
import pytest
from decimal import Decimal
from fastapi.testclient import TestClient
from sqlalchemy import text
from backend.app.main import app
from backend.app.core.database import SessionLocal
from backend.app.core.security import hash_password, create_access_token
from backend.app.models.all_models import (
    User, Branch, Challenge, ChallengeParticipant, ChallengeAdmissionLog,
    AdmissionTarget, TargetHistory, AuthSession, Application, CampusDailyUpdate, utc_now
)

client = TestClient(app)

def login_as(phone: str, password: str = "Password@2026") -> dict:
    """Helper to perform password + SMS OTP 2FA login and return Authorization headers."""
    login_res = client.post("/api/v1/auth/login", json={
        "phone_or_email": phone,
        "password": password
    })
    assert login_res.status_code == 200, f"Login failed: {login_res.text}"
    data = login_res.json()
    challenge_id = data["challenge_id"]
    otp = data.get("dev_otp")
    assert otp, f"Test environment must return dev_otp: {data}"

    verify_res = client.post("/api/v1/auth/verify-otp", json={
        "challenge_id": challenge_id,
        "otp": otp
    })
    assert verify_res.status_code == 200, f"OTP verification failed: {verify_res.text}"
    token = verify_res.cookies.get("callers_access_token")
    assert token, "Missing callers_access_token cookie"
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="module")
def auth_tokens():
    """Returns authenticated access headers for key test personas."""
    db = SessionLocal()
    # Ensure Assistant Manager exists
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
        db.commit()

    # Ensure Campus Coordinator exists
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
        db.commit()

    # Use a dedicated synthetic BZA administrator for negative cross-branch tests.
    # Madan is a separate HYD-scoped Branch Admin in the canonical seed data.
    bza_branch = db.query(Branch).filter(Branch.code == "BZA").first()
    ba_bza = db.query(User).filter(User.employee_code == "TEST-BA-BZA").first()
    if not ba_bza:
        ba_bza = User(
            employee_code="TEST-BA-BZA",
            full_name="Synthetic BZA Branch Admin",
            phone="9910000002",
            email="test_ba_bza@example.invalid",
            password_hash=hash_password("Password@2026"),
            role_code="BRANCH_ADMIN",
            home_branch_id=bza_branch.id,
            active=True,
            must_change_password=False,
        )
        db.add(ba_bza)
    else:
        ba_bza.home_branch_id = bza_branch.id
        ba_bza.role_code = "BRANCH_ADMIN"
        ba_bza.active = True
        ba_bza.must_change_password = False
        ba_bza.password_hash = hash_password("Password@2026")
    db.commit()

    db.close()

    return {
        "sa": login_as("7009100026"),         # Super Admin (Raja)
        "ba_hyd": login_as("7009100027"),     # Branch Admin HYD (Priya)
        "ba_bza": login_as("9910000002"),     # Synthetic Branch Admin BZA (cross-branch tests)
        "caller": login_as("7009100035"),     # Caller HYD (Anil)
        "coord": login_as("9849099885"),      # Campus Coordinator HYD
    }


# ===========================================================================
# 1. Feature 2: Super Admin Campus Coordinator Management Tests
# ===========================================================================

def test_super_admin_campus_coordinator_lifecycle(auth_tokens):
    """
    Super Admin must be able to:
    - View all coordinators
    - Create coordinator accounts with campus and branch
    - Update coordinator details
    - Activate/deactivate coordinator accounts
    - View footfall submissions
    """
    sa_headers = auth_tokens["sa"]

    # 1. List coordinators
    list_res = client.get("/api/v1/campus/coordinators", headers=sa_headers)
    assert list_res.status_code == 200
    initial_list = list_res.json()
    assert isinstance(initial_list, list)

    # 2. Create new Campus Coordinator with dynamic unique phone
    unique_suffix = f"{int(time.time() * 100) % 90000 + 10000}"
    new_phone = f"98490{unique_suffix}"

    create_res = client.post("/api/v1/campus/coordinators", json={
        "full_name": f"Coordinator {unique_suffix}",
        "phone": new_phone,
        "email": f"coord_{unique_suffix}@example.invalid",
        "password": "Password@2026",
        "campus_name": "Madhapur City Campus",
        "branch_id": 1
    }, headers=sa_headers)
    assert create_res.status_code == 201
    created_data = create_res.json()
    assert created_data["full_name"] == f"Coordinator {unique_suffix}"
    assert created_data["phone"] == new_phone
    assert created_data["campus_name"] == "Madhapur City Campus"
    assert created_data["branch_id"] == 1
    coord_id = created_data["id"]

    # 3. Update Coordinator
    update_res = client.put(f"/api/v1/campus/coordinators/{coord_id}", json={
        "campus_name": "Madhapur Tech Campus II",
        "full_name": f"Coordinator {unique_suffix} Updated"
    }, headers=sa_headers)
    assert update_res.status_code == 200
    updated_data = update_res.json()
    assert updated_data["campus_name"] == "Madhapur Tech Campus II"
    assert updated_data["full_name"] == f"Coordinator {unique_suffix} Updated"

    # 4. Deactivate Coordinator
    deact_res = client.patch(f"/api/v1/campus/coordinators/{coord_id}/status", json={"active": False}, headers=sa_headers)
    assert deact_res.status_code == 200
    assert deact_res.json()["active"] is False

    # 5. Reactivate Coordinator
    react_res = client.patch(f"/api/v1/campus/coordinators/{coord_id}/status", json={"active": True}, headers=sa_headers)
    assert react_res.status_code == 200
    assert react_res.json()["active"] is True

    # 6. View footfall submissions across branches
    subs_res = client.get("/api/v1/campus/submissions", headers=sa_headers)
    assert subs_res.status_code == 200
    assert isinstance(subs_res.json(), list)


def test_campus_coordinator_management_forbidden_for_non_super_admin(auth_tokens):
    """Branch Admins and Callers must be prohibited from managing campus coordinators."""
    ba_headers = auth_tokens["ba_hyd"]

    res = client.post("/api/v1/campus/coordinators", json={
        "full_name": "Unauthorized CC",
        "phone": "9849099882",
        "password": "Password@2026",
        "campus_name": "Campus",
        "branch_id": 1
    }, headers=ba_headers)
    assert res.status_code == 403


def test_campus_coordinator_role_isolation(auth_tokens):
    """Campus Coordinators must be isolated to Home and Daily History only."""
    coord_headers = auth_tokens["coord"]

    # Campus Coordinator accessing applications table -> 403 Forbidden
    apps_res = client.get("/api/v1/applications", headers=coord_headers)
    assert apps_res.status_code == 403

    # Campus Coordinator accessing teams -> 403 Forbidden
    teams_res = client.get("/api/v1/teams", headers=coord_headers)
    assert teams_res.status_code == 403

    # Campus Coordinator accessing today's campus updates -> 200 OK
    today_res = client.get("/api/v1/campus/today", headers=coord_headers)
    assert today_res.status_code == 200

    # Campus Coordinator accessing campus history -> 200 OK
    hist_res = client.get("/api/v1/campus/history", headers=coord_headers)
    assert hist_res.status_code == 200


# ===========================================================================
# 2. Feature 3: Four-Hour Absolute Session Expiration Tests
# ===========================================================================

def test_four_hour_session_expiration_enforcement(auth_tokens):
    """
    Enforces absolute maximum 4-hour session limit:
    - Token with abs_exp in the past is rejected with 401 Unauthorized.
    - Refresh token attempted on an expired session is rejected, marks session revoked.
    """
    # 1. Create a simulated expired access token
    past_abs_exp = int((datetime.datetime.now(timezone.utc) - timedelta(minutes=10)).timestamp())
    expired_token = create_access_token(
        subject="1",
        extra_claims={
            "role": "SUPER_ADMIN",
            "branch_id": "HYD",
            "abs_exp": past_abs_exp,
        }
    )

    res = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {expired_token}"})
    assert res.status_code == 401
    assert "4-hour session duration exceeded" in res.text or "Session expired" in res.text

    # 2. Test refresh token refusal when session created_at is > 4 hours ago
    db = SessionLocal()
    from backend.app.core.security import create_refresh_token, hash_refresh_token
    raw_refresh = create_refresh_token()
    refresh_hash = hash_refresh_token(raw_refresh)

    five_hours_ago = datetime.datetime.now(timezone.utc) - timedelta(hours=5)
    one_hour_ago = datetime.datetime.now(timezone.utc) - timedelta(hours=1)

    expired_session = AuthSession(
        user_id=1,
        refresh_token_hash=refresh_hash,
        expires_at=one_hour_ago,
        absolute_expires_at=one_hour_ago,
        created_at=five_hours_ago,
        last_used_at=five_hours_ago,
    )
    db.add(expired_session)
    db.commit()
    db.close()

    # Attempt to refresh using expired session
    ref_res = client.post("/api/v1/auth/refresh", json={"refresh_token": raw_refresh})
    assert ref_res.status_code == 401
    assert "Maximum 4-hour session duration exceeded" in ref_res.text or "expired" in ref_res.text.lower()


# ===========================================================================
# 3. Features 4 & 5: Global & Branch-Specific Challenge Mode Tests
# ===========================================================================

def test_global_challenge_lifecycle_by_super_admin(auth_tokens):
    """
    Super Admin creates company-wide challenge:
    - Visible to all callers
    - Callers can accept
    - Duplicate acceptance handled idempotently
    - Reward status tracked separately (no auto-pay)
    """
    sa_headers = auth_tokens["sa"]

    now = datetime.datetime.now(timezone.utc)
    create_res = client.post("/api/v1/challenges", json={
        "title": "National Diwali Admission Blitz",
        "description": "Company-wide mega admission push across all centers.",
        "required_admissions": 3,
        "reward_amount": 7500.0,
        "duration_hours": 48,
        "scope_type": "COMPANY"
    }, headers=sa_headers)
    assert create_res.status_code == 201
    challenge_data = create_res.json()
    challenge_id = challenge_data["id"]
    assert challenge_data["scope_type"] == "COMPANY"
    assert challenge_data["reward_amount"] == 7500.0
    assert challenge_data["required_admissions"] == 3

    # Switch to Caller persona to accept
    caller_headers = auth_tokens["caller"]

    # 1. Caller lists challenges and sees the company challenge
    list_res = client.get("/api/v1/challenges", headers=caller_headers)
    assert list_res.status_code == 200
    ids = [c["id"] for c in list_res.json()]
    assert challenge_id in ids

    # 2. Caller accepts challenge
    accept_res = client.post(f"/api/v1/challenges/{challenge_id}/respond", json={"action": "ACCEPT"}, headers=caller_headers)
    assert accept_res.status_code == 200
    part_id = accept_res.json()["participant_id"]

    # 3. Duplicate acceptance is idempotent
    dup_res = client.post(f"/api/v1/challenges/{challenge_id}/respond", json={"action": "ACCEPT"}, headers=caller_headers)
    assert dup_res.status_code == 200
    assert "already accepted" in dup_res.json()["message"]

    # 4. Caller checks active challenge banner endpoint
    active_res = client.get("/api/v1/challenges/active-my-challenge", headers=caller_headers)
    assert active_res.status_code == 200
    active_data = active_res.json()
    assert active_data["has_active_challenge"] is True
    assert active_data["challenge"]["id"] == challenge_id


def test_branch_specific_challenge_isolation(auth_tokens):
    """
    Branch-Specific Challenge:
    - Branch Admin can only create challenges for their own branch
    - Cross-branch creation is rejected with 403 Forbidden
    - Cross-branch participants cannot view or accept
    """
    ba_hyd_headers = auth_tokens["ba_hyd"]
    db = SessionLocal()
    hyd_id = db.query(Branch.id).filter(Branch.code == "HYD").scalar()
    bza_id = db.query(Branch.id).filter(Branch.code == "BZA").scalar()
    db.close()

    # 1. Branch Admin HYD creates valid challenge for Branch 1
    create_res = client.post("/api/v1/challenges", json={
        "title": "Hyderabad Weekend Sprint",
        "description": "Exclusive to Hyderabad campus callers.",
        "required_admissions": 2,
        "reward_amount": 3000.0,
        "duration_hours": 24,
        "scope_type": "BRANCH",
        "branch_id": hyd_id
    }, headers=ba_hyd_headers)
    assert create_res.status_code == 201
    hyd_challenge_id = create_res.json()["id"]

    # 2. Branch Admin attempts to create a challenge for BZA -> 403 Forbidden
    cross_res = client.post("/api/v1/challenges", json={
        "title": "Vijayawada Sprint by HYD Admin",
        "required_admissions": 2,
        "reward_amount": 3000.0,
        "duration_hours": 24,
        "scope_type": "BRANCH",
        "branch_id": bza_id
    }, headers=ba_hyd_headers)
    assert cross_res.status_code == 403
    assert "Cross-branch challenge creation is forbidden" in cross_res.text

    # 3. Branch Admin BZA cannot view participants of HYD challenge
    ba_bza_headers = auth_tokens["ba_bza"]

    view_res = client.get(f"/api/v1/challenges/{hyd_challenge_id}/participants", headers=ba_bza_headers)
    assert view_res.status_code == 403


# ===========================================================================
# 4. Feature 6: Employee Target Management Tests
# ===========================================================================

def test_employee_creation_with_admission_targets(auth_tokens):
    """
    Feature 6:
    - Employee creation configures daily, weekly, monthly targets
    - Targets are recorded in admission_targets and target_history
    """
    sa_headers = auth_tokens["sa"]

    unique_suffix = f"{int(time.time() * 100) % 90000 + 10000}"
    test_phone = f"98490{unique_suffix}"

    create_res = client.post("/api/v1/users", json={
        "name": "Target Test Caller",
        "phone": test_phone,
        "role": "CALLER",
        "branch_id": "HYD",
        "daily_admission_target": 2,
        "weekly_admission_target": 10,
        "monthly_admission_target": 40,
    }, headers=sa_headers)
    assert create_res.status_code == 201
    user_id = create_res.json()["user"]["id"]

    # Verify targets via GET /api/v1/targets/user/{id}
    target_res = client.get(f"/api/v1/targets/user/{user_id}", headers=sa_headers)
    assert target_res.status_code == 200
    t_data = target_res.json()
    assert t_data["daily_target"] == 2
    assert t_data["weekly_target"] == 10
    assert t_data["monthly_target"] == 40

    # Verify target_history audit records exist
    db = SessionLocal()
    hist_records = db.query(TargetHistory).filter(TargetHistory.entity_id == int(user_id)).all()
    assert len(hist_records) == 3
    db.close()


def test_edit_employee_admission_targets_and_audit_history(auth_tokens):
    """
    Feature 6:
    - Branch Admin modifies employee targets
    - target_history logs old_target, new_target, reason, and actor
    - Cross-branch target editing is prohibited
    """
    # 1. Fetch an existing caller in Branch 1 (Anil: 7009100035)
    db = SessionLocal()
    caller = db.query(User).filter(User.phone == "7009100035").first()
    caller_id = caller.id
    db.close()

    ba_hyd_headers = auth_tokens["ba_hyd"]

    # 2. Update targets
    put_res = client.put(f"/api/v1/targets/user/{caller_id}", json={
        "daily_target": 3,
        "weekly_target": 15,
        "monthly_target": 55,
        "change_reason": "Q2 Admission Target Realignment"
    }, headers=ba_hyd_headers)
    assert put_res.status_code == 200
    updated = put_res.json()
    assert updated["daily_target"] == 3
    assert updated["weekly_target"] == 15
    assert updated["monthly_target"] == 55

    # 3. Verify target_history contains change_reason
    db = SessionLocal()
    recent_history = db.query(TargetHistory).filter(
        TargetHistory.entity_id == caller_id,
        TargetHistory.change_reason == "Q2 Admission Target Realignment"
    ).all()
    assert len(recent_history) >= 3
    db.close()

    # 4. Branch Admin BZA attempts to modify HYD caller targets -> 403 Forbidden
    ba_bza_headers = auth_tokens["ba_bza"]

    cross_put = client.put(f"/api/v1/targets/user/{caller_id}", json={
        "daily_target": 5,
        "change_reason": "Cross branch tampering attempt"
    }, headers=ba_bza_headers)
    assert cross_put.status_code == 403
    assert "outside your authorized scope" in cross_put.text
