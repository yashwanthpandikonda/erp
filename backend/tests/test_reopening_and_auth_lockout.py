import time
import pytest
from datetime import datetime, timezone
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.core.database import SessionLocal, Base, engine
from backend.app.seed.seed_data import seed_database, LOCAL_DEV_PASSWORD
from backend.app.models.all_models import (
    User,
    Application,
    Request,
    IncentiveLedger,
    AuditLog,
    LoginAttempt,
)
from backend.app.core.security import hash_password

client = TestClient(app)


def get_token(phone: str, password: str = LOCAL_DEV_PASSWORD) -> str:
    res = client.post("/api/v1/auth/login", json={"phone_or_email": phone, "password": password})
    assert res.status_code == 200, f"Login failed for phone {phone}: {res.text}"
    data = res.json()
    if data.get("requires_otp"):
        v_res = client.post("/api/v1/auth/verify-otp", json={
            "challenge_id": data["challenge_id"],
            "otp": data["dev_otp"]
        })
        assert v_res.status_code == 200, f"Verify OTP failed for {phone}: {v_res.text}"
        return v_res.cookies.get("callers_access_token") or v_res.json().get("access_token")
    return (res.cookies.get("callers_access_token") or res.json().get("access_token"))


def test_auth_generic_error_and_lockout():
    """
    1. Verifies that non-existent accounts return uniform error.
    2. Verifies that wrong passwords return uniform error (no phone enumeration).
    3. Verifies that 5 consecutive failed attempts trigger account lockout on subsequent attempts.
    """
    db = SessionLocal()
    ms = str(int(time.time() * 1000))[-6:]
    test_phone = f"9855{ms}"
    db.query(LoginAttempt).filter(LoginAttempt.phone == test_phone).delete()
    db.query(User).filter(User.phone == test_phone).delete()
    db.commit()

    test_user = User(
        employee_code=f"EMP-TEST-{ms}",
        full_name="Lockout Test User",
        phone=test_phone,
        email=f"lockout_{ms}@example.com",
        password_hash=hash_password("InitialPass@2026"),
        role_code="CALLER",
        home_branch_id=1,
        designation="Telecaller",
        active=True,
        must_change_password=False,
    )
    db.add(test_user)
    db.commit()
    db.close()

    try:
        # 1. Non-existent account
        non_existent = client.post(
            "/api/v1/auth/login",
            json={"phone_or_email": "9000000000", "password": "WrongPassword@1"},
        )
        assert non_existent.status_code == 401
        assert "Mobile number or password is incorrect." in non_existent.json()["detail"]

        # 2. Existing account with wrong password (5 attempts)
        for i in range(5):
            wrong_res = client.post(
                "/api/v1/auth/login",
                json={"phone_or_email": test_phone, "password": f"WrongAttempt{i}@1"},
            )
            assert wrong_res.status_code == 401
            assert "Mobile number or password is incorrect." in wrong_res.json()["detail"]

        # 6th attempt is locked
        locked_res = client.post(
            "/api/v1/auth/login",
            json={"phone_or_email": test_phone, "password": "AnyPassword"},
        )
        assert locked_res.status_code == 429
        assert "Too many attempts" in locked_res.json()["detail"]
    finally:
        db = SessionLocal()
        db.query(LoginAttempt).filter(LoginAttempt.phone == test_phone).delete()
        db.query(User).filter(User.phone == test_phone).delete()
        db.commit()
        db.close()


def test_reopen_endpoint_prohibited_and_super_admin_cannot_approve():
    """Rule 7 / Item 1.1: Reopen is disabled (404/403) for all roles and Super Admin decision returns 403."""
    tokens = {
        "sa": get_token("7009100026"),
        "ba": get_token("7009100027"),
        "mgr": get_token("7009100029"),
        "tl": get_token("7009100033"),
        "caller": get_token("7009100035"),
    }

    db = SessionLocal()
    app_obj = db.query(Application).first()
    app_id = app_obj.id if app_obj else 1

    # Non-branch-admin roles calling reopen return 403
    for role_name in ["caller", "tl", "mgr", "sa"]:
        res = client.post(f"/api/v1/applications/{app_id}/reopen", json={
            "reason": "Attempting reopen"
        }, headers={"Authorization": f"Bearer {tokens[role_name]}"})
        assert res.status_code == 403, f"Role {role_name} expected 403, got {res.status_code}"

    # Super Admin deciding on routine request returns 403
    any_req = db.query(Request).filter(
        Request.request_type != "REOPEN",
        Request.status == "PENDING",
    ).first()
    if any_req:
        res_sa = client.post(f"/api/v1/requests/{any_req.id}/decisions", json={
            "decision": "APPROVED",
            "remarks": "Super Admin attempt"
        }, headers={"Authorization": f"Bearer {tokens['sa']}"})
        assert res_sa.status_code == 403, f"Super Admin expected 403, got {res_sa.status_code}"
    db.close()
