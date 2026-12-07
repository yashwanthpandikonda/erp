from datetime import datetime, timedelta, timezone
import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.core.database import SessionLocal
from backend.app.models.all_models import AuthSession, User
from backend.app.seed.seed_data import seed_database, LOCAL_DEV_PASSWORD
from backend.app.core.security import hash_refresh_token

client = TestClient(app)


@pytest.fixture(scope="session", autouse=True)
def setup_auth_db():
    db = SessionLocal()
    seed_database(db)
    db.close()
    yield



def complete_login(phone: str, password: str = LOCAL_DEV_PASSWORD):
    res = client.post("/api/v1/auth/login", json={"phone_or_email": phone, "password": password})
    assert res.status_code == 200, f"Login failed for {phone}: {res.text}"
    data = res.json()
    if data.get("requires_otp"):
        v_res = client.post("/api/v1/auth/verify-otp", json={
            "challenge_id": data["challenge_id"],
            "otp": data["dev_otp"]
        })
        assert v_res.status_code == 200, f"Verify OTP failed for {phone}: {v_res.text}"
        return v_res
    return res


def test_login_creates_session_and_returns_tokens():
    res = complete_login("7009100026", LOCAL_DEV_PASSWORD)
    assert res.status_code == 200
    data = res.json()
    assert "callers_access_token" in res.cookies
    assert "callers_refresh_token" in res.cookies
    assert data["token_type"] == "cookie"
    assert data["access_token"] is None
    db = SessionLocal()
    user = db.query(User).filter(User.phone == "7009100026").first()
    assert data["user"]["id"] == str(user.id)

    # Verify session in DB
    raw_refresh = res.cookies["callers_refresh_token"]
    refresh_hash = hash_refresh_token(raw_refresh)
    session = db.query(AuthSession).filter(AuthSession.refresh_token_hash == refresh_hash).first()
    assert session is not None
    assert session.user_id == user.id
    assert session.revoked_at is None
    db.close()


def test_refresh_token_rotation_succeeds():
    # 1. Login
    login_res = complete_login("7009100027", LOCAL_DEV_PASSWORD)
    assert login_res.status_code == 200
    r1 = login_res.cookies["callers_refresh_token"]
    a1 = login_res.cookies["callers_access_token"]

    # 2. Refresh with r1 -> should rotate and return r2
    ref_res = client.post("/api/v1/auth/refresh", json={"refresh_token": r1})
    assert ref_res.status_code == 200
    r2 = ref_res.cookies["callers_refresh_token"]
    a2 = ref_res.cookies["callers_access_token"]
    assert r2 != r1
    assert a2 != a1

    # 3. Verify in DB: r1 is revoked, r2 is active
    db = SessionLocal()
    s1 = db.query(AuthSession).filter(AuthSession.refresh_token_hash == hash_refresh_token(r1)).first()
    s2 = db.query(AuthSession).filter(AuthSession.refresh_token_hash == hash_refresh_token(r2)).first()
    assert s1.revoked_at is not None
    assert s2.revoked_at is None
    db.close()

    # 4. Refresh with r2 -> should succeed and rotate to r3
    ref2_res = client.post("/api/v1/auth/refresh", json={"refresh_token": r2})
    assert ref2_res.status_code == 200
    r3 = ref2_res.cookies["callers_refresh_token"]
    assert r3 != r2


def test_revoked_refresh_token_reuse_rejected():
    # 1. Login
    login_res = complete_login("7009100033", LOCAL_DEV_PASSWORD)
    r1 = login_res.cookies["callers_refresh_token"]

    # 2. Rotate r1 -> returns r2 (r1 is now revoked)
    client.post("/api/v1/auth/refresh", json={"refresh_token": r1})

    # 3. Attempting to reuse r1 must fail with 401
    reuse_res = client.post("/api/v1/auth/refresh", json={"refresh_token": r1})
    assert reuse_res.status_code == 401
    assert "reuse detected" in reuse_res.json()["detail"].lower() or "revoked" in reuse_res.json()["detail"].lower()


def test_expired_refresh_token_rejected():
    # 1. Login
    login_res = complete_login("7009100035", LOCAL_DEV_PASSWORD)
    r1 = login_res.cookies["callers_refresh_token"]

    # 2. Backdate expiration in DB to simulate expired token
    db = SessionLocal()
    s = db.query(AuthSession).filter(AuthSession.refresh_token_hash == hash_refresh_token(r1)).first()
    s.expires_at = datetime.now(timezone.utc) - timedelta(days=1)
    db.commit()
    db.close()

    # 3. Attempt refresh -> 401 expired
    exp_res = client.post("/api/v1/auth/refresh", json={"refresh_token": r1})
    assert exp_res.status_code == 401
    assert "expired" in exp_res.json()["detail"].lower()


def test_logout_revokes_session():
    # 1. Login
    login_res = complete_login("7009100036", LOCAL_DEV_PASSWORD)
    r1 = login_res.cookies["callers_refresh_token"]

    # 2. Logout
    logout_res = client.post("/api/v1/auth/logout", json={"refresh_token": r1})
    assert logout_res.status_code == 200
    assert logout_res.json()["success"] is True

    # 3. Refresh with r1 must now fail
    ref_res = client.post("/api/v1/auth/refresh", json={"refresh_token": r1})
    assert ref_res.status_code == 401


def test_sessions_listing_and_revoke_all():
    # 1. Login to get access token
    login_res = complete_login("7009100026", LOCAL_DEV_PASSWORD)
    access_token = (login_res.cookies.get("callers_access_token") or login_res.json().get("access_token"))
    refresh_token = login_res.cookies["callers_refresh_token"]
    headers = {"Authorization": f"Bearer {access_token}"}

    # 2. List sessions
    list_res = client.get("/api/v1/auth/sessions", headers=headers)
    assert list_res.status_code == 200
    sessions = list_res.json()
    assert len(sessions) >= 1
    assert any(s["is_active"] for s in sessions)

    # 3. Revoke all other sessions
    revoke_res = client.post("/api/v1/auth/sessions/revoke-all", headers=headers)
    assert revoke_res.status_code == 200
    assert revoke_res.json()["success"] is True

    # 4. Old refresh token must be rejected
    ref_fail = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_token})
    assert ref_fail.status_code == 401


def test_security_cookie_secure_in_production(monkeypatch):
    """3(a): In production, cookies must have Secure=True."""
    from backend.app.core.config import settings
    from backend.app.api.v1.auth import set_auth_cookies
    from fastapi import Response

    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    assert settings.cookie_secure is True

    res = Response()
    set_auth_cookies(res, "test_access_token", "test_refresh_token")
    raw_cookies = res.raw_headers
    combined = " ".join(str(h) for h in raw_cookies).lower()
    assert "secure" in combined


def test_security_csrf_protection_for_cookie_auth():
    """3(b): CSRF protection is active for cookie-authenticated mutating requests (POST/PUT/PATCH/DELETE)."""
    # 1. Login to get cookies
    login_res = complete_login("7009100026", LOCAL_DEV_PASSWORD)
    assert login_res.status_code == 200
    access_cookie = login_res.cookies.get("callers_access_token")
    csrf_cookie = login_res.cookies.get("callers_csrf_token")
    assert access_cookie is not None
    assert csrf_cookie is not None

    client.cookies.set("callers_access_token", access_cookie)
    client.cookies.set("callers_csrf_token", csrf_cookie)

    # Request without CSRF header -> 403
    res_no_csrf = client.post("/api/v1/auth/sessions/revoke-all")
    assert res_no_csrf.status_code == 403
    assert "CSRF token validation failed" in res_no_csrf.json()["detail"]

    # Request with mismatched CSRF header -> 403
    res_bad_csrf = client.post("/api/v1/auth/sessions/revoke-all", headers={"X-CSRF-Token": "invalid_csrf_token"})
    assert res_bad_csrf.status_code == 403
    assert "CSRF token validation failed" in res_bad_csrf.json()["detail"]

    # Request with matching CSRF header -> 200
    res_valid_csrf = client.post("/api/v1/auth/sessions/revoke-all", headers={"X-CSRF-Token": csrf_cookie})
    assert res_valid_csrf.status_code == 200
    client.cookies.clear()


def test_security_bearer_fallback_disabled_in_production(monkeypatch):
    """3(c): The Bearer-header login fallback is disabled in production."""
    from backend.app.core.config import settings
    login_res = complete_login("7009100026", LOCAL_DEV_PASSWORD)
    token = (login_res.cookies.get("callers_access_token") or login_res.json().get("access_token"))

    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    client.cookies.clear()

    # Bearer header alone must be ignored and return 401
    res = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 401
    assert "Authentication credentials were not provided" in res.json()["detail"]
