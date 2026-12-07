import asyncio
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from secrets import token_urlsafe

import httpx
import pytest
from alembic.migration import MigrationContext
from fastapi import HTTPException
from sqlalchemy import text

from backend.app.api.v1 import auth
from backend.app.core.database import SessionLocal, engine
from backend.app.core.security import hash_password
from backend.app.main import app, verify_migrations
from backend.app.models.all_models import Branch, LoginOtpChallenge, User
from backend.app.services.otp_delivery import OtpDeliveryError
from backend.qa_database_guard import (
    QA_DATABASE_PATTERN,
    validate_qa_environment,
    verify_live_connection,
)


@pytest.fixture(scope="module", autouse=True)
def verified_disposable_database():
    url = engine.url
    assert not validate_qa_environment(os.environ)
    expected_database = os.environ["ERP_REMEDIATION_PG_DATABASE"]
    assert url.host == "127.0.0.1" and url.port == 55433
    assert url.database == expected_database
    assert QA_DATABASE_PATTERN.fullmatch(expected_database)
    with engine.connect() as conn:
        verify_live_connection(conn, expected_database)
        assert MigrationContext.configure(conn).get_current_heads() == ("a7c4d9e2f611",)


@pytest.fixture
def synthetic_user(request):
    suffix, role = request.param
    password = token_urlsafe(24)
    phone = f"600000{suffix:04}"
    rank = {"SUPER_ADMIN": 5, "BRANCH_ADMIN": 4, "MANAGER": 3, "TEAM_LEADER": 2, "CALLER": 1}[role]
    with SessionLocal() as db:
        db.execute(
            text("INSERT INTO roles (code, name, rank) VALUES (:role, :role, :rank) ON CONFLICT (code) DO NOTHING"),
            {"role": role, "rank": rank},
        )
        branch_id = None
        if role != "SUPER_ADMIN":
            branch = Branch(code=f"SYN{suffix:03}", name="Audit Synthetic Branch", city="Synthetic City", state="Synthetic State")
            db.add(branch)
            db.flush()
            branch_id = branch.id
        user = User(
            employee_code=f"AUDIT-SYNTH-{suffix}", full_name="Audit Synthetic Employee",
            phone=phone, role_code=role, home_branch_id=branch_id, password_hash=hash_password(password),
            active=True, must_change_password=False,
        )
        db.add(user)
        db.flush()
        user_id = user.id
        db.commit()
    # Authentication creates append-only audit history. The verified disposable
    # database is disposed of by the external test runner after this suite.
    return user_id, phone, password


def test_production_migration_readiness_query():
    verify_migrations()


@pytest.mark.parametrize("synthetic_user", [
    (1, "SUPER_ADMIN"), (2, "BRANCH_ADMIN"), (3, "MANAGER"), (4, "TEAM_LEADER"), (5, "CALLER"),
], indirect=True)
def test_role_login_profile_and_logout(monkeypatch, synthetic_user):
    _, phone, password = synthetic_user
    submissions = []

    # Exercise the API's non-exposure path even when local .env enables the
    # development-only response field. The delivery transport remains mocked.
    monkeypatch.setattr(auth.settings, "ENABLE_DEV_OTP_EXPOSURE", False)

    def fake_delivery(recipient, code):
        assert recipient == phone
        submissions.append(code)
        return "Accepted by test transport."

    monkeypatch.setattr(auth, "deliver_otp", fake_delivery)

    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://erp.test") as client:
            assert (await client.get("/api/v1/auth/me")).status_code == 401
            start = await client.post("/api/v1/auth/login", json={"phone_or_email": phone, "password": password})
            assert start.status_code == 200
            challenge = start.json()
            assert challenge["requires_otp"] and len(submissions) == 1
            assert not challenge.get("dev_otp")
            verify = await client.post("/api/v1/auth/verify-otp", json={"challenge_id": challenge["challenge_id"], "otp": submissions[0]})
            assert verify.status_code == 200
            assert (await client.get("/api/v1/auth/me")).status_code == 200
            assert (await client.post("/api/v1/auth/logout", json={})).status_code == 200
            assert (await client.get("/api/v1/auth/me")).status_code == 401

    asyncio.run(run())


@pytest.mark.parametrize("synthetic_user", [(98, "CALLER")], indirect=True)
def test_provider_failure_never_returns_otp_success(monkeypatch, synthetic_user):
    user_id, _, _ = synthetic_user

    def unavailable(*args):
        raise OtpDeliveryError("Synthetic provider unavailable")

    monkeypatch.setattr(auth, "deliver_otp", unavailable)
    with SessionLocal() as db:
        with pytest.raises(HTTPException) as caught:
            auth.issue_otp(db, db.get(User, user_id), "127.0.0.1")
        assert caught.value.status_code == 503
        row = db.query(LoginOtpChallenge).filter_by(user_id=user_id).one()
        assert row.is_used


@pytest.mark.parametrize("synthetic_user", [(99, "CALLER")], indirect=True)
def test_resend_concurrency_sends_one_replacement(monkeypatch, synthetic_user):
    from types import SimpleNamespace
    from backend.app.schemas.all_schemas import ResendOtpRequest

    user_id, _, _ = synthetic_user
    submissions = []

    def provider(recipient, code):
        submissions.append(code)
        return "Accepted by test transport."

    monkeypatch.setattr(auth, "deliver_otp", provider)
    with SessionLocal() as db:
        initial = auth.issue_otp(db, db.get(User, user_id), "127.0.0.1")
        row = db.query(LoginOtpChallenge).filter_by(challenge_id=initial["challenge_id"]).one()
        row.created_at = datetime.now(timezone.utc) - timedelta(seconds=31)
        db.commit()

    def resend(_):
        with SessionLocal() as db:
            try:
                auth.resend_otp(ResendOtpRequest(challenge_id=initial["challenge_id"]), SimpleNamespace(client=SimpleNamespace(host="127.0.0.1")), db)
                return 200
            except HTTPException as exc:
                return exc.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes = sorted(pool.map(resend, range(2)))
    assert outcomes == [200, 401]
    assert len(submissions) == 2
    with SessionLocal() as db:
        assert db.query(LoginOtpChallenge).filter_by(user_id=user_id, is_used=False).count() == 1


@pytest.mark.parametrize("synthetic_user, scenario", [
    ((96, "CALLER"), "expired"), ((97, "CALLER"), "attempt limit"), ((95, "CALLER"), "consumed"),
], indirect=["synthetic_user"])
def test_challenge_guards(monkeypatch, synthetic_user, scenario):
    user_id, _, _ = synthetic_user
    submissions = []

    def provider(recipient, code):
        submissions.append(code)
        return "Accepted by test transport."

    monkeypatch.setattr(auth, "deliver_otp", provider)
    with SessionLocal() as db:
        challenge_id = auth.issue_otp(db, db.get(User, user_id), "127.0.0.1")["challenge_id"]
        challenge = db.query(LoginOtpChallenge).filter_by(challenge_id=challenge_id).one()
        assert challenge.otp_hash != submissions[0]
        if scenario == "expired":
            challenge.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        db.commit()

    async def run():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://erp.test") as client:
            route = "/api/v1/auth/verify-otp"
            payload = {"challenge_id": challenge_id, "otp": submissions[0]}
            if scenario == "expired":
                assert (await client.post(route, json=payload)).status_code == 401
            elif scenario == "attempt limit":
                invalid = "0" * 6
                for _ in range(5):
                    assert (await client.post(route, json={**payload, "otp": invalid})).status_code == 401
                assert (await client.post(route, json=payload)).status_code == 429
            else:
                assert (await client.post(route, json=payload)).status_code == 200
                assert (await client.post(route, json=payload)).status_code == 401

    asyncio.run(run())
