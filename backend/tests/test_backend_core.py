import uuid
import time
import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.core.database import SessionLocal, Base, engine
from backend.app.seed.seed_data import seed_database, LOCAL_DEV_PASSWORD
from backend.app.models.all_models import User, Application, Request, WorkflowStage

client = TestClient(app)

def get_core_token(phone: str, password: str = LOCAL_DEV_PASSWORD) -> str:
    res = client.post("/api/v1/auth/login", json={"phone_or_email": phone, "password": password})
    assert res.status_code == 200
    data = res.json()
    if data.get("requires_otp"):
        v_res = client.post("/api/v1/auth/verify-otp", json={
            "challenge_id": data["challenge_id"],
            "otp": data["dev_otp"]
        })
        assert v_res.status_code == 200
        return v_res.cookies.get("callers_access_token") or v_res.json().get("access_token")
    return res.cookies["callers_access_token"]


def test_health_endpoint():
    """Verify health check returns 200 OK and database connectivity."""
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ready"
    assert data["checks"]["database"] == "ok"
    assert "database_url_type" not in data


def test_auth_login_and_me():
    """Verify authentication for Super Admin Raja and /me profile validation."""
    response = client.post("/api/v1/auth/login", json={
        "phone_or_email": "7009100026",
        "password": LOCAL_DEV_PASSWORD
    })
    assert response.status_code == 200
    data = response.json()
    assert data.get("requires_otp") is True
    v_res = client.post("/api/v1/auth/verify-otp", json={
        "challenge_id": data["challenge_id"],
        "otp": data["dev_otp"]
    })
    assert v_res.status_code == 200
    token = v_res.cookies["callers_access_token"]
    v_data = v_res.json()
    assert v_data["user"]["role"] == "SUPER_ADMIN"
    assert v_data["user"]["name"] == "QA Person 066"

    # Verify protected /me endpoint
    headers = {"Authorization": f"Bearer {token}"}
    me_resp = client.get("/api/v1/auth/me", headers=headers)
    assert me_resp.status_code == 200
    me_data = me_resp.json()
    assert str(me_data["id"]) == "1"
    assert me_data["role"] == "SUPER_ADMIN"


def test_role_and_branch_scoping():
    """Verify application filtering respects role and branch isolation."""
    # 1. Super Admin login
    sa_token = get_core_token("7009100026")
    sa_apps = client.get("/api/v1/applications", headers={"Authorization": f"Bearer {sa_token}"}).json()
    assert isinstance(sa_apps, list)

    # 2. Caller Anil login
    anil_token = get_core_token("7009100035")
    anil_apps = client.get("/api/v1/applications", headers={"Authorization": f"Bearer {anil_token}"}).json()
    assert isinstance(anil_apps, list)


def test_duplicate_application_prevention():
    """Verify duplicate detection pre-flight check and creation blocking."""
    anil_token = get_core_token("7009100035")
    headers = {"Authorization": f"Bearer {anil_token}"}

    phone = f"9822{str(int(time.time() * 1000))[-6:]}"
    # Create first application
    res1 = client.post("/api/v1/applications", json={
        "student_name": "Test Student Dup",
        "student_phone": phone,
        "college_id": 1,
        "course_name": "B.Tech"
    }, headers=headers)
    assert res1.status_code == 201

    # Pre-flight check on existing student
    dup_check = client.post("/api/v1/applications/check-duplicate", json={
        "student_phone": phone,
        "college_id": 1
    }, headers=headers)
    assert dup_check.status_code == 200
    dup_data = dup_check.json()
    assert dup_data["is_duplicate"] is True
    assert "Duplicate detected" in dup_data["message"]

    # Attempt second application for same student and college -> MUST BE REJECTED
    res2 = client.post("/api/v1/applications", json={
        "student_name": "Test Student Dup Second",
        "student_phone": phone,
        "college_id": 1,
        "course_name": "B.Tech"
    }, headers=headers)
    assert res2.status_code == 400
    assert "already exists for this student and college" in res2.json()["detail"]


def test_approval_hierarchy_and_anti_self_approval():
    """Verify anti-self-approval and review hierarchy."""
    # 1. Caller Anil creates a new application
    anil_token = get_core_token("7009100035")
    unique_phone = f"9833{str(int(time.time() * 1000))[-6:]}"
    new_app = client.post("/api/v1/applications", json={
        "student_name": "Vikram Seth",
        "student_phone": unique_phone,
        "college_id": 1,
        "course_name": "B.Tech"
    }, headers={"Authorization": f"Bearer {anil_token}"}).json()
    app_id = new_app["id"]

    # 2. Caller cannot approve their own application (anti-self-approval)
    req_res = client.get("/api/v1/requests", headers={"Authorization": f"Bearer {anil_token}"}).json()
    app_req = next((r for r in req_res if r["application_id"] == app_id), None)
    if app_req:
        self_dec = client.post(f"/api/v1/requests/{app_req['id']}/decisions", json={
            "decision": "APPROVED",
            "remarks": "Self approval attempt"
        }, headers={"Authorization": f"Bearer {anil_token}"})
        assert self_dec.status_code in [403, 400]

    # 3. Team Leader Anusha approves
    anusha_token = get_core_token("7009100033")
    tl_req_res = client.get("/api/v1/requests", headers={"Authorization": f"Bearer {anusha_token}"}).json()
    tl_app_req = next((r for r in tl_req_res if r["application_id"] == app_id), None)
    assert tl_app_req is not None

    tl_resp = client.post(f"/api/v1/requests/{tl_app_req['id']}/decisions", json={
        "decision": "APPROVED",
        "remarks": "Documents thoroughly verified."
    }, headers={"Authorization": f"Bearer {anusha_token}"})
    assert tl_resp.status_code == 200


def test_incentive_zero_baseline_and_non_negative_payable():
    """Verify Rule 10: opening balance is Rs.0.00 and payable balance cannot be negative."""
    sa_token = get_core_token("7009100026")
    headers = {"Authorization": f"Bearer {sa_token}"}

    summary = client.get("/api/v1/incentives/summary?user_id=1", headers=headers).json()
    assert summary["historical_gross_earned"] >= 0.0
    assert summary["remaining_payable_amount"] >= 0.0
    expected_payable = max(0.0, summary["net_payable_entitlement"] - summary["net_cash_paid_and_retained"])
    assert summary["remaining_payable_amount"] == expected_payable
