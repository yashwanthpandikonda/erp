import uuid
import concurrent.futures
import pytest
from sqlalchemy import text
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.core.database import SessionLocal
from backend.app.core.security import hash_password
from backend.app.seed.seed_data import seed_database, LOCAL_DEV_PASSWORD
from backend.app.models.all_models import Team, User, AuditLog, TeamLeadership, TeamMembership, AdminTeamAccess, Branch

client = TestClient(app)
ALPHA_TEAM_NAME = f"HYD Alpha Unit {uuid.uuid4().hex[:6]}"


@pytest.fixture(scope="session", autouse=True)
def setup_test_db():
    db = SessionLocal()
    seed_database(db)

    hyd_branch = db.query(Branch).filter(Branch.code == "HYD").first()
    bza_branch = db.query(Branch).filter(Branch.code == "BZA").first()
    raja = db.query(User).filter(User.phone == "7009100026").first()
    priya = db.query(User).filter(User.phone == "7009100027").first()
    shiva = db.query(User).filter(User.phone == "7009100036").first()
    anusha = db.query(User).filter(User.phone == "7009100033").first()

    anusha_id = int(anusha.id)
    priya_id = int(priya.id)
    shiva_id = int(shiva.id)

    # Clean up test-created teams
    test_teams = db.query(Team).filter(
        (Team.name.like("Concurrent Unit%")) |
        (Team.name.like("HYD Alpha Unit%")) |
        (Team.name.like("Duplicate Team%"))
    ).all()
    test_team_ids = [t.id for t in test_teams]
    if test_team_ids:
        db.query(TeamLeadership).filter(TeamLeadership.team_id.in_(test_team_ids)).delete(synchronize_session=False)
        db.query(TeamMembership).filter(TeamMembership.team_id.in_(test_team_ids)).delete(synchronize_session=False)
        db.query(Team).filter(Team.id.in_(test_team_ids)).delete(synchronize_session=False)
    db.commit()

    # Ensure Kavya (unassigned TL) exists
    kavya = db.query(User).filter(User.phone == "9849099881").first()
    if not kavya:
        kavya = User(
            employee_code="EMP-TL-003",
            full_name="Kavya Sharma",
            phone="9849099881",
            email="qa-contact-034@example.invalid",
            password_hash=hash_password(LOCAL_DEV_PASSWORD),
            role_code="TEAM_LEADER",
            home_branch_id=hyd_branch.id,
            designation="Team Leader",
            active=True,
            must_change_password=False,
        )
        db.add(kavya)
        db.commit()
    else:
        kavya.full_name = "Kavya Sharma"
        kavya.role_code = "TEAM_LEADER"
        kavya.home_branch_id = hyd_branch.id
        kavya.active = True
        kavya.team_id = None
        db.commit()

    # Make sure Kavya has no active team leadership
    db.query(TeamLeadership).filter(TeamLeadership.user_id == kavya.id).delete()
    db.commit()

    # Ensure Harish (Caller) exists
    harish = db.query(User).filter(User.phone == "9849099882").first()
    if not harish:
        harish = User(
            employee_code="EMP-C-003",
            full_name="Harish Reddy",
            phone="9849099882",
            email="qa-contact-029@example.invalid",
            password_hash=hash_password(LOCAL_DEV_PASSWORD),
            role_code="CALLER",
            home_branch_id=hyd_branch.id,
            designation="Admissions Caller",
            active=True,
            must_change_password=False,
        )
        db.add(harish)
        db.commit()
    else:
        harish.full_name = "Harish Reddy"
        harish.role_code = "CALLER"
        harish.home_branch_id = hyd_branch.id
        harish.active = True
        db.commit()

    # Ensure Deepa (unassigned Caller) exists
    deepa = db.query(User).filter(User.phone == "7009100073").first()
    if not deepa:
        deepa = User(
            employee_code="EMP-C-004",
            full_name="Deepa Nair",
            phone="7009100073",
            email="qa-contact-020@example.invalid",
            password_hash=hash_password(LOCAL_DEV_PASSWORD),
            role_code="CALLER",
            home_branch_id=hyd_branch.id,
            designation="Admissions Caller",
            active=True,
            must_change_password=False,
        )
        db.add(deepa)
        db.commit()
    else:
        deepa.full_name = "Deepa Nair"
        deepa.role_code = "CALLER"
        deepa.home_branch_id = hyd_branch.id
        deepa.active = True
        deepa.team_id = None
        db.commit()
    db.query(TeamMembership).filter(TeamMembership.user_id == deepa.id).delete()
    db.commit()

    # Ensure NIAT Admissions Team exists and Anusha leads it
    niat_team = db.query(Team).filter(Team.branch_id == hyd_branch.id, Team.name == "NIAT Admissions Team").first()
    if not niat_team:
        niat_team = Team(branch_id=hyd_branch.id, name="NIAT Admissions Team", active=True, created_by=priya.id)
        db.add(niat_team)
        db.commit()
    db.query(TeamLeadership).filter(TeamLeadership.user_id == anusha.id).delete()
    db.query(TeamLeadership).filter(TeamLeadership.team_id == niat_team.id, TeamLeadership.leadership_role == "TEAM_LEADER").delete()
    db.commit()
    db.add(TeamLeadership(team_id=niat_team.id, user_id=anusha.id, leadership_role="TEAM_LEADER", assigned_by=priya.id))
    db.commit()
    anusha.team_id = str(niat_team.id)
    anusha.team_name = niat_team.name

    # Ensure MRU Admissions Team exists and Shiva leads it
    mru_team = db.query(Team).filter(Team.branch_id == hyd_branch.id, Team.name == "MRU Admissions Team").first()
    if not mru_team:
        mru_team = Team(branch_id=hyd_branch.id, name="MRU Admissions Team", active=True, created_by=priya.id)
        db.add(mru_team)
        db.commit()
    if not db.query(AdminTeamAccess).filter(
        AdminTeamAccess.admin_user_id == priya_id,
        AdminTeamAccess.team_id == mru_team.id,
        AdminTeamAccess.revoked_at.is_(None),
    ).first():
        db.add(AdminTeamAccess(
            admin_user_id=priya_id,
            team_id=mru_team.id,
            granted_by=raja.id,
        ))
        db.commit()
    db.query(TeamLeadership).filter(TeamLeadership.user_id == shiva.id).delete()
    db.query(TeamLeadership).filter(TeamLeadership.team_id == mru_team.id).delete()
    db.commit()
    db.add(TeamLeadership(team_id=mru_team.id, user_id=shiva.id, leadership_role="TEAM_LEADER", assigned_by=priya.id))
    db.commit()
    shiva.team_id = str(mru_team.id)
    shiva.team_name = mru_team.name

    # Ensure BZA Team exists
    bza_team = db.query(Team).filter(Team.branch_id == bza_branch.id, Team.name == "BZA Admissions Unit 1").first()
    if not bza_team:
        bza_team = Team(branch_id=bza_branch.id, name="BZA Admissions Unit 1", active=True, created_by=raja.id)
        db.add(bza_team)
        db.commit()

    db.commit()
    db.close()
    yield

    # Teardown: restore canonical leadership
    td_db = SessionLocal()
    td_teams = td_db.query(Team).filter(
        (Team.name.like("Concurrent Unit%")) |
        (Team.name.like("HYD Alpha Unit%")) |
        (Team.name.like("Duplicate Team%"))
    ).all()
    td_ids = [t.id for t in td_teams]
    if td_ids:
        td_db.query(TeamLeadership).filter(TeamLeadership.team_id.in_(td_ids)).delete(synchronize_session=False)
        td_db.query(AdminTeamAccess).filter(AdminTeamAccess.team_id.in_(td_ids)).delete(synchronize_session=False)
        td_db.query(TeamMembership).filter(TeamMembership.team_id.in_(td_ids)).delete(synchronize_session=False)
        td_db.query(Team).filter(Team.id.in_(td_ids)).delete(synchronize_session=False)
    td_niat = td_db.query(Team).filter(Team.name == "NIAT Admissions Team").first()
    if td_niat:
        td_db.query(TeamLeadership).filter(TeamLeadership.user_id == anusha_id).delete()
        td_db.add(TeamLeadership(team_id=td_niat.id, user_id=anusha_id, leadership_role="TEAM_LEADER", assigned_by=priya_id))
    td_mru = td_db.query(Team).filter(Team.name == "MRU Admissions Team").first()
    if td_mru:
        td_db.query(TeamLeadership).filter(TeamLeadership.user_id == shiva_id).delete()
        td_db.add(TeamLeadership(team_id=td_mru.id, user_id=shiva_id, leadership_role="TEAM_LEADER", assigned_by=priya_id))
    td_db.commit()
    td_db.close()


def get_token(phone: str) -> str:
    res = client.post("/api/v1/auth/login", json={"phone_or_email": phone, "password": LOCAL_DEV_PASSWORD})
    assert res.status_code == 200
    data = res.json()
    if data.get("requires_otp"):
        v_res = client.post("/api/v1/auth/verify-otp", json={
            "challenge_id": data["challenge_id"],
            "otp": data["dev_otp"]
        })
        assert v_res.status_code == 200, f"Verify OTP failed for {phone}: {v_res.text}"
        return v_res.cookies.get("callers_access_token") or v_res.json().get("access_token")
    return (res.cookies.get("callers_access_token") or res.json().get("access_token"))


def test_branch_admin_view_and_summary_metrics():
    """Verify Branch Admin Priya sees Hyderabad teams, real-time metrics, and conflict data."""
    priya_token = get_token("7009100027")
    res = client.get("/api/v1/teams", headers={"Authorization": f"Bearer {priya_token}"})
    assert res.status_code == 200
    data = res.json()
    assert data["branchId"] == "HYD"
    assert "summary" in data
    summary = data["summary"]
    assert summary["totalTeams"] >= 2
    assert summary["activeTeamLeaders"] >= 2
    assert summary["totalCallers"] >= 3
    assert summary["unassignedCallers"] >= 1

    # Same-branch callers without an active membership must remain available
    # for assignment to a team the Branch Admin is explicitly authorized to manage.
    db = SessionLocal()
    deepa_id = str(db.query(User.id).filter(User.phone == "7009100073").scalar())
    bza_branch = db.query(Branch).filter(Branch.code == "BZA").one()
    bza_caller_ids = {
        str(row[0]) for row in db.query(User.id).filter(
            User.home_branch_id == bza_branch.id,
            User.role_code == "CALLER",
        ).all()
    }
    db.close()
    unassigned_ids = {caller["id"] for caller in data["unassignedCallers"]}
    assert deepa_id in unassigned_ids
    assert unassigned_ids.isdisjoint(bza_caller_ids)


def test_cross_branch_access_rejected():
    """Verify server rejects cross-branch access: Priya (HYD) cannot query or manage BZA branch."""
    priya_token = get_token("7009100027")
    res = client.get("/api/v1/teams?branch_id=BZA", headers={"Authorization": f"Bearer {priya_token}"})
    assert res.status_code == 403
    assert "Cross-branch access violation" in res.json()["detail"]


def test_anusha_cannot_lead_two_active_teams_on_create():
    """Creating a team with Anusha must be rejected because she already leads an active team."""
    priya_token = get_token("7009100027")
    headers = {"Authorization": f"Bearer {priya_token}"}

    create_res = client.post("/api/v1/teams", json={
        "name": f"Duplicate Team {uuid.uuid4().hex[:6]}",
        "description": "Attempting to assign Anusha who already leads NIAT Admissions Team",
        "tl_id": "QA Person 007"
    }, headers=headers)
    assert create_res.status_code == 400
    assert "already assigned to" in create_res.json()["detail"]
    assert "NIAT Admissions Team" in create_res.json()["detail"]


def test_create_team_with_unassigned_leader_succeeds_and_duplicate_name_rejected():
    """Verify creating a team with an unassigned leader succeeds, and duplicate team name in same branch is rejected."""
    priya_token = get_token("7009100027")
    headers = {"Authorization": f"Bearer {priya_token}"}

    # 1. Create Team with unassigned Kavya Sharma
    create_res = client.post("/api/v1/teams", json={
        "name": ALPHA_TEAM_NAME,
        "description": "Dedicated recruitment squad for high-conversion campaigns",
        "tl_id": "Kavya Sharma"
    }, headers=headers)
    assert create_res.status_code == 201
    created_team = create_res.json()
    assert created_team["name"] == ALPHA_TEAM_NAME
    assert created_team["branchId"] == "HYD"
    assert created_team["tlName"] == "Kavya Sharma"

    # 2. Duplicate Team Name rejection
    dup_res = client.post("/api/v1/teams", json={
        "name": ALPHA_TEAM_NAME,
        "description": "Duplicate attempt"
    }, headers=headers)
    assert dup_res.status_code == 400
    assert "already exists in this branch" in dup_res.json()["detail"]


def test_anusha_cannot_be_assigned_to_another_team_without_explicit_reassignment():
    """Assigning Anusha to an existing team without confirm_reassignment=True is rejected."""
    priya_token = get_token("7009100027")
    headers = {"Authorization": f"Bearer {priya_token}"}

    teams_data = client.get("/api/v1/teams", headers=headers).json()
    alpha_team = next(t for t in teams_data["teams"] if t["name"] == ALPHA_TEAM_NAME)

    res = client.post(f"/api/v1/teams/{alpha_team['id']}/assign-leader", json={
        "team_id": alpha_team["id"],
        "tl_id": "QA Person 007",
        "confirm_reassignment": False,
        "reason": "Invalid assignment without confirmation"
    }, headers=headers)
    assert res.status_code == 400
    assert "already assigned to" in res.json()["detail"]
    assert "NIAT Admissions Team" in res.json()["detail"]


def test_assign_existing_team_leader_explicit_reassignment():
    """Explicit reassignment moves TL, clears previous team, and preserves history."""
    priya_token = get_token("7009100027")
    headers = {"Authorization": f"Bearer {priya_token}"}

    teams_data = client.get("/api/v1/teams", headers=headers).json()
    alpha_team = next(t for t in teams_data["teams"] if t["name"] == ALPHA_TEAM_NAME)
    mru_team_orig = next(t for t in teams_data["teams"] if "MRU" in t["name"])

    # 1. Attempt to assign Shiva (currently leads MRU) without confirmation -> must fail
    fail_res = client.post(f"/api/v1/teams/{alpha_team['id']}/assign-leader", json={
        "team_id": alpha_team["id"],
        "tl_id": "QA Person 089",
        "confirm_reassignment": False,
        "reason": "Realigning without confirm"
    }, headers=headers)
    assert fail_res.status_code == 400
    assert "already assigned to" in fail_res.json()["detail"]

    # 2. Assign with explicit confirm_reassignment = True -> must succeed
    assign_res = client.post(f"/api/v1/teams/{alpha_team['id']}/assign-leader", json={
        "team_id": alpha_team["id"],
        "tl_id": "QA Person 089",
        "confirm_reassignment": True,
        "reason": "Realigning experienced TL to Alpha squad"
    }, headers=headers)
    assert assign_res.status_code == 200
    assert assign_res.json()["success"] is True

    # 3. Verify Shiva's previous team (MRU) is left with NO active Team Leader
    updated_teams = client.get("/api/v1/teams", headers=headers).json()["teams"]
    mru_team = next(t for t in updated_teams if t["id"] == mru_team_orig["id"])
    assert mru_team["tlId"] is None
    assert mru_team["tlName"] is None

    # 4. Verify Alpha team has Shiva
    alpha_updated = next(t for t in updated_teams if t["id"] == alpha_team["id"])
    assert alpha_updated["tlName"] == "QA Person 089"

    # 5. Verify audit log preserves history
    logs_res = client.get("/api/v1/teams/audit-logs", headers=headers)
    assert logs_res.status_code == 200
    logs = logs_res.json()
    assert any(log["action"] == "REASSIGN_LEADER" for log in logs)

    # 6. Verify exactly one active TeamLeadership row across the entire organization for Shiva
    db = SessionLocal()
    shiva = db.query(User).filter(User.phone == "7009100036").first()
    active_shiva_leads = db.query(TeamLeadership).filter(
        TeamLeadership.user_id == shiva.id,
        TeamLeadership.ended_at.is_(None),
        TeamLeadership.leadership_role == "TEAM_LEADER"
    ).all()
    assert len(active_shiva_leads) == 1
    db.close()


def test_database_constraint_rejects_duplicate_active_tl_assignment():
    """Phase 3 Requirement: Database constraint strictly rejects duplicate active TL assignments at DB level."""
    db = SessionLocal()
    anusha = db.query(User).filter(User.phone == "7009100033").first()
    bza_branch = db.query(Branch).filter(Branch.code == "BZA").first()
    bza_team = db.query(Team).filter(Team.branch_id == bza_branch.id).first()
    raja = db.query(User).filter(User.phone == "7009100026").first()
    priya = db.query(User).filter(User.phone == "7009100027").first()
    hyd_branch = db.query(Branch).filter(Branch.code == "HYD").first()

    # 1. Anusha already has an active leadership row for NIAT.
    # Attempting to insert another active TeamLeadership row for Anusha must violate the partial unique index.
    dup_lead = TeamLeadership(
        team_id=bza_team.id,
        user_id=anusha.id,
        leadership_role="TEAM_LEADER",
        assigned_by=raja.id,
    )
    db.add(dup_lead)
    with pytest.raises(Exception) as exc_lead:
        db.commit()
    db.rollback()
    err_str = str(exc_lead.value).lower()
    assert "unique" in err_str or "integrity" in err_str or "uq_active_tl_per_user" in err_str

    # 2. Duplicate team name in same branch must violate uq_team_name_per_branch
    dup_team = Team(
        branch_id=hyd_branch.id,
        name="NIAT Admissions Team",
        active=True,
        created_by=priya.id,
    )
    db.add(dup_team)
    with pytest.raises(Exception) as exc_team:
        db.commit()
    db.rollback()
    err_team = str(exc_team.value).lower()
    assert "unique" in err_team or "integrity" in err_team or "uq_team_name_per_branch" in err_team
    db.close()


def test_cross_branch_team_access_rejected():
    """Branch Admin cannot create, alter, or assign teams in another branch."""
    priya_token = get_token("7009100027")  # HYD Branch Admin
    headers = {"Authorization": f"Bearer {priya_token}"}

    db = SessionLocal()
    bza_branch = db.query(Branch).filter(Branch.code == "BZA").first()
    bza_team = db.query(Team).filter(Team.branch_id == bza_branch.id).first()
    db.close()

    # Priya attempts to assign a leader to a BZA team
    res = client.post(f"/api/v1/teams/{bza_team.id}/assign-leader", json={
        "team_id": str(bza_team.id),
        "tl_id": "QA Person 007",
        "confirm_reassignment": True,
        "reason": "Unauthorized cross-branch assignment"
    }, headers=headers)
    assert res.status_code in [403, 404]


def test_concurrent_duplicate_assignment_rejected():
    """Requirement 3: Prevent concurrent requests from assigning the same TL to two active teams."""
    raja_token = get_token("7009100026")  # Super Admin Raja
    headers = {"Authorization": f"Bearer {raja_token}"}

    # Create two unassigned active teams
    t1_res = client.post("/api/v1/teams", json={
        "name": f"Concurrent Unit 1 {uuid.uuid4().hex[:6]}",
        "branch_id": "HYD"
    }, headers=headers)
    assert t1_res.status_code == 201
    t1_id = t1_res.json()["id"]

    t2_res = client.post("/api/v1/teams", json={
        "name": f"Concurrent Unit 2 {uuid.uuid4().hex[:6]}",
        "branch_id": "HYD"
    }, headers=headers)
    assert t2_res.status_code == 201
    t2_id = t2_res.json()["id"]

    # Ensure Kavya is unassigned
    db = SessionLocal()
    kavya = db.query(User).filter(User.phone == "9849099881").first()
    db.query(TeamLeadership).filter(TeamLeadership.user_id == kavya.id).delete()
    kavya.team_id = None
    db.commit()
    db.close()

    def assign_kavya(team_id: str):
        c = TestClient(app)
        return c.post(f"/api/v1/teams/{team_id}/assign-leader", json={
            "team_id": team_id,
            "tl_id": "Kavya Sharma",
            "confirm_reassignment": False,
            "reason": f"Concurrent test on {team_id}"
        }, headers=headers)

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
        f1 = executor.submit(assign_kavya, t1_id)
        f2 = executor.submit(assign_kavya, t2_id)
        r1 = f1.result()
        r2 = f2.result()

    statuses = [r1.status_code, r2.status_code]
    assert 200 in statuses, f"Expected at least one 200, got {statuses}"
    assert 400 in statuses, f"Expected concurrent duplicate rejection (400), got {statuses}"


def test_promote_caller_to_team_leader():
    """Promotion rejects an occupied target and succeeds for an eligible caller."""
    priya_token = get_token("7009100027")
    headers = {"Authorization": f"Bearer {priya_token}"}
    db = SessionLocal()
    hyd_branch = db.query(Branch).filter(Branch.code == "HYD").first()
    occupied_team = db.query(Team).filter(
        Team.branch_id == hyd_branch.id,
        Team.name == "NIAT Admissions Team",
    ).first()
    priya = db.query(User).filter(User.phone == "7009100027").one()
    raja = db.query(User).filter(User.phone == "7009100026").one()
    suffix = uuid.uuid4().hex[:8]
    caller = User(
        employee_code=f"EMP-PROMOTE-{suffix}",
        full_name="Synthetic Promotion Caller",
        phone=f"9966{str(uuid.uuid4().int)[-6:]}",
        password_hash=hash_password("Synthetic-Test-Only-Password"),
        role_code="CALLER",
        home_branch_id=hyd_branch.id,
        active=True,
        must_change_password=False,
    )
    target_team = Team(
        branch_id=hyd_branch.id,
        name=f"Synthetic Promotion Team {suffix}",
        created_by=priya.id,
    )
    db.add_all([caller, target_team])
    db.flush()
    db.add(AdminTeamAccess(
        admin_user_id=priya.id,
        team_id=target_team.id,
        granted_by=raja.id,
    ))
    db.commit()
    caller_id = str(caller.id)
    occupied_team_id = str(occupied_team.id)
    target_team_id = str(target_team.id)
    caller_db_id = caller.id
    target_team_db_id = target_team.id
    db.close()

    try:
        occupied = client.post("/api/v1/teams/promote-caller", json={
            "caller_id": caller_id,
            "assign_team_id": occupied_team_id,
            "reason": "Reject assignment to an already-led team",
        }, headers=headers)
        assert occupied.status_code == 409
        assert "already has an active Team Leader" in occupied.json()["detail"]

        promote_res = client.post("/api/v1/teams/promote-caller", json={
            "caller_id": caller_id,
            "assign_team_id": target_team_id,
            "reason": "Synthetic QA promotion",
        }, headers=headers)
        assert promote_res.status_code == 200
        promote_data = promote_res.json()
        assert promote_data["success"] is True
        assert promote_data["new_role"] == "TEAM_LEADER"

        # Anti-self-promotion check uses the actual authenticated user's ID.
        db = SessionLocal()
        priya_id = str(db.query(User.id).filter(User.phone == "7009100027").scalar())
        db.close()
        self_promote = client.post("/api/v1/teams/promote-caller", json={
            "caller_id": priya_id,
            "reason": "Promoting myself",
        }, headers=headers)
        assert self_promote.status_code == 400
        assert "Self-promotion forbidden" in self_promote.json()["detail"]
    finally:
        db = SessionLocal()
        db.query(TeamLeadership).filter(TeamLeadership.user_id == caller_db_id).delete()
        db.query(TeamMembership).filter(TeamMembership.user_id == caller_db_id).delete()
        db.query(AdminTeamAccess).filter(AdminTeamAccess.team_id == target_team_db_id).delete()
        db.query(Team).filter(Team.id == target_team_db_id).delete()
        db.query(User).filter(User.id == caller_db_id).delete()
        db.commit()
        db.close()


def test_manage_callers_assignment_and_reassignment():
    """Verify assigning and reassigning Callers with audit records."""
    priya_token = get_token("7009100027")
    headers = {"Authorization": f"Bearer {priya_token}"}

    teams_data = client.get("/api/v1/teams", headers=headers).json()
    alpha_team = next(t for t in teams_data["teams"] if t["name"] == ALPHA_TEAM_NAME)

    # Assign Deepa Nair to Alpha Team
    manage_res = client.post(f"/api/v1/teams/{alpha_team['id']}/manage-callers", json={
        "team_id": alpha_team["id"],
        "caller_ids_to_add": ["Deepa Nair"],
        "reason": "Initial staffing for Alpha Unit"
    }, headers=headers)
    assert manage_res.status_code == 200
    assert "Deepa Nair" in (manage_res.json()["added_callers"] + manage_res.json()["reassigned_callers"])

    # Verify audit log recorded
    logs_res = client.get("/api/v1/teams/audit-logs", headers=headers)
    assert logs_res.status_code == 200
    logs = logs_res.json()
    assert len(logs) > 0
    assert any(log["action"] in ["ASSIGN_CALLERS", "CREATE_TEAM", "ASSIGN_LEADER", "PROMOTE_CALLER"] for log in logs)


def test_get_eligible_leaders_endpoint_structure_and_status():
    """Verify GET /api/v1/teams/{id}/eligible-leaders returns expected structure with eligibility status."""
    priya_token = get_token("7009100027")  # HYD Branch Admin
    headers = {"Authorization": f"Bearer {priya_token}"}

    teams_data = client.get("/api/v1/teams", headers=headers).json()
    niat_team = next(t for t in teams_data["teams"] if "NIAT" in t["name"])

    res = client.get(f"/api/v1/teams/{niat_team['id']}/eligible-leaders", headers=headers)
    assert res.status_code == 200
    data = res.json()
    assert data["team_id"] == str(niat_team["id"])
    assert data["branch_id"] == "HYD"
    assert "leaders" in data
    leaders = data["leaders"]
    assert len(leaders) >= 2

    # Anusha is the current leader of NIAT team
    anusha = next(l for l in leaders if "QA Person 007" in l["name"])
    assert anusha["branch_id"] == "HYD"
    assert anusha["is_current_leader"] is True
    assert anusha["is_eligible"] is False
    assert anusha["eligibility_status"] == "CURRENT_LEADER"

    # Shiva is leading another team
    shiva = next((l for l in leaders if "QA Person 088" in l["name"]), None)
    if shiva and shiva["current_team_id"] and shiva["current_team_id"] != niat_team["id"]:
        assert shiva["is_eligible"] is False
        assert shiva["eligibility_status"] == "ASSIGNED_OTHER_TEAM"
        assert "A Team Leader can lead only one active team at a time" in shiva["eligibility_message"]


def test_eligible_leaders_branch_isolation_and_inactive_exclusion():
    """Verify branch isolation and exclusion of inactive users."""
    priya_token = get_token("7009100027")  # HYD Branch Admin
    headers = {"Authorization": f"Bearer {priya_token}"}

    db = SessionLocal()
    bza_branch = db.query(Branch).filter(Branch.code == "BZA").first()
    bza_team = db.query(Team).filter(Team.branch_id == bza_branch.id).first()
    hyd_branch = db.query(Branch).filter(Branch.code == "HYD").first()

    # 1. Cross-branch team access must return 403
    res_bza = client.get(f"/api/v1/teams/{bza_team.id}/eligible-leaders", headers=headers)
    assert res_bza.status_code == 403
    assert "Cross-branch access violation" in res_bza.json()["detail"]

    # 2. Inactive user must be excluded from eligible leaders list
    inactive_tl = db.query(User).filter(User.phone == "9000000001").first()
    if not inactive_tl:
        inactive_tl = User(
            employee_code="EMP-TL-INACT",
            full_name="Inactive TL Tester",
            phone="9000000001",
            email="inactive.tl@callers.internal",
            password_hash="test",
            role_code="TEAM_LEADER",
            designation="Team Leader",
            home_branch_id=hyd_branch.id,
            active=False,
        )
        db.add(inactive_tl)
        db.commit()
    else:
        inactive_tl.active = False
        db.commit()

    teams_data = client.get("/api/v1/teams", headers=headers).json()
    niat_team = next(t for t in teams_data["teams"] if "NIAT" in t["name"])
    res_hyd = client.get(f"/api/v1/teams/{niat_team['id']}/eligible-leaders", headers=headers)
    assert res_hyd.status_code == 200
    leader_names = [l["name"] for l in res_hyd.json()["leaders"]]
    assert "Inactive TL Tester" not in leader_names
    db.close()


def test_assign_team_leader_requires_audit_reason():
    """Reason for assignment is required for the audit trail."""
    priya_token = get_token("7009100027")
    headers = {"Authorization": f"Bearer {priya_token}"}

    teams_data = client.get("/api/v1/teams", headers=headers).json()
    niat_team = next(t for t in teams_data["teams"] if "NIAT" in t["name"])

    # Empty reason must fail with 400
    res = client.post(f"/api/v1/teams/{niat_team['id']}/assign-leader", json={
        "team_id": niat_team["id"],
        "tl_id": "Kavya Sharma",
        "reason": "   ",
    }, headers=headers)
    assert res.status_code == 400
    assert "reason for assignment is required" in res.json()["detail"]


def test_assign_inactive_team_leader_rejected():
    """Inactive employees must not be assigned as Team Leader."""
    priya_token = get_token("7009100027")
    headers = {"Authorization": f"Bearer {priya_token}"}

    teams_data = client.get("/api/v1/teams", headers=headers).json()
    niat_team = next(t for t in teams_data["teams"] if "NIAT" in t["name"])

    res = client.post(f"/api/v1/teams/{niat_team['id']}/assign-leader", json={
        "team_id": niat_team["id"],
        "tl_id": "Inactive TL Tester",
        "reason": "Attempt assigning inactive user",
    }, headers=headers)
    assert res.status_code == 400
    assert "Cannot assign inactive employee" in res.json()["detail"]
