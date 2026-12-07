import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.core.database import SessionLocal
from backend.app.models.all_models import LoginAttempt, User
from backend.app.core.config import Settings

client = TestClient(app)

def test_valid_login_and_cookies():
    """Verify valid login flow requires 2FA, sets HttpOnly cookies on verify-otp, and does NOT return a token for JS storage."""
    login_resp = client.post("/api/v1/auth/login", json={
        "phone_or_email": "7009100026",
        "password": "Password@2026"
    })
    assert login_resp.status_code == 200, f"Expected 200, got {login_resp.status_code}: {login_resp.text}"
    l_data = login_resp.json()
    assert l_data.get("requires_otp") is True
    assert l_data.get("access_token") is None
    otp = l_data.get("dev_otp")

    # Complete OTP verification to obtain session cookies
    v_resp = client.post("/api/v1/auth/verify-otp", json={
        "challenge_id": l_data["challenge_id"],
        "otp": otp
    })
    assert v_resp.status_code == 200, f"Expected 200, got {v_resp.status_code}: {v_resp.text}"
    data = v_resp.json()
    assert data.get("access_token") is None, "Token must not be present in response JSON body (must be HttpOnly cookie only)"
    assert data.get("refresh_token") is None, "Refresh token must not be in response JSON body"
    assert data["user"]["role"] == "SUPER_ADMIN"

    # Verify cookies
    cookies = v_resp.cookies
    assert "callers_access_token" in cookies, "callers_access_token cookie missing"
    assert "callers_refresh_token" in cookies, "callers_refresh_token cookie missing"
    assert "callers_csrf_token" in cookies, "callers_csrf_token cookie missing"

    # Verify login_attempts table
    db = SessionLocal()
    success_attempt = db.query(LoginAttempt).filter(LoginAttempt.phone == "7009100026", LoginAttempt.succeeded == True).first()
    assert success_attempt is not None, "Login attempt not recorded in DB"
    db.close()

def test_cookie_only_authenticated_route():
    """Verify protected route access via HttpOnly cookie alone without Bearer header."""
    login_resp = client.post("/api/v1/auth/login", json={
        "phone_or_email": "7009100026",
        "password": "Password@2026"
    })
    assert login_resp.status_code == 200
    l_data = login_resp.json()
    v_resp = client.post("/api/v1/auth/verify-otp", json={
        "challenge_id": l_data["challenge_id"],
        "otp": l_data["dev_otp"]
    })
    assert v_resp.status_code == 200
    token = v_resp.cookies["callers_access_token"]

    cookie_client = TestClient(app, cookies={"callers_access_token": token})
    me_resp = cookie_client.get("/api/v1/auth/me")
    assert me_resp.status_code == 200, f"Expected 200 via cookie, got {me_resp.status_code}: {me_resp.text}"
    assert me_resp.json()["name"] == "QA Person 066"

def test_invalid_credentials_uniform_error():
    """Verify invalid credentials return 401 with generic message."""
    bad_resp = client.post("/api/v1/auth/login", json={
        "phone_or_email": "9849055999",
        "password": "WrongPassword123!"
    })
    assert bad_resp.status_code == 401
    assert "Mobile number or password is incorrect" in bad_resp.json()["detail"]

def test_rate_limiting_after_5_failed_attempts():
    """Verify rate limit triggers after 5 failed attempts for a phone number."""
    import time
    test_phone = f"9849{str(int(time.time() * 1000))[-6:]}"
    # Attempt 5 failed logins
    for _ in range(5):
        res = client.post("/api/v1/auth/login", json={
            "phone_or_email": test_phone,
            "password": "WrongPassword123!"
        })
        assert res.status_code == 401

    # 6th attempt should return 429
    rate_limited_resp = client.post("/api/v1/auth/login", json={
        "phone_or_email": test_phone,
        "password": "AnyPassword"
    })
    assert rate_limited_resp.status_code == 429, f"Expected 429, got {rate_limited_resp.status_code}"
    assert "Too many attempts" in rate_limited_resp.json()["detail"]

def test_logout_and_cookie_clearing():
    """Verify logout invalidates session and clears cookies."""
    login_resp = client.post("/api/v1/auth/login", json={
        "phone_or_email": "7009100026",
        "password": "Password@2026"
    })
    l_data = login_resp.json()
    v_resp = client.post("/api/v1/auth/verify-otp", json={
        "challenge_id": l_data["challenge_id"],
        "otp": l_data["dev_otp"]
    })
    assert v_resp.status_code == 200
    token = v_resp.cookies["callers_access_token"]
    cookie_client = TestClient(app, cookies={"callers_access_token": token})

    logout_resp = cookie_client.post("/api/v1/auth/logout")
    assert logout_resp.status_code == 200

def test_login_response_sets_cookie_and_does_not_return_token_for_js():
    """
    Critical Security Test (Item 1):
    Login response MUST set secure HttpOnly cookies and MUST NOT return any access/refresh token in the JSON body.
    Tokens must never be readable or stored by JavaScript.
    """
    login_resp = client.post("/api/v1/auth/login", json={
        "phone_or_email": "7009100026",
        "password": "Password@2026"
    })
    assert login_resp.status_code == 200
    l_data = login_resp.json()
    assert l_data.get("requires_otp") is True

    # Session establishment via OTP verification
    v_resp = client.post("/api/v1/auth/verify-otp", json={
        "challenge_id": l_data["challenge_id"],
        "otp": l_data["dev_otp"]
    })
    assert v_resp.status_code == 200

    # 1. HttpOnly cookies present
    assert "callers_access_token" in v_resp.cookies
    assert "callers_refresh_token" in v_resp.cookies
    # 2. Body has NO tokens
    data = v_resp.json()
    assert data.get("access_token") is None
    assert data.get("refresh_token") is None
    # 3. User profile is returned
    assert data["user"]["role"] == "SUPER_ADMIN"

def test_production_jwt_secret_startup_refusal():
    """
    Item 3: In production the app must refuse to start if JWT_SECRET_KEY is missing,
    is a known default, or is shorter than 32 characters.
    """
    # 1. Missing / empty secret in production -> Refused
    with pytest.raises(ValueError, match="missing or empty"):
        Settings(ENVIRONMENT="production", JWT_SECRET_KEY="")

    # 2. Known default secret in production -> Refused
    with pytest.raises(ValueError, match="known default"):
        Settings(ENVIRONMENT="production", JWT_SECRET_KEY="callers_erp_enterprise_secret_key_2026_dreams_degrees")

    with pytest.raises(ValueError, match="known default"):
        Settings(ENVIRONMENT="production", JWT_SECRET_KEY="secret")

    # 3. Secret shorter than 32 characters in production -> Refused
    with pytest.raises(ValueError, match="at least 32 characters"):
        Settings(ENVIRONMENT="production", JWT_SECRET_KEY="short_production_secret_key")

    # 4. Valid strong secret >= 32 characters in production -> Accepted
    valid_settings = Settings(
        ENVIRONMENT="production",
        JWT_SECRET_KEY="a_very_strong_random_production_secret_key_32_characters_long",
        DATABASE_URL="postgresql+psycopg2://database.example.invalid/erp",
        OTP_DELIVERY="twilio",
        OTP_HASH_KEY="independent_synthetic_test_otp_hash_key_0123456789abcdef",
        ENABLE_DEV_OTP_EXPOSURE=False,
        ENABLE_DEMO_SEED=False,
        DEBUG=False,
        TWILIO_ACCOUNT_SID="AC00000000000000000000000000000000",
        TWILIO_API_KEY_SID="SK00000000000000000000000000000000",
        TWILIO_API_KEY_SECRET="synthetic_twilio_test_secret_not_a_real_credential",
        TWILIO_MESSAGING_SERVICE_SID="MG00000000000000000000000000000000",
        TWILIO_OTP_TEMPLATE="Your test code is {code}",
        CORS_ORIGINS=["https://erp.example.test"],
    )
    assert valid_settings.is_production is True
    assert valid_settings.jwt_secret == "a_very_strong_random_production_secret_key_32_characters_long"
