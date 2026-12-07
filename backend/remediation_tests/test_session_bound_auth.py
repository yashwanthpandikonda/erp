from collections import deque
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
import uuid

import pytest
from fastapi import HTTPException, Response
from argon2 import PasswordHasher

from backend.app.api.deps import get_current_user_any_state
from backend.app.api.v1.auth import (
    ChangePasswordRequest,
    change_password,
    hash_refresh_token,
)
from backend.app.core.security import create_access_token
from backend.app.core.security import decode_access_token
from backend.app.core.config import settings
from backend.app.models.all_models import AuthSession, User


class QueryStub:
    def __init__(self, result=None, update_log=None):
        self.result = result
        self.update_log = update_log if update_log is not None else []

    def filter(self, *args, **kwargs):
        return self

    def first(self):
        return self.result

    def update(self, values):
        self.update_log.append(values)
        return 1

    def delete(self):
        return 1


class SessionDbStub:
    def __init__(self, *query_results):
        self.query_results = deque(query_results)
        self.added = []
        self.commits = 0
        self.flushes = 0
        self.updates = []

    def query(self, *args, **kwargs):
        return QueryStub(
            self.query_results.popleft() if self.query_results else None,
            self.updates,
        )

    def add(self, value):
        self.added.append(value)

    def flush(self):
        self.flushes += 1

    def commit(self):
        self.commits += 1


class RequestStub:
    method = "GET"
    url = SimpleNamespace(path="/api/v1/auth/me")
    client = SimpleNamespace(host="127.0.0.1")
    headers = {"user-agent": "synthetic-test-agent"}

    def __init__(self, cookies=None):
        self.cookies = cookies or {}


def profile_user(user_id=42):
    return SimpleNamespace(
        id=user_id,
        name="Synthetic User",
        phone="9876543210",
        email=None,
        role="CALLER",
        role_code="CALLER",
        branch_id="HYD",
        home_branch_id=1,
        branch_name="Hyderabad",
        team_id=None,
        team_name=None,
        tl_id=None,
        manager_id=None,
        branch_admin_id=None,
        authorized_team_ids=[],
        avatar=None,
        designation="Caller",
        active=True,
        is_active=True,
        must_change_password=True,
        employee_code="EMP-HYD-9001",
        created_at=datetime.now(timezone.utc),
        password_hash=PasswordHasher().hash("OldStrongPassword!2025"),
        updated_at=None,
    )


def test_password_change_revokes_old_sessions_and_persists_new_refresh_session():
    user = profile_user()
    db = SessionDbStub()
    response = Response()
    result = change_password(
        ChangePasswordRequest(
            current_password="OldStrongPassword!2025",
            new_password="NewStrongPassword!2026",
            confirm_password="NewStrongPassword!2026",
        ),
        RequestStub(),
        response,
        db,
        user,
    )

    sessions = [row for row in db.added if isinstance(row, AuthSession)]
    assert len(sessions) == 1
    assert sessions[0].id is not None
    assert sessions[0].absolute_expires_at > datetime.now(timezone.utc)
    raw_refresh = response.headers.get("set-cookie")
    refresh_cookie = next(line for line in response.raw_headers if b"callers_refresh_token=" in line[1])
    refresh_value = refresh_cookie[1].decode().split("callers_refresh_token=", 1)[1].split(";", 1)[0]
    assert sessions[0].refresh_token_hash == hash_refresh_token(refresh_value)
    assert result.success is True
    assert "access_token" not in result.model_dump()
    assert "refresh_token" not in result.model_dump()
    access_cookie = next(line for line in response.raw_headers if b"callers_access_token=" in line[1])
    access_value = access_cookie[1].decode().split("callers_access_token=", 1)[1].split(";", 1)[0]
    assert decode_access_token(access_value)["sid"] == str(sessions[0].id)
    assert len(db.updates) == 1 and "revoked_at" in db.updates[0]
    assert db.commits == 1
    assert db.flushes == 1
    assert raw_refresh is not None


def test_session_bound_access_token_is_accepted_only_for_active_persisted_session():
    user = profile_user()
    session_id = uuid.uuid4()
    session = SimpleNamespace(
        id=session_id,
        user_id=user.id,
        revoked_at=None,
        expires_at=datetime.now(timezone.utc) + timedelta(hours=3),
        absolute_expires_at=datetime.now(timezone.utc) + timedelta(hours=3),
    )
    token = create_access_token(
        str(user.id),
        {"sid": str(session_id), "abs_exp": int((datetime.now(timezone.utc) + timedelta(hours=3)).timestamp())},
    )
    request = RequestStub({"callers_access_token": token})
    assert get_current_user_any_state(request, None, SessionDbStub(session, user)) is user


def test_session_bound_access_token_is_rejected_after_revocation():
    user = profile_user()
    session_id = uuid.uuid4()
    session = SimpleNamespace(
        id=session_id,
        user_id=user.id,
        revoked_at=datetime.now(timezone.utc),
        expires_at=datetime.now(timezone.utc) + timedelta(hours=3),
        absolute_expires_at=datetime.now(timezone.utc) + timedelta(hours=3),
    )
    token = create_access_token(str(user.id), {"sid": str(session_id)})
    request = RequestStub({"callers_access_token": token})
    with pytest.raises(HTTPException) as exc:
        get_current_user_any_state(request, None, SessionDbStub(session))
    assert exc.value.status_code == 401
    assert "no longer active" in exc.value.detail


def test_session_bound_access_token_cannot_be_used_for_another_user():
    user = profile_user(user_id=42)
    session = SimpleNamespace(
        id=uuid.uuid4(),
        user_id=43,
        revoked_at=None,
        expires_at=datetime.now(timezone.utc) + timedelta(hours=3),
        absolute_expires_at=datetime.now(timezone.utc) + timedelta(hours=3),
    )
    token = create_access_token(
        "42",
        {"sid": str(session.id), "abs_exp": int((datetime.now(timezone.utc) + timedelta(hours=3)).timestamp())},
    )
    request = RequestStub({"callers_access_token": token})
    with pytest.raises(HTTPException) as exc:
        get_current_user_any_state(request, None, SessionDbStub(session, user))
    assert exc.value.status_code == 401


def test_session_bound_access_token_is_rejected_after_expiration():
    user = profile_user()
    session = SimpleNamespace(
        id=uuid.uuid4(),
        user_id=user.id,
        revoked_at=None,
        expires_at=datetime.now(timezone.utc) - timedelta(seconds=1),
        absolute_expires_at=datetime.now(timezone.utc) - timedelta(seconds=1),
    )
    token = create_access_token(str(user.id), {"sid": str(session.id)})
    request = RequestStub({"callers_access_token": token})
    with pytest.raises(HTTPException) as exc:
        get_current_user_any_state(request, None, SessionDbStub(session))
    assert exc.value.status_code == 401


def test_production_rejects_legacy_tokens_without_a_persisted_session(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "JWT_SECRET_KEY", "synthetic-production-jwt-secret-for-session-bound-test")
    token = create_access_token("42")
    request = RequestStub({"callers_access_token": token})
    with pytest.raises(HTTPException) as exc:
        get_current_user_any_state(request, None, SessionDbStub())
    assert exc.value.status_code == 401
    assert "log in again" in exc.value.detail
