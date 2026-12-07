from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path
from uuid import uuid4

sys.path.insert(0, str(Path(r"C:\Users\sai yashwanth\.gemini\antigravity-ide\scratch\callers-erp")))

import httpx
import psycopg2
import pytest
from sqlalchemy import func, text
from sqlalchemy.engine import make_url

from backend.app.api.v1 import auth
from backend.app.core.database import SessionLocal
from backend.app.core.security import hash_password
from backend.app.models.all_models import AdminTeamAccess, Branch, Role, Team, TeamLeadership, TeamMembership, User
from backend.app.main import app
from backend.qa_database_guard import (
    QA_DATABASE_PATTERN,
    QA_PORT,
    QA_SYSTEM_IDENTIFIER,
    QA_SERVER_VERSION,
    validate_qa_environment,
    verify_live_connection,
)


@pytest.mark.parametrize(
    "role",
    [
        "SUPER_ADMIN",
        "BRANCH_ADMIN",
        "MANAGER",
        "ASSISTANT_MANAGER",
        "TEAM_LEADER",
        "CALLER",
        "CAMPUS_COORDINATOR",
    ],
)
def test_seven_authenticated_roles_dashboard_scope_and_branch_write(role, monkeypatch):
    repo = Path(r"C:\Users\sai yashwanth\.gemini\antigravity-ide\scratch\callers-erp").resolve()
    parsed_url = make_url(os.environ.get("DATABASE_URL", ""))
    assert not validate_qa_environment(os.environ)
    expected_database = os.environ["ERP_REMEDIATION_PG_DATABASE"]
    expected_port = int(QA_PORT)
    expected_system_identifier = QA_SYSTEM_IDENTIFIER
    assert parsed_url.host == "127.0.0.1" and parsed_url.port == expected_port
    assert parsed_url.database == expected_database and QA_DATABASE_PATTERN.fullmatch(expected_database)
    configured_data = Path(os.environ.get("ERP_REMEDIATION_PG_DATA", "")).resolve()
    assert configured_data == Path(os.environ["ERP_REMEDIATION_PG_DATA"]).resolve()
    connection_url = parsed_url.set(drivername="postgresql").render_as_string(hide_password=False)
    with psycopg2.connect(connection_url, connect_timeout=3) as verify_conn:
        verify_live_connection(verify_conn, expected_database)
        with verify_conn.cursor() as cur:
            cur.execute("select current_setting('port'), current_setting('data_directory'), current_setting('server_version'), (select system_identifier::text from pg_control_system())")
            actual_port, actual_data, pg_version, system_identifier = cur.fetchone()
    assert actual_port == str(expected_port) and Path(actual_data).resolve() == configured_data
    assert system_identifier == expected_system_identifier
    assert pg_version == QA_SERVER_VERSION

    run_id = uuid4().hex[:10]
    phone = "700000" + str(int(run_id[:4], 16) % 10000).zfill(4)
    password = "QA-Only-" + uuid4().hex
    with SessionLocal() as db:
        if db.query(Role).filter_by(code=role).one_or_none() is None:
            max_rank = db.query(func.max(Role.rank)).scalar()
            db.add(Role(code=role, name=role.replace("_", " ").title(), rank=int(max_rank or 0) + 1))
            db.flush()
        branches = {}
        for code, name, city in [("HYD", "Hyderabad", "Hyderabad"), ("BZA", "Vijayawada", "Vijayawada"), ("KKD", "Kakinada", "Kakinada"), ("TPT", "Tirupati", "Tirupati")]:
            branch = db.query(Branch).filter_by(code=code).one_or_none()
            if branch is None:
                branch = Branch(code=code, name=name, city=city, state="Synthetic State")
                db.add(branch)
                db.flush()
            branches[code] = branch
        user = User(employee_code=f"QA-CONT-{run_id}", full_name=f"Synthetic {role}", phone=phone, role_code=role, home_branch_id=None if role == "SUPER_ADMIN" else branches["HYD"].id, password_hash=hash_password(password), active=True, must_change_password=False)
        db.add(user)
        db.flush()
        team = Team(branch_id=branches["HYD"].id, name=f"QA Team {run_id}", created_by=user.id)
        foreign_team = Team(branch_id=branches["TPT"].id, name=f"QA Foreign Team {run_id}", created_by=user.id)
        db.add_all([team, foreign_team])
        db.flush()
        if role == "BRANCH_ADMIN":
            db.add(AdminTeamAccess(admin_user_id=user.id, team_id=team.id, granted_by=user.id))
        elif role == "MANAGER":
            db.add(TeamLeadership(team_id=team.id, user_id=user.id, leadership_role="MANAGER", assigned_by=user.id))
        elif role == "ASSISTANT_MANAGER":
            db.add(TeamLeadership(team_id=team.id, user_id=user.id, leadership_role="MANAGER", assigned_by=user.id))
        elif role == "TEAM_LEADER":
            db.add(TeamLeadership(team_id=team.id, user_id=user.id, leadership_role="TEAM_LEADER", assigned_by=user.id))
        elif role == "CALLER":
            db.add(TeamMembership(team_id=team.id, user_id=user.id, assigned_by=user.id))
        db.commit()
        foreign_branch_id, foreign_team_id = branches["TPT"].id, foreign_team.id
        user_home_branch_id = user.home_branch_id

    delivered: list[str] = []
    monkeypatch.setattr(auth, "deliver_otp", lambda recipient, code: delivered.append(code) or "accepted by synthetic transport")

    # Exercise the actual FastAPI application and its database-backed auth endpoints.
    async def run_requests():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://erp.test") as client:
            login = await client.post("/api/v1/auth/login", json={"phone_or_email": phone, "password": password})
            assert login.status_code == 200 and login.json()["requires_otp"]
            challenge = login.json()["challenge_id"]
            assert len(delivered) == 1
            verify = await client.post("/api/v1/auth/verify-otp", json={"challenge_id": challenge, "otp": delivered[0]})
            assert verify.status_code == 200
            profile = await client.get("/api/v1/auth/me")
            assert profile.status_code == 200 and profile.json()["role"] == role

            dashboard = await client.get("/api/v1/dashboard/overview?period=ALL")
            applications = await client.get("/api/v1/applications")
            if role == "CAMPUS_COORDINATOR":
                assert dashboard.status_code == 403, f"{role} dashboard status {dashboard.status_code}"
                assert applications.status_code == 403, f"{role} applications status {applications.status_code}"
                campus_today = await client.get("/api/v1/campus/today")
                assert campus_today.status_code == 200
                assert campus_today.json()["branch_id"] == user_home_branch_id
                csrf_token = client.cookies.get("callers_csrf_token", "")
                morning = await client.post(
                    "/api/v1/campus/morning",
                    json={"expected_visitors": 7},
                    headers={"X-CSRF-Token": csrf_token},
                )
                assert morning.status_code == 200, morning.text
                evening = await client.post(
                    "/api/v1/campus/evening",
                    json={"actual_visitors": 5, "converted_admissions": 2},
                    headers={"X-CSRF-Token": csrf_token},
                )
                assert evening.status_code == 200, evening.text
                history = await client.get("/api/v1/campus/history")
                assert history.status_code == 200
                assert all(row["branch_id"] == user_home_branch_id for row in history.json())
                assert (await client.get("/api/v1/campus/submissions")).status_code == 403
            else:
                assert dashboard.status_code == 200, f"{role} dashboard status {dashboard.status_code}"
                assert isinstance(dashboard.json().get("scope_subtitle"), str)
                assert applications.status_code == 200, f"{role} applications status {applications.status_code}"
            sessions = await client.get("/api/v1/auth/sessions")
            assert sessions.status_code == 200 and len(sessions.json()) >= 1

            foreign_branch = await client.get(f"/api/v1/dashboard/overview?period=ALL&branch_id={foreign_branch_id}")
            if role in {"BRANCH_ADMIN", "MANAGER", "ASSISTANT_MANAGER", "CAMPUS_COORDINATOR"}:
                assert foreign_branch.status_code == 403
            else:
                assert foreign_branch.status_code == 200
                if role == "CALLER":
                    assert "Tirupati" not in foreign_branch.json()["scope_subtitle"]

            foreign_team = await client.get(f"/api/v1/dashboard/overview?period=ALL&team_id={foreign_team_id}")
            if role in {"BRANCH_ADMIN", "MANAGER", "ASSISTANT_MANAGER", "CAMPUS_COORDINATOR"}:
                assert foreign_team.status_code == 403
            else:
                assert foreign_team.status_code == 200

            branch_payload = {"name": f"Synthetic branch {run_id}", "code": f"Q{run_id[:5].upper()}", "city": "Synthetic", "state": "Synthetic"}
            csrf_token = client.cookies.get("callers_csrf_token", "")
            branch_write = await client.post("/api/v1/branches", json=branch_payload, headers={"X-CSRF-Token": csrf_token})
            if role == "SUPER_ADMIN":
                assert branch_write.status_code == 201
                with SessionLocal() as db:
                    assert db.query(Branch).filter_by(code=branch_payload["code"]).count() == 1
            else:
                assert branch_write.status_code == 403
                with SessionLocal() as db:
                    assert db.query(Branch).filter_by(code=branch_payload["code"]).count() == 0
            csrf_token = client.cookies.get("callers_csrf_token", "")
            assert (await client.post("/api/v1/auth/sessions/revoke-all", json={}, headers={"X-CSRF-Token": csrf_token})).status_code == 200
            assert (await client.get("/api/v1/auth/me")).status_code == 401

    asyncio.run(run_requests())
