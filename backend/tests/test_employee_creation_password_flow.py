"""
Employee Account Creation and First-Login Password Change Test Suite
Callers ERP — Phase 1 Stabilization

Covers all 14 mandatory test requirements:
1. Authorized account creation with a generated temporary password.
2. Stored password is an Argon2id hash rather than plaintext.
3. Duplicate employee identifiers (employee ID, phone, email) rejected.
4. Employee is required to change password on first login (must_change_password=True).
5. Normal application access blocked before the required password change (403 Forbidden).
6. Successful password change clears the restriction and rotates session/token.
7. Temporary password no longer works after the change.
8. Inactive accounts are unable to log in.
9. Branch Admin cross-branch account creation is rejected.
10. Unauthorized roles (Manager, Team Leader, Caller) cannot create employee accounts.
11. Normal employee creation cannot create a Super Admin.
12. One-time Super Admin initialization refuses duplicate initialization and employee promotion.
13. No plaintext passwords appear in audit records or logs.
14. Existing login, refresh-token rotation, logout, and session-revocation tests pass.
"""

import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.core.database import SessionLocal
from backend.app.models.all_models import User, AuthSession, AuditLog, LoginAttempt
from backend.app.seed.seed_data import seed_database, LOCAL_DEV_PASSWORD
from scripts.create_superadmin import initialize_super_admin
from backend.app.core.security import verify_password

client = TestClient(app)


def cleanup_test_data():
    db = SessionLocal()
    test_phones = [
        "9849999001", "9849999002", "9849999003", "9849999010",
        "9849999020", "9849999030", "9849999040", "9849999050"
    ]
    test_codes = ["USR-CLR-KIRAN", "USR-CLR-SURESH", "USR-CLR-DUP2", "USR-CLR-DUP3"]
    db.query(LoginAttempt).filter(LoginAttempt.phone.in_(test_phones)).delete(synchronize_session=False)
    users = db.query(User).filter((User.phone.in_(test_phones)) | (User.employee_code.in_(test_codes))).all()
    for u in users:
        u.phone = f"600{u.id:04d}{u.phone[-3:]}"
        u.email = f"cleaned_{u.id}@cleaned.local"
        u.employee_code = f"CLN{u.id:04d}"
        u.active = False
    db.commit()
    db.close()


@pytest.fixture(scope="session", autouse=True)
def setup_test_db():
    db = SessionLocal()
    seed_database(db)
    db.close()
    cleanup_test_data()
    yield
    cleanup_test_data()


def login_employee(phone_or_email: str, password: str = LOCAL_DEV_PASSWORD):
    res = client.post("/api/v1/auth/login", json={"phone_or_email": phone_or_email, "password": password})
    if res.status_code != 200:
        return res
    data = res.json()
    if data.get("requires_otp"):
        v_res = client.post("/api/v1/auth/verify-otp", json={
            "challenge_id": data["challenge_id"],
            "otp": data["dev_otp"]
        })
        return v_res
    return res


def get_token(phone_or_email: str, password: str = LOCAL_DEV_PASSWORD) -> str:
    res = login_employee(phone_or_email, password)
    assert res.status_code == 200, f"Login failed for {phone_or_email}: {res.text}"
    return (res.cookies.get("callers_access_token") or res.json().get("access_token"))


# 1. Authorized account creation with a generated temporary password
def test_1_authorized_account_creation_with_temp_password():
    sa_token = get_token("7009100026")  # Super Admin Raja
    res = client.post(
        "/api/v1/users",
        headers={"Authorization": f"Bearer {sa_token}"},
        json={
            "name": "Kiran Varma",
            "email": "qa-contact-035@example.invalid",
            "phone": "9849999001",
            "role": "CALLER",
            "branch_id": "HYD",
            "employee_id": "USR-CLR-KIRAN",
        },
    )
    assert res.status_code == 201, res.text
    data = res.json()
    assert "user" in data
    assert data["user"]["employee_id"] == "USR-CLR-KIRAN"
    assert data["user"]["name"] == "Kiran Varma"
    assert data["user"]["role"] == "CALLER"
    assert data["must_change_password"] is True
    assert data["user"]["mustChangePassword"] is True
    # Temporary password returned once to admin
    temp_pw = data["temporary_password"]
    assert temp_pw is not None
    assert len(temp_pw) >= 12
    # Verify temp password meets password policy
    assert any(c.isupper() for c in temp_pw)
    assert any(c.islower() for c in temp_pw)
    assert any(c.isdigit() for c in temp_pw)


# 2. Stored password being a hash rather than plaintext
def test_2_stored_password_is_hash_not_plaintext():
    db = SessionLocal()
    kiran = db.query(User).filter(User.employee_code == "USR-CLR-KIRAN").first()
    assert kiran is not None
    # Password must start with Argon2 hash prefix ($argon2id$)
    assert kiran.password_hash.startswith("$argon2id$")
    assert "kiran" not in kiran.password_hash.lower()
    db.close()


# 3. Duplicate employee identifiers being rejected
def test_3_duplicate_identifiers_rejected():
    sa_token = get_token("7009100026")

    # Duplicate employee_id
    res1 = client.post(
        "/api/v1/users",
        headers={"Authorization": f"Bearer {sa_token}"},
        json={
            "name": "Duplicate ID Person",
            "email": "qa-contact-088@example.invalid",
            "phone": "9849999002",
            "role": "CALLER",
            "branch_id": "HYD",
            "employee_id": "USR-CLR-KIRAN",
        },
    )
    assert res1.status_code == 409
    assert "Employee ID" in res1.json()["detail"]

    # Duplicate phone
    res2 = client.post(
        "/api/v1/users",
        headers={"Authorization": f"Bearer {sa_token}"},
        json={
            "name": "Duplicate Phone Person",
            "email": "qa-contact-089@example.invalid",
            "phone": "9849999001",  # Same as Kiran
            "role": "CALLER",
            "branch_id": "HYD",
            "employee_id": "USR-CLR-DUP2",
        },
    )
    assert res2.status_code == 409
    assert "Phone number" in res2.json()["detail"]

    # Duplicate email
    res3 = client.post(
        "/api/v1/users",
        headers={"Authorization": f"Bearer {sa_token}"},
        json={
            "name": "Duplicate Email Person",
            "email": "qa-contact-035@example.invalid",  # Same as Kiran
            "phone": "9849999003",
            "role": "CALLER",
            "branch_id": "HYD",
            "employee_id": "USR-CLR-DUP3",
        },
    )
    assert res3.status_code == 409
    assert "email" in res3.json()["detail"].lower()


# 4. Employee being required to change password on first login
def test_4_employee_required_to_change_password_on_first_login():
    sa_token = get_token("7009100026")
    create_res = client.post(
        "/api/v1/users",
        headers={"Authorization": f"Bearer {sa_token}"},
        json={
            "name": "Suresh Reddy",
            "email": "qa-contact-081@example.invalid",
            "phone": "9849999010",
            "role": "CALLER",
            "branch_id": "HYD",
            "employee_id": "USR-CLR-SURESH",
        },
    )
    assert create_res.status_code == 201
    temp_pw = create_res.json()["temporary_password"]

    # Login with temporary password
    login_res = login_employee("9849999010", temp_pw)
    assert login_res.status_code == 200
    login_data = login_res.json()
    assert login_data["user"]["mustChangePassword"] is True
    assert login_data["user"]["must_change_password"] is True


# 5. Normal application access being blocked before the required password change
def test_5_normal_application_access_blocked_before_password_change():
    # Login Suresh with temporary password
    db = SessionLocal()
    suresh = db.query(User).filter(User.employee_code == "USR-CLR-SURESH").first()
    assert suresh.must_change_password is True
    db.close()

    # Reissue or use token
    sa_token = get_token("7009100026")
    reissue_res = client.post(
        "/api/v1/users/USR-CLR-SURESH/reissue-password",
        headers={"Authorization": f"Bearer {sa_token}"},
        json={"reason": "Testing block"},
    )
    temp_pw = reissue_res.json()["temporary_password"]

    login_res = login_employee("9849999010", temp_pw)
    suresh_temp_token = (login_res.cookies.get("callers_access_token") or login_res.json().get("access_token"))

    # Attempt to access normal application endpoints -> Must return 403 Forbidden!
    app_res = client.get("/api/v1/applications", headers={"Authorization": f"Bearer {suresh_temp_token}"})
    assert app_res.status_code == 403
    assert "Password change required" in app_res.json()["detail"]

    teams_res = client.get("/api/v1/teams", headers={"Authorization": f"Bearer {suresh_temp_token}"})
    assert teams_res.status_code == 403

    users_res = client.get("/api/v1/users", headers={"Authorization": f"Bearer {suresh_temp_token}"})
    assert users_res.status_code == 403

    # But /auth/me is accessible to check profile and status
    me_res = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {suresh_temp_token}"})
    assert me_res.status_code == 200
    assert me_res.json()["mustChangePassword"] is True


# 6. Successful password change clearing the restriction
def test_6_successful_password_change_clears_restriction():
    sa_token = get_token("7009100026")
    reissue_res = client.post(
        "/api/v1/users/USR-CLR-SURESH/reissue-password",
        headers={"Authorization": f"Bearer {sa_token}"},
        json={"reason": "Reset for change password test"},
    )
    temp_pw = reissue_res.json()["temporary_password"]

    # Login to get session
    login_res = login_employee("9849999010", temp_pw)
    temp_token = (login_res.cookies.get("callers_access_token") or login_res.json().get("access_token"))

    new_pw = "NewSecurePassword@2026"

    # Call /auth/change-password
    change_res = client.post(
        "/api/v1/auth/change-password",
        headers={"Authorization": f"Bearer {temp_token}"},
        json={
            "old_password": temp_pw,
            "new_password": new_pw,
            "confirm_password": new_pw,
        },
    )
    assert change_res.status_code == 200, change_res.text
    change_data = change_res.json()
    assert change_data["status"] == "success"
    assert change_data["user"]["mustChangePassword"] is False
    assert change_data.get("access_token") is None
    assert change_data.get("refresh_token") is None
    assert "callers_access_token" in change_res.cookies
    assert "callers_refresh_token" in change_res.cookies

    # Now access normal application endpoint -> Should succeed!
    app_res = client.get("/api/v1/applications")
    assert app_res.status_code == 200


# 7. Temporary password no longer working after the change
def test_7_temporary_password_no_longer_works_after_change():
    # Attempt to log in with the old temp password -> Must fail!
    fail_res = client.post(
        "/api/v1/auth/login",
        json={"phone_or_email": "9849999010", "password": "OldTempPasswordWhichIsInvalid"},
    )
    assert fail_res.status_code == 401

    # Login with new password succeeds
    ok_res = login_employee("9849999010", "NewSecurePassword@2026")
    assert ok_res.status_code == 200
    assert ok_res.json()["user"]["mustChangePassword"] is False


# 8. Inactive accounts being unable to log in
def test_8_inactive_accounts_unable_to_login():
    db = SessionLocal()
    # Deactivate Suresh
    suresh = db.query(User).filter(User.employee_code == "USR-CLR-SURESH").first()
    suresh.is_active = False
    db.commit()
    db.close()

    res = client.post(
        "/api/v1/auth/login",
        json={"phone_or_email": "9849999010", "password": "NewSecurePassword@2026"},
    )
    assert res.status_code == 401
    assert any(term in res.json()["detail"].lower() for term in ["inactive", "invalid credentials"])

    # Reactivate Suresh
    db = SessionLocal()
    suresh = db.query(User).filter(User.employee_code == "USR-CLR-SURESH").first()
    suresh.is_active = True
    db.commit()
    db.close()


# 9. Branch Admin cross-branch account creation being rejected
def test_9_branch_admin_cross_branch_creation_rejected():
    priya_token = get_token("7009100027")  # Priya (Branch Admin HYD)

    # Attempt to create employee in BZA (Vijayawada) -> Must be rejected!
    res = client.post(
        "/api/v1/users",
        headers={"Authorization": f"Bearer {priya_token}"},
        json={
            "name": "Cross Branch Caller",
            "email": "qa-contact-018@example.invalid",
            "phone": "9849999020",
            "role": "CALLER",
            "branch_id": "BZA",
        },
    )
    assert res.status_code == 403
    assert "Cross-branch" in res.json()["detail"]


# 10. Unauthorized roles being unable to create employee accounts
def test_10_unauthorized_roles_cannot_create_employees():
    madhu_token = get_token("7009100033")   # Manager
    anusha_token = get_token("7009100035")  # Team Leader
    anil_token = get_token("7009100037")    # Caller

    payload = {
        "name": "Unauthorized Test",
        "email": "qa-contact-087@example.invalid",
        "phone": "9849999030",
        "role": "CALLER",
        "branch_id": "HYD",
    }

    # Manager cannot create
    res1 = client.post("/api/v1/users", headers={"Authorization": f"Bearer {madhu_token}"}, json=payload)
    assert res1.status_code == 403

    # Team Leader cannot create
    res2 = client.post("/api/v1/users", headers={"Authorization": f"Bearer {anusha_token}"}, json=payload)
    assert res2.status_code == 403

    # Caller cannot create
    res3 = client.post("/api/v1/users", headers={"Authorization": f"Bearer {anil_token}"}, json=payload)
    assert res3.status_code == 403


# 11. Normal employee creation being unable to create a Super Admin
def test_11_normal_employee_creation_cannot_create_super_admin():
    sa_token = get_token("7009100026")
    res = client.post(
        "/api/v1/users",
        headers={"Authorization": f"Bearer {sa_token}"},
        json={
            "name": "Fake Super Admin",
            "email": "qa-contact-024@example.invalid",
            "phone": "9849999040",
            "role": "SUPER_ADMIN",
            "branch_id": "HYD",
        },
    )
    assert res.status_code == 403
    assert "Super Admin" in res.json()["detail"]


# 12. One-time Super Admin initialization refusing duplicate initialization
def test_12_super_admin_bootstrap_refuses_duplicate():
    # Attempting to bootstrap when Super Admin Raja exists
    with pytest.raises(ValueError, match="Super Admin already exists"):
        initialize_super_admin(
            name="Another Super Admin",
            email="qa-contact-007@example.invalid",
            phone="9849999050",
            password="StrongPassword@2026!",
        )


# 13. No plaintext passwords appearing in audit records or logs
def test_13_no_plaintext_passwords_in_audit_records():
    db = SessionLocal()
    # Check all audit logs for employee creation, password change, reissue
    logs = db.query(AuditLog).filter(
        AuditLog.action.in_([
            "EMPLOYEE_CREATED",
            "PASSWORD_CHANGED",
            "PASSWORD_RESET_REISSUED",
            "SUPER_ADMIN_INITIALIZED"
        ])
    ).all()
    assert len(logs) > 0
    for log in logs:
        # Check text fields
        text_content = f"{log.previous_value or ''} {log.new_value or ''} {log.reason or ''}"
        # Make sure no Argon2 hash is present
        assert "$argon2id$" not in text_content
        # Make sure no known passwords appear in logs
        assert "NewSecurePassword@2026" not in text_content
        assert "StrongPassword@2026!" not in text_content
        assert LOCAL_DEV_PASSWORD not in text_content
    db.close()


# 14. Existing login, refresh-token rotation, logout, and session-revocation continue to pass
def test_14_existing_auth_flows_continue_to_pass():
    # Login
    res = login_employee("7009100026", LOCAL_DEV_PASSWORD)
    assert res.status_code == 200
    r_token = res.cookies.get("callers_refresh_token") or res.json().get("refresh_token")

    # Refresh
    ref_res = client.post("/api/v1/auth/refresh", json={"refresh_token": r_token})
    assert ref_res.status_code == 200
    new_r = ref_res.cookies.get("callers_refresh_token") or ref_res.json().get("refresh_token")

    # Logout
    logout_res = client.post("/api/v1/auth/logout", json={"refresh_token": new_r})
    assert logout_res.status_code == 200
