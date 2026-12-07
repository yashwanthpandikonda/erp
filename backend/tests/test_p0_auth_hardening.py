import os
import uuid
import datetime
import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.core.config import settings
from backend.app.core.database import SessionLocal
from backend.app.models.all_models import User, LoginOtpChallenge, LoginAttempt
from backend.app.core.security import hash_password

client = TestClient(app)


@pytest.fixture(autouse=True)
def clean_auth_state():
    db = SessionLocal()
    try:
        db.query(LoginAttempt).delete()
        db.query(LoginOtpChallenge).delete()
        db.commit()
    finally:
        db.close()
    yield
    db = SessionLocal()
    try:
        db.query(LoginAttempt).delete()
        db.query(LoginOtpChallenge).delete()
        db.commit()
    finally:
        db.close()


def test_login_rejects_otp_in_request_body():
    """
    Requirement 1: /auth/login must reject any request that contains an 'otp' parameter
    via Pydantic model_config = {'extra': 'forbid'} (HTTP 422).
    """
    res = client.post("/api/v1/auth/login", json={
        "phone_or_email": "7009100026",
        "password": "Password@2026",
        "otp": "123456",
    })
    assert res.status_code == 422, f"Expected 422 Unprocessable Entity, got {res.status_code}: {res.text}"
    assert "extra" in res.text.lower() or "forbidden" in res.text.lower() or "otp" in res.text.lower()


def test_login_never_issues_tokens_before_otp_verification():
    """
    Requirement 1: /auth/login must never return tokens or create sessions directly.
    It must only issue a short-lived challenge and requires_otp=True.
    """
    res = client.post("/api/v1/auth/login", json={
        "phone_or_email": "7009100026",
        "password": "Password@2026",
    })
    assert res.status_code == 200, f"Login failed: {res.text}"
    data = res.json()
    assert data.get("requires_otp") is True
    assert "challenge_id" in data
    assert data.get("access_token") is None
    assert data.get("refresh_token") is None
    # No auth cookies should be set on /auth/login
    assert "callers_access_token" not in res.cookies
    assert "callers_refresh_token" not in res.cookies


def test_generic_error_on_bad_credentials():
    """
    Requirement 1: Return generic authentication errors without revealing
    whether the phone number or password was incorrect.
    """
    # 1. Non-existent phone
    res1 = client.post("/api/v1/auth/login", json={
        "phone_or_email": "9849099999",
        "password": "WrongPassword123",
    })
    assert res1.status_code == 401
    assert res1.json()["detail"] == "Mobile number or password is incorrect."

    # 2. Existing phone, wrong password
    res2 = client.post("/api/v1/auth/login", json={
        "phone_or_email": "7009100026",
        "password": "WrongPassword123",
    })
    assert res2.status_code == 401
    assert res2.json()["detail"] == "Mobile number or password is incorrect."


def test_verify_otp_rejects_magic_123456_bypass():
    """
    Requirement 2: Ensure the hardcoded '123456' bypass is completely eliminated.
    Submitting 123456 when it is not the actual generated OTP must be rejected.
    """
    # Initiate login to generate authentic challenge
    login_res = client.post("/api/v1/auth/login", json={
        "phone_or_email": "7009100026",
        "password": "Password@2026",
    })
    assert login_res.status_code == 200
    challenge_id = login_res.json()["challenge_id"]
    real_otp = login_res.json().get("dev_otp")

    # If the randomly generated OTP happens to be 123456, choose a different wrong OTP
    wrong_otp = "654321" if real_otp == "123456" else "123456"

    verify_res = client.post("/api/v1/auth/verify-otp", json={
        "challenge_id": challenge_id,
        "otp": wrong_otp,
    })
    assert verify_res.status_code == 401
    assert "Incorrect verification code" in verify_res.text


def test_verify_otp_rejects_expired_challenge():
    """
    Requirement 1 & 4: Expired OTP challenge is rejected.
    """
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.phone == "7009100026").first()
        now = datetime.datetime.now(datetime.timezone.utc)
        expired_challenge = LoginOtpChallenge(
            challenge_id=uuid.uuid4().hex,
            user_id=user.id,
            phone=user.phone,
            otp_hash="somehash",
            salt="somesalt",
            expires_at=now - datetime.timedelta(minutes=1),  # Expired
            attempts=0,
            is_used=False,
            created_at=now - datetime.timedelta(minutes=6),
        )
        db.add(expired_challenge)
        db.commit()
        cid = expired_challenge.challenge_id
    finally:
        db.close()

    res = client.post("/api/v1/auth/verify-otp", json={
        "challenge_id": cid,
        "otp": "123456",
    })
    assert res.status_code == 401
    assert "expired" in res.text.lower()


def test_verify_otp_rejects_reused_challenge():
    """
    Requirement 1: OTP challenge cannot be reused once used.
    """
    login_res = client.post("/api/v1/auth/login", json={
        "phone_or_email": "7009100026",
        "password": "Password@2026",
    })
    assert login_res.status_code == 200
    challenge_id = login_res.json()["challenge_id"]
    otp = login_res.json()["dev_otp"]

    # First verification succeeds
    res1 = client.post("/api/v1/auth/verify-otp", json={
        "challenge_id": challenge_id,
        "otp": otp,
    })
    assert res1.status_code == 200
    assert "callers_access_token" in res1.cookies

    # Replay/reuse attempt with same challenge_id fails
    res2 = client.post("/api/v1/auth/verify-otp", json={
        "challenge_id": challenge_id,
        "otp": otp,
    })
    assert res2.status_code == 401
    assert "invalid or expired" in res2.text.lower()


def test_verify_otp_valid_credentials_and_valid_otp_succeeds():
    """
    Requirement 1: Correct credentials + valid OTP completes 2FA and sets cookies.
    """
    login_res = client.post("/api/v1/auth/login", json={
        "phone_or_email": "7009100026",
        "password": "Password@2026",
    })
    assert login_res.status_code == 200
    data = login_res.json()
    challenge_id = data["challenge_id"]
    otp = data["dev_otp"]
    assert otp is not None

    verify_res = client.post("/api/v1/auth/verify-otp", json={
        "challenge_id": challenge_id,
        "otp": otp,
    })
    assert verify_res.status_code == 200
    res_data = verify_res.json()
    assert res_data["requires_otp"] is False
    assert res_data["user"]["phone"] == "7009100026"
    assert "callers_access_token" in verify_res.cookies
    assert "callers_refresh_token" in verify_res.cookies


from unittest.mock import patch

def test_production_mode_never_exposes_dev_otp_and_never_accepts_bypass():
    """
    Requirement 2 & 3: Production mode never accepts a development bypass,
    and dev_otp is never present in responses.
    """
    original_env = settings.ENVIRONMENT
    original_exposure = settings.ENABLE_DEV_OTP_EXPOSURE
    original_jwt_secret = settings.JWT_SECRET_KEY
    try:
        settings.ENVIRONMENT = "production"
        settings.ENABLE_DEV_OTP_EXPOSURE = True  # Even if mistakenly enabled, allow_dev_otp must fail-closed
        settings.JWT_SECRET_KEY = "a-very-strong-production-jwt-secret-key-that-is-at-least-32-chars-long"

        with patch("backend.app.api.v1.auth.deliver_otp", return_value="Verification code accepted for SMS delivery."):
            login_res = client.post("/api/v1/auth/login", json={
                "phone_or_email": "7009100026",
                "password": "Password@2026",
            })
            assert login_res.status_code == 200
            data = login_res.json()
            assert data.get("dev_otp") is None, "Production response must NEVER expose dev_otp"

            # Hardcoded 123456 must be rejected
            verify_res = client.post("/api/v1/auth/verify-otp", json={
                "challenge_id": data["challenge_id"],
                "otp": "123456",
            })
            assert verify_res.status_code == 401
    finally:
        settings.ENVIRONMENT = original_env
        settings.ENABLE_DEV_OTP_EXPOSURE = original_exposure
        settings.JWT_SECRET_KEY = original_jwt_secret


def test_otp_challenge_bound_to_correct_user():
    """
    Requirement 1: OTP challenge is bound to user and cannot be reused across users.
    """
    # Create challenge for User A (Raja - 7009100026)
    login_a = client.post("/api/v1/auth/login", json={
        "phone_or_email": "7009100026",
        "password": "Password@2026",
    })
    challenge_id_a = login_a.json()["challenge_id"]
    otp_a = login_a.json()["dev_otp"]

    # Verify challenge_a validates user A, not user B (Priya)
    verify_res = client.post("/api/v1/auth/verify-otp", json={
        "challenge_id": challenge_id_a,
        "otp": otp_a,
    })
    assert verify_res.status_code == 200
    assert verify_res.json()["user"]["phone"] == "7009100026"
    assert verify_res.json()["user"]["role"] == "SUPER_ADMIN"
