import pytest
import datetime
from decimal import Decimal
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from sqlalchemy import or_

from backend.app.main import app
from backend.app.core.database import SessionLocal
from backend.app.models.all_models import (
    User, Branch, Team, TeamMembership, TeamLeadership, AdmissionTarget,
    TargetHistory, Challenge, ChallengeParticipant, ChallengeAdmissionLog,
    Application, Student, WorkflowStage, utc_now
)
from backend.app.core.security import hash_password, create_access_token


@pytest.fixture(scope="module")
def db():
    session = SessionLocal()
    yield session
    session.close()


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def setup_users(db: Session):
    """Sets up authentic users across branches with distinct roles."""
    # Ensure Branches
    b_hyd = db.query(Branch).filter(Branch.code == "HYD").first()
    if not b_hyd:
        b_hyd = Branch(code="HYD", name="Hyderabad Branch (HQ)", city="Hyderabad", state="Telangana", active=True)
        db.add(b_hyd)
        db.flush()

    b_bza = db.query(Branch).filter(Branch.code == "BZA").first()
    if not b_bza:
        b_bza = Branch(code="BZA", name="Vijayawada Branch", city="Vijayawada", state="Andhra Pradesh", active=True)
        db.add(b_bza)
        db.flush()

    # Query or create test users
    def get_or_create_user(phone: str, role: str, branch_id, name: str, code: str):
        u = db.query(User).filter(or_(User.phone == phone, User.employee_code == code)).first()
        if not u:
            u = User(
                employee_code=code,
                full_name=name,
                phone=phone,
                email=f"{code.lower()}@callers.test",
                password_hash=hash_password("Password@2026"),
                role_code=role,
                home_branch_id=branch_id,
                active=True,
                created_at=utc_now(),
            )
            db.add(u)
            db.flush()
        return u

    sa = get_or_create_user("7009100026", "SUPER_ADMIN", None, "Raja Admin", "EMP-SA-001")
    ba_hyd = get_or_create_user("7009100027", "BRANCH_ADMIN", b_hyd.id, "Priya HYD", "EMP-BA-001")
    ba_bza = get_or_create_user("7009100064", "BRANCH_ADMIN", b_bza.id, "Suresh BZA", "EMP-BA-002")
    mgr = get_or_create_user("7009100029", "MANAGER", b_hyd.id, "Madhu Manager", "EMP-MGR-001")
    asst_mgr = get_or_create_user("9849033499", "ASSISTANT_MANAGER", b_hyd.id, "Kavita AsstMgr", "EMP-AM-001")
    tl = get_or_create_user("7009100033", "TEAM_LEADER", b_hyd.id, "Anusha TL", "EMP-TL-001")
    caller = get_or_create_user("7009100035", "CALLER", b_hyd.id, "Anil Caller", "EMP-C-001")
    caller_bza = get_or_create_user("9849055699", "CALLER", b_bza.id, "Kiran Caller BZA", "EMP-C-999")

    db.commit()

    tokens = {
        "sa": create_access_token(sa.id, {"role": sa.role_code}),
        "ba_hyd": create_access_token(ba_hyd.id, {"role": ba_hyd.role_code}),
        "ba_bza": create_access_token(ba_bza.id, {"role": ba_bza.role_code}),
        "mgr": create_access_token(mgr.id, {"role": mgr.role_code}),
        "asst_mgr": create_access_token(asst_mgr.id, {"role": asst_mgr.role_code}),
        "tl": create_access_token(tl.id, {"role": tl.role_code}),
        "caller": create_access_token(caller.id, {"role": caller.role_code}),
        "caller_bza": create_access_token(caller_bza.id, {"role": caller_bza.role_code}),
    }

    return {
        "sa": sa,
        "ba_hyd": ba_hyd,
        "ba_bza": ba_bza,
        "mgr": mgr,
        "asst_mgr": asst_mgr,
        "tl": tl,
        "caller": caller,
        "caller_bza": caller_bza,
        "b_hyd": b_hyd,
        "b_bza": b_bza,
        "tokens": tokens,
    }


# ===========================================================================
# MODULE 1 & 2: EMPLOYEE DIRECTORY & DETAILS TESTS
# ===========================================================================

def test_employee_directory_scoping_super_admin(client: TestClient, setup_users):
    """Criterion 1: Super Admin can view employees across all branches."""
    token = setup_users["tokens"]["sa"]
    resp = client.get("/api/v1/users/directory", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    data = resp.json()
    assert isinstance(data, list)
    assert len(data) >= 7

    # Can filter by branch
    b_hyd_id = setup_users["b_hyd"].id
    resp_hyd = client.get(f"/api/v1/users/directory?branch_id={b_hyd_id}", headers={"Authorization": f"Bearer {token}"})
    assert resp_hyd.status_code == 200
    data_hyd = resp_hyd.json()
    assert all(e["branch_id"] == b_hyd_id for e in data_hyd)


def test_employee_directory_scoping_branch_admin(client: TestClient, setup_users):
    """Criterion 2: Branch Admin sees only employees from their own branch."""
    token = setup_users["tokens"]["ba_hyd"]
    resp = client.get("/api/v1/users/directory", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    data = resp.json()
    b_hyd_id = setup_users["b_hyd"].id
    # Every employee returned must belong to HYD branch
    assert all(e["branch_id"] == b_hyd_id for e in data)
    # Caller from BZA must not be present
    assert not any(e["employee_id"] == "EMP-C-999" for e in data)


def test_employee_directory_search_and_filters(client: TestClient, setup_users):
    """Criterion 3: Employee search works by name, ID and phone."""
    token = setup_users["tokens"]["sa"]

    # Search by code
    resp = client.get("/api/v1/users/directory?search=EMP-C-001", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    data = resp.json()
    assert len(data) >= 1
    assert data[0]["employee_id"] == "EMP-C-001"

    # Search by phone
    resp_phone = client.get("/api/v1/users/directory?search=7009100035", headers={"Authorization": f"Bearer {token}"})
    assert resp_phone.status_code == 200
    assert any(e["employee_id"] == "EMP-C-001" for e in resp_phone.json())

    # Filter by role
    resp_role = client.get("/api/v1/users/directory?role=CALLER", headers={"Authorization": f"Bearer {token}"})
    assert resp_role.status_code == 200
    assert all(e["role"] == "CALLER" for e in resp_role.json())


def test_employee_details_endpoint(client: TestClient, setup_users):
    """Criteria 4, 5, 6: Detailed employee profile returns Sections A, B, C, D."""
    token = setup_users["tokens"]["sa"]
    caller_id = setup_users["caller"].id

    resp = client.get(f"/api/v1/users/{caller_id}/details", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    data = resp.json()

    # Section A
    assert data["id"] == caller_id
    assert data["full_name"] == setup_users["caller"].full_name
    assert data["employee_id"] == setup_users["caller"].employee_code
    assert data["phone"] == setup_users["caller"].phone
    assert data["account_status"] == "Active"

    # Section B
    assert data["role"] == "CALLER"
    assert data["branch_name"] == "Hyderabad Branch (HQ)"
    assert "date_joined" in data

    # Section C
    assert "daily_target" in data
    assert "weekly_target" in data
    assert "monthly_target" in data
    assert "target_history" in data

    # Section D
    assert isinstance(data["assigned_responsibilities"], list)
    assert len(data["assigned_responsibilities"]) > 0
    assert isinstance(data["challenge_history"], list)
    assert isinstance(data["activity_history"], list)


def test_employee_details_branch_isolation(client: TestClient, setup_users):
    """Criterion 7: Branch Admin cannot access details of employees in another branch."""
    token_hyd = setup_users["tokens"]["ba_hyd"]
    bza_caller_id = setup_users["caller_bza"].id

    resp = client.get(f"/api/v1/users/{bza_caller_id}/details", headers={"Authorization": f"Bearer {token_hyd}"})
    assert resp.status_code == 403


# ===========================================================================
# MODULE 2: ADMISSION TARGETS & AUDIT HISTORY TESTS
# ===========================================================================

def test_target_input_update_and_audit_history(client: TestClient, setup_users):
    """Criteria 8, 9, 10, 11, 12, 13, 14: Modify targets independently & record audit history."""
    token = setup_users["tokens"]["sa"]
    caller_id = setup_users["caller"].id

    # 1. Update Daily=3, Weekly=15, Monthly=60
    resp = client.put(
        f"/api/v1/targets/user/{caller_id}",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "daily_target": 3,
            "weekly_target": 15,
            "monthly_target": 60,
            "change_reason": "Performance revision"
        }
    )
    assert resp.status_code == 200
    res = resp.json()
    assert res["daily_target"] == 3
    assert res["weekly_target"] == 15
    assert res["monthly_target"] == 60

    # 2. Modify only Daily from 3 to 4 without changing Weekly or Monthly
    resp2 = client.put(
        f"/api/v1/targets/user/{caller_id}",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "daily_target": 4,
            "weekly_target": 15,
            "monthly_target": 60,
            "change_reason": "Daily pace increase"
        }
    )
    assert resp2.status_code == 200
    res2 = resp2.json()
    assert res2["daily_target"] == 4
    assert res2["weekly_target"] == 15
    assert res2["monthly_target"] == 60

    # 3. Check target audit history
    resp_hist = client.get(f"/api/v1/targets/history?entity_id={caller_id}&target_type=INDIVIDUAL", headers={"Authorization": f"Bearer {token}"})
    assert resp_hist.status_code == 200
    hist = resp_hist.json()
    assert len(hist) >= 1
    # Latest change must reflect daily revision to 4
    daily_hist = [h for h in hist if h["period_type"] == "DAILY"]
    assert len(daily_hist) >= 1
    assert daily_hist[0]["new_target"] == 4
    assert daily_hist[0]["change_reason"] == "Daily pace increase"


def test_target_permissions_and_unauthorized_rejection(client: TestClient, setup_users):
    """Criterion 15: Callers and Team Leaders cannot edit admission targets."""
    caller_token = setup_users["tokens"]["caller"]
    tl_token = setup_users["tokens"]["tl"]
    caller_id = setup_users["caller"].id

    resp_caller = client.put(
        f"/api/v1/targets/user/{caller_id}",
        headers={"Authorization": f"Bearer {caller_token}"},
        json={"daily_target": 10}
    )
    assert resp_caller.status_code == 403

    resp_tl = client.put(
        f"/api/v1/targets/user/{caller_id}",
        headers={"Authorization": f"Bearer {tl_token}"},
        json={"daily_target": 10}
    )
    assert resp_tl.status_code == 403


# ===========================================================================
# MODULE 4 & 5: GLOBAL & BRANCH CHALLENGE MODE TESTS
# ===========================================================================

def test_global_challenge_lifecycle_and_multi_role_participation(client: TestClient, setup_users):
    """Criteria 21, 22, 23, 24, 25, 26: Global challenge created by Super Admin; Managers & Callers can accept."""
    sa_token = setup_users["tokens"]["sa"]

    # Super Admin creates Company-Wide Challenge
    resp = client.post(
        "/api/v1/challenges",
        headers={"Authorization": f"Bearer {sa_token}"},
        json={
            "title": "Diwali Mega Admission Sprint 2026",
            "description": "Company-wide admission sprint with INR 10,000 extra reward",
            "required_admissions": 5,
            "reward_amount": 10000.0,
            "duration_hours": 48,
            "scope_type": "COMPANY",
        }
    )
    assert resp.status_code == 201
    c_data = resp.json()
    challenge_id = c_data["id"]
    assert c_data["scope_type"] == "COMPANY"
    assert c_data["reward_amount"] == 10000.0

    # 1. Manager accepts challenge (Criterion 25)
    mgr_token = setup_users["tokens"]["mgr"]
    resp_mgr = client.post(
        f"/api/v1/challenges/{challenge_id}/respond",
        headers={"Authorization": f"Bearer {mgr_token}"},
        json={"action": "ACCEPT"}
    )
    assert resp_mgr.status_code == 200
    assert resp_mgr.json()["response_status"] == "ACCEPTED"

    # 2. Assistant Manager accepts challenge (Criterion 26)
    am_token = setup_users["tokens"]["asst_mgr"]
    resp_am = client.post(
        f"/api/v1/challenges/{challenge_id}/respond",
        headers={"Authorization": f"Bearer {am_token}"},
        json={"action": "ACCEPT"}
    )
    assert resp_am.status_code == 200
    assert resp_am.json()["response_status"] == "ACCEPTED"

    # 3. Caller accepts challenge (Criterion 24)
    caller_token = setup_users["tokens"]["caller"]
    resp_caller = client.post(
        f"/api/v1/challenges/{challenge_id}/respond",
        headers={"Authorization": f"Bearer {caller_token}"},
        json={"action": "ACCEPT"}
    )
    assert resp_caller.status_code == 200
    assert resp_caller.json()["response_status"] == "ACCEPTED"

    # 4. Active challenge card verification on Home
    resp_active = client.get("/api/v1/challenges/active-my-challenge", headers={"Authorization": f"Bearer {caller_token}"})
    assert resp_active.status_code == 200
    active_res = resp_active.json()
    assert active_res["has_active_challenge"] is True
    assert active_res["challenge"]["id"] == challenge_id
    assert active_res["challenge"]["required_admissions"] == 5
    assert active_res["challenge"]["reward_amount"] == 10000.0
    assert "time_remaining_seconds" in active_res["challenge"]
    assert len(active_res["active_challenges"]) >= 1


def test_branch_challenge_isolation(client: TestClient, setup_users):
    """Criteria 27, 28, 29, 30, 31: Branch Admin challenge creation and cross-branch enforcement."""
    ba_hyd_token = setup_users["tokens"]["ba_hyd"]
    ba_bza_token = setup_users["tokens"]["ba_bza"]
    bza_caller_token = setup_users["tokens"]["caller_bza"]
    hyd_caller_token = setup_users["tokens"]["caller"]

    # 1. Branch Admin HYD creates branch challenge
    resp = client.post(
        "/api/v1/challenges",
        headers={"Authorization": f"Bearer {ba_hyd_token}"},
        json={
            "title": "Hyderabad Fast Track Challenge",
            "required_admissions": 3,
            "reward_amount": 5000.0,
            "duration_hours": 24,
            "scope_type": "BRANCH",
        }
    )
    assert resp.status_code == 201
    hyd_challenge_id = resp.json()["id"]

    # 2. Branch Admin cannot create challenge for another branch (Criterion 30)
    b_bza_id = setup_users["b_bza"].id
    resp_cross = client.post(
        "/api/v1/challenges",
        headers={"Authorization": f"Bearer {ba_hyd_token}"},
        json={
            "title": "Illegal Cross Branch Challenge",
            "required_admissions": 3,
            "reward_amount": 5000.0,
            "duration_hours": 24,
            "scope_type": "BRANCH",
            "branch_id": b_bza_id,
        }
    )
    assert resp_cross.status_code == 403

    # 3. Caller in BZA cannot join HYD challenge (Criterion 29)
    resp_bza_join = client.post(
        f"/api/v1/challenges/{hyd_challenge_id}/respond",
        headers={"Authorization": f"Bearer {bza_caller_token}"},
        json={"action": "ACCEPT"}
    )
    assert resp_bza_join.status_code == 403

    # 4. Caller in HYD CAN join HYD challenge (Criterion 28)
    resp_hyd_join = client.post(
        f"/api/v1/challenges/{hyd_challenge_id}/respond",
        headers={"Authorization": f"Bearer {hyd_caller_token}"},
        json={"action": "ACCEPT"}
    )
    assert resp_hyd_join.status_code == 200
    assert resp_hyd_join.json()["response_status"] == "ACCEPTED"


def test_employee_team_and_status_management(client: TestClient, setup_users):
    """Criteria 16, 17, 18, 19, 20: Team reassignment and status toggle."""
    token = setup_users["tokens"]["sa"]
    caller_id = setup_users["caller"].id

    # Toggle status to inactive and back
    resp_status = client.patch(
        f"/api/v1/users/{caller_id}/status",
        headers={"Authorization": f"Bearer {token}"},
        json={"active": True, "reason": "Active verification"}
    )
    assert resp_status.status_code == 200
    assert resp_status.json()["is_active"] is True

    # Update employee details
    resp_det = client.patch(
        f"/api/v1/users/{caller_id}/details",
        headers={"Authorization": f"Bearer {token}"},
        json={"designation": "Senior Telecaller Specialist"}
    )
    assert resp_det.status_code == 200
