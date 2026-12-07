from sqlalchemy import text, func, desc
from datetime import date
import datetime
import pytest
import time
from decimal import Decimal
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.core.database import SessionLocal
from backend.app.models.all_models import (
    User, Application, Student, StudentMatchReview, College, Branch, BranchCollege, WorkflowStage, WorkflowVersion, Request, RequestDecision,
    StageEvent, IncentiveLedger, BranchIncentiveRate, IncentiveCap, Team, TeamLeadership,
    TeamMembership, AdminTeamAccess, Notification, AuditLog, utc_now
)
from backend.app.core.security import hash_password

client = TestClient(app)


def login_as(phone: str, password: str = "Password@2026") -> dict:
    res = client.post("/api/v1/auth/login", json={"phone_or_email": phone, "password": password})
    assert res.status_code == 200, f"Login failed for {phone}: {res.text}"
    data = res.json()
    assert data.get("requires_otp") is True, f"Login must require OTP challenge: {data}"
    otp = data.get("dev_otp")
    assert otp, f"Test environment must return dev_otp: {data}"
    v_res = client.post("/api/v1/auth/verify-otp", json={"challenge_id": data["challenge_id"], "otp": otp})
    assert v_res.status_code == 200, f"Verify OTP failed for {phone}: {v_res.text}"
    token = v_res.cookies.get("callers_access_token")
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="module")
def tokens():
    return {
        "sa": login_as("7009100026"),      # Raja (Super Admin)
        "ba": login_as("7009100027"),      # Priya (Branch Admin HYD with Team 1 access)
        "mgr": login_as("7009100029"),     # Madhu (Manager Team 1)
        "tl": login_as("7009100033"),      # Anusha (Team Leader Team 1)
        "caller": login_as("7009100035"),  # Anil (Caller Team 1)
    }


@pytest.fixture(autouse=True)
def ensure_team_leadership():
    db = SessionLocal()
    priya = db.query(User).filter(User.phone == "7009100027").first()
    if priya:
        for team in db.query(Team).filter(Team.branch_id == priya.home_branch_id).all():
            acc = db.query(AdminTeamAccess).filter(
                AdminTeamAccess.admin_user_id == priya.id,
                AdminTeamAccess.team_id == team.id,
                AdminTeamAccess.revoked_at.is_(None)
            ).first()
            if not acc:
                db.add(AdminTeamAccess(admin_user_id=priya.id, team_id=team.id, granted_by=1, granted_at=utc_now()))
        db.commit()
    
    t1 = db.query(Team).filter(Team.id == 1).first()
    anusha = db.query(User).filter(User.phone == "7009100033").first()
    if t1 and anusha:
        anusha_lead = db.query(TeamLeadership).filter(
            TeamLeadership.user_id == anusha.id,
            TeamLeadership.team_id == t1.id,
            TeamLeadership.leadership_role == "TEAM_LEADER",
            TeamLeadership.ended_at.is_(None)
        ).first()
        if not anusha_lead:
            db.query(TeamLeadership).filter(
                TeamLeadership.user_id == anusha.id,
                TeamLeadership.ended_at.is_(None)
            ).update({"ended_at": utc_now()})
            db.flush()
            db.query(TeamLeadership).filter(
                TeamLeadership.team_id == t1.id,
                TeamLeadership.leadership_role == "TEAM_LEADER",
                TeamLeadership.ended_at.is_(None)
            ).update({"ended_at": utc_now()})
            db.flush()
            db.add(TeamLeadership(team_id=t1.id, user_id=anusha.id, leadership_role="TEAM_LEADER", assigned_by=1))
            db.commit()
            
    madhu = db.query(User).filter(User.phone == "7009100029").first()
    if t1 and madhu:
        madhu_lead = db.query(TeamLeadership).filter(
            TeamLeadership.user_id == madhu.id,
            TeamLeadership.team_id == t1.id,
            TeamLeadership.leadership_role == "MANAGER",
            TeamLeadership.ended_at.is_(None)
        ).first()
        if not madhu_lead:
            db.query(TeamLeadership).filter(
                TeamLeadership.team_id == t1.id,
                TeamLeadership.leadership_role == "MANAGER",
                TeamLeadership.ended_at.is_(None)
            ).update({"ended_at": utc_now()})
            db.flush()
            db.add(TeamLeadership(team_id=t1.id, user_id=madhu.id, leadership_role="MANAGER", assigned_by=1))
            db.commit()

    anil = db.query(User).filter(User.phone == "7009100035").first()
    if t1 and anil:
        anil_mem = db.query(TeamMembership).filter(
            TeamMembership.user_id == anil.id,
            TeamMembership.team_id == t1.id,
            TeamMembership.ended_at.is_(None)
        ).first()
        if not anil_mem:
            db.query(TeamMembership).filter(
                TeamMembership.user_id == anil.id,
                TeamMembership.ended_at.is_(None)
            ).update({"ended_at": utc_now()})
            db.flush()
            db.add(TeamMembership(team_id=t1.id, user_id=anil.id, assigned_by=1))
            db.commit()

    db.close()
    yield


def get_unique_phone(prefix: str = "9871") -> str:
    return f"{prefix}{int(time.time() * 1000) % 1000000:06d}"


def create_app(caller_headers, student_name="Rule Student", student_phone=None):
    if not student_phone:
        student_phone = get_unique_phone()
    res = client.post("/api/v1/applications", headers=caller_headers, json={
        "student_name": student_name,
        "student_phone": student_phone,
        "student_email": f"stu_{student_phone[-4:]}@example.com",
        "college_id": 1,
        "course_name": "B.Tech CSE"
    })
    assert res.status_code == 201, f"Failed to create app: {res.text}"
    app_data = res.json()
    db = SessionLocal()
    req = db.query(Request).filter(
        Request.application_id == app_data["id"],
        Request.request_type == "NEW_APPLICATION"
    ).first()
    if req:
        app_data["pending_request_id"] = req.id
    db.close()
    return app_data


# --------------------------------------------------------------------------
# Rule 8: Pending/rejected requests never change the official stage; pending cancellation not counted
# --------------------------------------------------------------------------
def test_rule_8_pending_rejected_never_change_official_stage_and_pending_cancellation_not_counted(tokens):
    app_data = create_app(tokens["caller"])
    app_id = app_data["id"]

    # TL approves new application
    res_tl = client.post(f"/api/v1/requests/{app_data['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    assert res_tl.status_code == 200, f"TL approval of new app failed: {res_tl.text}"
    approved_stage = client.get(f"/api/v1/applications/{app_id}", headers=tokens["caller"]).json()["current_stage"]

    # Caller submits stage update to stage 2
    db = SessionLocal()
    stg2 = db.query(WorkflowStage).filter(WorkflowStage.stage_order == 2, WorkflowStage.workflow_version_id == app_data["workflow_version_id"]).first()
    stg2_id = stg2.id
    stg2_name = stg2.name
    db.close()

    upd_res = client.post(f"/api/v1/applications/{app_id}/stage-update", headers=tokens["caller"], json={"stage": stg2_name, "stage_id": stg2_id})
    assert upd_res.status_code == 200, f"Stage update request failed: {upd_res.text}"
    req_id = upd_res.json()["request_id"]

    # While request is PENDING, official stage remains what it was before
    check_pending = client.get(f"/api/v1/applications/{app_id}", headers=tokens["caller"])
    assert check_pending.json()["current_stage"] == approved_stage

    # Reject request -> stage remains unchanged
    rej_res = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["tl"], json={"decision": "REJECTED", "remarks": "Documents incomplete"})
    assert rej_res.status_code == 200, f"TL rejection failed: {rej_res.text}"

    check_rejected = client.get(f"/api/v1/applications/{app_id}", headers=tokens["caller"])
    assert check_rejected.json()["current_stage"] == approved_stage

    # Pending cancellation does not count as CANCELLED in official status
    canc_res = client.post(f"/api/v1/applications/{app_id}/cancel", headers=tokens["caller"], json={"reason": "Testing pending cancellation"})
    assert canc_res.status_code == 200
    check_canc = client.get(f"/api/v1/applications/{app_id}", headers=tokens["caller"])
    assert check_canc.json()["lifecycle_status"] == "ACTIVE"


# --------------------------------------------------------------------------
# Rule 9: No direct stage changes, lifecycle edits or enrollment confirmation outside requests
# --------------------------------------------------------------------------
def test_rule_9_no_direct_stage_or_lifecycle_edits_outside_requests(tokens):
    app_data = create_app(tokens["caller"])
    app_id = app_data["id"]

    # Attempt direct PUT/PATCH to force stage or status change -> 404/405 (endpoint not supported)
    res_put = client.put(f"/api/v1/applications/{app_id}", headers=tokens["caller"], json={"current_stage": "ADMITTED", "lifecycle_status": "ENROLLED"})
    assert res_put.status_code in [404, 405]

    res_patch = client.patch(f"/api/v1/applications/{app_id}", headers=tokens["caller"], json={"current_stage": "ADMITTED"})
    assert res_patch.status_code in [404, 405]


# --------------------------------------------------------------------------
# Rule 11: Possible duplicate students flagged for review, never auto-merged
# --------------------------------------------------------------------------
def test_rule_11_duplicate_students_flagged_for_review_never_automerged(tokens):
    shared_phone = get_unique_phone("9988")
    # First student with phone
    app1 = create_app(tokens["caller"], student_name="Rahul Sharma", student_phone=shared_phone)

    # Second student with SAME phone but DIFFERENT name (e.g. sibling) for DIFFERENT college (so app creation succeeds)
    res2 = client.post("/api/v1/applications", headers=tokens["caller"], json={
        "student_name": "Pooja Sharma",
        "student_phone": shared_phone,
        "student_email": f"pooja_{shared_phone[-4:]}@example.com",
        "college_id": 2,
        "course_name": "B.Sc Nursing"
    })
    assert res2.status_code == 201
    app2 = res2.json()

    db = SessionLocal()
    s1 = db.query(Student).filter(Student.id == app1["student_id"]).first()
    s2 = db.query(Student).filter(Student.id == app2["student_id"]).first()
    assert s1 is not None and s2 is not None
    assert s1.id != s2.id, "Students must NOT be auto-merged into single record"
    assert s1.full_name == "Rahul Sharma"
    assert s2.full_name == "Pooja Sharma"

    # Verify match review entry
    review = db.query(StudentMatchReview).filter(
        StudentMatchReview.student_id == min(s1.id, s2.id),
        StudentMatchReview.matched_student_id == max(s1.id, s2.id)
    ).first()
    assert review is not None
    assert review.match_reason == "PHONE_MATCH_NAME_MISMATCH"
    assert review.status == "OPEN"
    db.close()


# --------------------------------------------------------------------------
# Rule 16: Owner = caller/TL on the application at final approval; never changed
# --------------------------------------------------------------------------
def test_rule_16_incentive_owner_locked_at_final_approval_immutable(tokens):
    app_data = create_app(tokens["caller"])
    db = SessionLocal()
    fin_stg = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app_data["workflow_version_id"],
        WorkflowStage.is_final_payment == True
    ).first()
    fin_stg_id = fin_stg.id
    fin_stg_name = fin_stg.name
    fin_stg_order = fin_stg.stage_order
    db.close()

    # Approve new app
    client.post(f"/api/v1/requests/{app_data['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})

    # Advance application to stage preceding final payment so final stage update is sequential
    db = SessionLocal()
    penult_stg = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app_data["workflow_version_id"],
        WorkflowStage.stage_order == fin_stg_order - 1
    ).first()
    app_obj = db.query(Application).filter(Application.id == app_data["id"]).first()
    app_obj.furthest_approved_stage_id = penult_stg.id
    db.commit()
    db.close()

    # Final payment: TL step 1, Manager step 2
    stg_req = client.post(f"/api/v1/applications/{app_data['id']}/stage-update", headers=tokens["caller"], json={"stage": fin_stg_name, "stage_id": fin_stg_id})
    req_id = stg_req.json()["request_id"]
    client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["tl"], json={"decision": "APPROVED", "remarks": "TL step 1"})
    client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["mgr"], json={"decision": "APPROVED", "remarks": "Mgr step 2"})

    # Verify owner in ledger is the caller
    db = SessionLocal()
    caller_user = db.query(User).filter(User.phone == "7009100035").first()
    ledger = db.query(IncentiveLedger).filter(IncentiveLedger.application_id == app_data["id"]).first()
    assert ledger is not None
    assert ledger.owner_user_id == caller_user.id
    db.close()


# --------------------------------------------------------------------------
# Rule 19: Missing rate remains immutable until a separate audited adjustment exists
# --------------------------------------------------------------------------
def test_rule_19_missing_rate_not_configured_notifications_and_resolution_audit(tokens):
    app_data = create_app(tokens["caller"])
    app_id = app_data["id"]

    db = SessionLocal()
    rates = db.query(BranchIncentiveRate).filter(BranchIncentiveRate.college_id == 1, BranchIncentiveRate.branch_id == 1).all()
    old_dates = {r.id: (r.effective_from, r.effective_to) for r in rates}
    past_date = utc_now().date() - datetime.timedelta(days=100)
    for r in rates:
        r.effective_to = past_date
    fin_stg = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app_data["workflow_version_id"],
        WorkflowStage.is_final_payment == True
    ).first()
    fin_stg_id = fin_stg.id
    fin_stg_name = fin_stg.name
    fin_stg_order = fin_stg.stage_order
    db.commit()
    db.close()

    try:
        # Approve new app
        client.post(f"/api/v1/requests/{app_data['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})

        # Advance to penult stage
        db = SessionLocal()
        penult_stg = db.query(WorkflowStage).filter(
            WorkflowStage.workflow_version_id == app_data["workflow_version_id"],
            WorkflowStage.stage_order == fin_stg_order - 1
        ).first()
        app_obj = db.query(Application).filter(Application.id == app_id).first()
        app_obj.furthest_approved_stage_id = penult_stg.id
        db.commit()
        db.close()

        # Final payment
        stg_req = client.post(f"/api/v1/applications/{app_id}/stage-update", headers=tokens["caller"], json={"stage": fin_stg_name, "stage_id": fin_stg_id})
        req_id = stg_req.json()["request_id"]
        s1 = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["tl"], json={"decision": "APPROVED", "remarks": "TL approve"})
        assert s1.status_code == 200
        s2 = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["mgr"], json={"decision": "APPROVED", "remarks": "Mgr approve"})
        assert s2.status_code == 200

        # Verify ledger is NOT_CONFIGURED
        db = SessionLocal()
        ledger = db.query(IncentiveLedger).filter(IncentiveLedger.application_id == app_id).first()
        assert ledger is not None
        assert ledger.status == "NOT_CONFIGURED"

        # Verify notifications for BA, Manager, Super Admin
        notifications = db.query(Notification).filter(
            Notification.application_id == app_id,
            Notification.notification_type == "INCENTIVE_RATE_MISSING"
        ).all()
        recipients = {n.recipient_user_id for n in notifications}
        ba_user = db.query(User).filter(User.phone == "7009100027").first()
        mgr_user = db.query(User).filter(User.phone == "7009100029").first()
        sa_user = db.query(User).filter(User.phone == "7009100026").first()
        assert ba_user.id in recipients
        assert mgr_user.id in recipients
        assert sa_user.id in recipients

        # Configure rate (restore active effective_to) and resolve
        active_rates = db.query(BranchIncentiveRate).filter(BranchIncentiveRate.college_id == 1, BranchIncentiveRate.branch_id == 1).all()
        for r in active_rates:
            r.effective_to = old_dates[r.id][1]
        db.commit()
        ledger_id = ledger.id
        db.close()

        # Resolution must fail closed: settlement requires a separate audited adjustment.
        res_resolve = client.post(f"/api/v1/incentives/ledger/{ledger_id}/resolve", headers=tokens["ba"])
        assert res_resolve.status_code == 409
        assert "separate audited incentive adjustment" in res_resolve.json()["detail"]

        # Verify the original financial row and audit trail remain untouched.
        db = SessionLocal()
        unchanged = db.query(IncentiveLedger).filter(IncentiveLedger.id == ledger_id).one()
        assert unchanged.status == "NOT_CONFIGURED"
        assert unchanged.amount is None
        audit = db.query(AuditLog).filter(
            AuditLog.action == "RESOLVE_INCENTIVE_RATE",
            AuditLog.entity_id == str(ledger_id)
        ).first()
        assert audit is None
        db.close()
    finally:
        db = SessionLocal()
        for r_id, (f_date, t_date) in old_dates.items():
            r = db.query(BranchIncentiveRate).filter(BranchIncentiveRate.id == r_id).first()
            if r:
                r.effective_from = f_date
                r.effective_to = t_date
        db.commit()
        db.close()


# --------------------------------------------------------------------------
# Rule 20: Earnings visible only to earner, authorized Branch Admin, Super Admin
# --------------------------------------------------------------------------
def test_rule_20_earnings_privacy_scope(tokens):
    # Caller can access their own summary
    caller_summary = client.get("/api/v1/incentives/summary", headers=tokens["caller"])
    assert caller_summary.status_code == 200

    # Branch Admin for that branch can access summary
    ba_summary = client.get("/api/v1/incentives/summary", headers=tokens["ba"])
    assert ba_summary.status_code == 200

    # Super Admin can access summary
    sa_summary = client.get("/api/v1/incentives/summary", headers=tokens["sa"])
    assert sa_summary.status_code == 200


# --------------------------------------------------------------------------
# Rule 21: No payout tracking (no Paid status, no payout dates)
# --------------------------------------------------------------------------
def test_rule_21_no_payout_tracking_no_paid_status(tokens):
    res = client.get("/api/v1/incentives/ledger?status=PAID", headers=tokens["sa"])
    assert res.status_code in [200, 400]
    if res.status_code == 200:
        data = res.json()
        assert len(data) == 0, "No records can ever have status PAID"


# --------------------------------------------------------------------------
# Rule 23: When a TL moves teams, callers stay with their team
# --------------------------------------------------------------------------
def test_rule_23_tl_moves_teams_callers_stay_with_team(tokens):
    db = SessionLocal()
    hyd_branch = db.query(Branch).filter(Branch.code == "HYD").first()
    ba = db.query(User).filter(User.phone == "7009100027").first()
    raja = db.query(User).filter(User.phone == "7009100026").first()
    fresh_phone = get_unique_phone("9944")
    fresh_caller = User(
        employee_code=f"EMP-TEST-{fresh_phone[-4:]}",
        full_name="Temp Team Caller",
        phone=fresh_phone,
        password_hash=hash_password("Password@2026"),
        role_code="CALLER",
        home_branch_id=hyd_branch.id,
        active=True,
        must_change_password=False
    )
    db.add(fresh_caller)
    db.flush()
    fresh_caller_id = fresh_caller.id

    t = Team(branch_id=hyd_branch.id, name="Rule 23 Temporary Team", created_by=raja.id)
    db.add(t)
    db.flush()
    tm = TeamMembership(team_id=t.id, user_id=fresh_caller_id, started_at=utc_now(), assigned_by=raja.id)
    db.add(tm)
    db.add(AdminTeamAccess(
        admin_user_id=ba.id,
        team_id=t.id,
        granted_by=raja.id,
    ))
    db.commit()
    team_id = t.id
    db.close()

    try:
        # Assign TL to temporary team
        res = client.post(f"/api/v1/teams/{team_id}/assign-leader", headers=tokens["ba"], json={
            "team_id": str(team_id),
            "tl_id": "QA Person 007",
            "confirm_reassignment": True,
            "reason": "Assigning TL to test team"
        })
        assert res.status_code in [200, 400]

        # Verify caller still belongs to the temporary team
        db = SessionLocal()
        membership = db.query(TeamMembership).filter(TeamMembership.team_id == team_id, TeamMembership.user_id == fresh_caller_id, TeamMembership.ended_at.is_(None)).first()
        assert membership is not None, "Callers must stay with their team when TL moves"
        db.close()
    finally:
        db = SessionLocal()
        db.query(TeamLeadership).filter(TeamLeadership.team_id == team_id).delete()
        db.query(TeamMembership).filter(TeamMembership.team_id == team_id).delete()
        db.query(AdminTeamAccess).filter(AdminTeamAccess.team_id == team_id).delete()
        db.query(Team).filter(Team.id == team_id).delete()
        db.query(User).filter(User.id == fresh_caller_id).delete()
        db.commit()
        db.close()


# --------------------------------------------------------------------------
# Rule 25: Branch Admin manages only Managers/TLs/Callers in authorized teams; cannot create admins or raise roles
# --------------------------------------------------------------------------
def test_rule_25_branch_admin_cannot_create_admins_or_raise_roles(tokens):
    # BA attempting to create a Super Admin -> 403
    res_sa = client.post("/api/v1/users", headers=tokens["ba"], json={
        "name": "Rogue Super Admin",
        "phone": get_unique_phone("9955"),
        "role": "SUPER_ADMIN",
        "branch_id": "HYD",
        "designation": "Super Admin"
    })
    assert res_sa.status_code == 403

    # BA attempting to create a Branch Admin -> 403
    res_ba = client.post("/api/v1/users", headers=tokens["ba"], json={
        "name": "Rogue Branch Admin",
        "phone": get_unique_phone("9956"),
        "role": "BRANCH_ADMIN",
        "branch_id": "HYD",
        "designation": "Branch Admin"
    })
    assert res_ba.status_code == 403


# --------------------------------------------------------------------------
# Rule 26: Deactivated users can't log in or act; open applications must be handed over first
# --------------------------------------------------------------------------
def test_rule_26_deactivated_users_cannot_login_or_act(tokens):
    db = SessionLocal()
    inact_phone = get_unique_phone("9966")
    u = User(
        employee_code=f"EMP-INACT-{inact_phone[-4:]}",
        full_name="Inactive User",
        phone=inact_phone,
        password_hash=hash_password("Password@2026"),
        role_code="CALLER",
        home_branch_id=1,
        active=False
    )
    db.add(u)
    db.commit()
    db.close()

    # Login attempt for deactivated user returns 401
    login_res = client.post("/api/v1/auth/login", json={"phone_or_email": inact_phone, "password": "Password@2026"})
    assert login_res.status_code == 401
    assert "inactive" in login_res.json()["detail"].lower()


# --------------------------------------------------------------------------
# Rule 27: Home pages: SA company + branch filter; BA only their teams; Manager only managed teams, no money
# --------------------------------------------------------------------------
def test_rule_27_home_pages_scope_and_manager_no_money(tokens):
    # Manager overview has NO monetary values
    mgr_dash = client.get("/api/v1/dashboard/overview", headers=tokens["mgr"])
    assert mgr_dash.status_code == 200
    mgr_data = mgr_dash.json()
    card_ids = [c["id"] for c in mgr_data.get("cards", [])]
    assert "incentives_earned" not in card_ids
    assert "incentives" not in card_ids

    # BA overview has scope and incentive totals for their teams
    ba_dash = client.get("/api/v1/dashboard/overview", headers=tokens["ba"])
    assert ba_dash.status_code == 200


# --------------------------------------------------------------------------
# Rule 28: Incentive totals card for BA (their teams) and SA (company -> branch -> team -> caller)
# --------------------------------------------------------------------------
def test_rule_28_incentive_totals_card_scoping(tokens):
    sa_kpi = client.get("/api/v1/incentives/kpi/summary", headers=tokens["sa"])
    assert sa_kpi.status_code == 200
    assert "company_total" in sa_kpi.json()

    ba_kpi = client.get("/api/v1/incentives/kpi/summary", headers=tokens["ba"])
    assert ba_kpi.status_code == 200
    assert "branches" in ba_kpi.json()


# --------------------------------------------------------------------------
# Rule 30: Only Super Admin exports data
# --------------------------------------------------------------------------
def test_rule_30_only_super_admin_exports_data(tokens):
    # Caller, TL, Manager, BA attempting to export applications -> 403
    for role_key in ["caller", "tl", "mgr", "ba"]:
        app_exp = client.get("/api/v1/applications/export", headers=tokens[role_key])
        assert app_exp.status_code == 403, f"Expected 403 for {role_key} on app export, got {app_exp.status_code}"

        inc_exp = client.get("/api/v1/incentives/export", headers=tokens[role_key])
        assert inc_exp.status_code == 403, f"Expected 403 for {role_key} on incentive export, got {inc_exp.status_code}"

    # Super Admin can export applications and incentives
    sa_app_exp = client.get("/api/v1/applications/export", headers=tokens["sa"])
    assert sa_app_exp.status_code == 200
    assert sa_app_exp.json()["total_records"] >= 0

    sa_inc_exp = client.get("/api/v1/incentives/export", headers=tokens["sa"])
    assert sa_inc_exp.status_code == 200
    assert sa_inc_exp.json()["total_records"] >= 0


# ==========================================================================
# Item 2: REFERRER vs OWNER & HANDOVER TESTS (Rule 26)
# ==========================================================================
def test_item_2_a_deactivating_caller_with_open_applications_refused(tokens):
    """
    Item 2(a): deactivating a caller with open applications is refused until they are handed over.
    """
    db = SessionLocal()
    phone1 = get_unique_phone("9911")
    caller1 = User(
        employee_code=f"EMP-CLR-{phone1[-4:]}",
        full_name=f"Caller OpenApps {phone1[-4:]}",
        phone=phone1,
        password_hash=hash_password("Password@2026"),
        role_code="CALLER",
        home_branch_id=1,
        active=True,
        must_change_password=False
    )
    db.add(caller1)
    db.flush()
    # Add to team 1
    db.add(TeamMembership(team_id=1, user_id=caller1.id, started_at=utc_now(), assigned_by=1))
    db.commit()
    caller1_id = caller1.id
    db.close()

    caller1_token = login_as(phone1)

    # Caller 1 creates an open application
    app_data = create_app(caller1_token)
    app_id = app_data["id"]

    # Branch Admin attempts to deactivate caller 1 -> Must be refused (400)
    res_deact = client.post(f"/api/v1/users/{caller1_id}/deactivate", headers=tokens["ba"], json={
        "reason": "Attempted departure with open apps"
    })
    assert res_deact.status_code == 400
    assert "open application(s) must be handed over first" in res_deact.json()["detail"].lower()

    # Verify caller 1 is still active
    db = SessionLocal()
    u1 = db.query(User).filter(User.id == caller1_id).first()
    assert u1.active is True
    db.close()


def test_item_2_b_handover_new_caller_sees_apps_and_old_one_does_not(tokens):
    """
    Item 2(b): after handover the new caller sees the applications and the old one doesn't.
    """
    db = SessionLocal()
    phone1 = get_unique_phone("9912")
    phone2 = get_unique_phone("9913")
    c1 = User(employee_code=f"EMP-C1-{phone1[-4:]}", full_name="Old Caller", phone=phone1, password_hash=hash_password("Password@2026"), role_code="CALLER", home_branch_id=1, active=True, must_change_password=False)
    c2 = User(employee_code=f"EMP-C2-{phone2[-4:]}", full_name="New Caller", phone=phone2, password_hash=hash_password("Password@2026"), role_code="CALLER", home_branch_id=1, active=True, must_change_password=False)
    db.add_all([c1, c2])
    db.flush()
    anil = db.query(User).filter(User.phone == "7009100035").first()
    anil_mem = db.query(TeamMembership).filter(TeamMembership.user_id == anil.id, TeamMembership.ended_at.is_(None)).first()
    target_team = anil_mem.team_id if anil_mem else 1
    db.add(TeamMembership(team_id=target_team, user_id=c1.id, started_at=utc_now(), assigned_by=1))
    db.add(TeamMembership(team_id=target_team, user_id=c2.id, started_at=utc_now(), assigned_by=1))
    db.commit()
    c1_id, c2_id = c1.id, c2.id
    db.close()

    t1 = login_as(phone1)
    t2 = login_as(phone2)

    # Old caller creates an app
    app_data = create_app(t1)
    app_id = app_data["id"]

    # Before handover: old caller sees it, new caller doesn't
    res1_before = client.get("/api/v1/applications", headers=t1)
    assert any(a["id"] == app_id for a in res1_before.json())
    res2_before = client.get("/api/v1/applications", headers=t2)
    assert not any(a["id"] == app_id for a in res2_before.json())

    # Branch admin performs handover from c1 to c2
    res_ho = client.post("/api/v1/applications/handover", headers=tokens["ba"], json={
        "from_user_id": c1_id,
        "to_user_id": c2_id,
        "application_ids": [app_id],
        "reason": "Handover to new caller"
    })
    assert res_ho.status_code == 200
    assert res_ho.json()["count"] == 1

    # After handover: new caller sees it, old caller DOES NOT!
    res2_after = client.get("/api/v1/applications", headers=t2)
    assert any(a["id"] == app_id for a in res2_after.json())
    res1_after = client.get("/api/v1/applications", headers=t1)
    assert not any(a["id"] == app_id for a in res1_after.json())

    # Direct access: new caller gets 200, old caller gets 403
    assert client.get(f"/api/v1/applications/{app_id}", headers=t2).status_code == 200
    assert client.get(f"/api/v1/applications/{app_id}", headers=t1).status_code == 403

    # Now deactivating old caller succeeds because 0 open apps remain!
    res_deact = client.post(f"/api/v1/users/{c1_id}/deactivate", headers=tokens["ba"], json={"reason": "Completed handover"})
    assert res_deact.status_code == 200


def test_item_2_c_incentive_earned_keeps_original_owner_after_handover(tokens):
    """
    Item 2(c): an incentive already earned keeps its original owner after the handover.
    """
    db = SessionLocal()
    phone1 = get_unique_phone("9914")
    phone2 = get_unique_phone("9915")
    c1 = User(employee_code=f"EMP-O1-{phone1[-4:]}", full_name="Earner Caller", phone=phone1, password_hash=hash_password("Password@2026"), role_code="CALLER", home_branch_id=1, active=True, must_change_password=False)
    c2 = User(employee_code=f"EMP-O2-{phone2[-4:]}", full_name="Subsequent Caller", phone=phone2, password_hash=hash_password("Password@2026"), role_code="CALLER", home_branch_id=1, active=True, must_change_password=False)
    db.add_all([c1, c2])
    db.flush()
    anil = db.query(User).filter(User.phone == "7009100035").first()
    anil_mem = db.query(TeamMembership).filter(TeamMembership.user_id == anil.id, TeamMembership.ended_at.is_(None)).first()
    target_team = anil_mem.team_id if anil_mem else 1
    db.add(TeamMembership(team_id=target_team, user_id=c1.id, started_at=utc_now(), assigned_by=1))
    db.add(TeamMembership(team_id=target_team, user_id=c2.id, started_at=utc_now(), assigned_by=1))
    db.commit()
    c1_id, c2_id = c1.id, c2.id
    db.close()

    t1 = login_as(phone1)

    # Caller 1 creates an app and reaches final payment (EARNED incentive)
    app_data = create_app(t1)
    app_id = app_data["id"]

    db = SessionLocal()
    fin_stg = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app_data["workflow_version_id"],
        WorkflowStage.is_final_payment == True
    ).first()
    fin_stg_id = fin_stg.id
    fin_stg_name = fin_stg.name
    fin_stg_order = fin_stg.stage_order
    db.close()

    # Approvals
    client.post(f"/api/v1/requests/{app_data['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})

    # Advance to penult stage
    db = SessionLocal()
    penult_stg = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app_data["workflow_version_id"],
        WorkflowStage.stage_order == fin_stg_order - 1
    ).first()
    app_obj = db.query(Application).filter(Application.id == app_id).first()
    app_obj.furthest_approved_stage_id = penult_stg.id
    db.commit()
    db.close()

    stg_req = client.post(f"/api/v1/applications/{app_id}/stage-update", headers=t1, json={"stage": fin_stg_name, "stage_id": fin_stg_id})
    print("STG_REQ:", stg_req.status_code, stg_req.json())
    req_id = stg_req.json().get("request_id")
    r1 = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["tl"], json={"decision": "APPROVED", "remarks": "TL approve"})
    print("R1:", r1.status_code, r1.text)
    r2 = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["mgr"], json={"decision": "APPROVED", "remarks": "Mgr approve"})
    print("R2:", r2.status_code, r2.text)

    # Verify incentive is EARNED by caller 1
    db = SessionLocal()
    ledger_before = db.query(IncentiveLedger).filter(IncentiveLedger.application_id == app_id).first()
    assert ledger_before is not None
    assert ledger_before.status == "EARNED"
    assert ledger_before.owner_user_id == c1_id
    db.close()

    # Now perform handover to caller 2
    res_ho = client.post("/api/v1/applications/handover", headers=tokens["ba"], json={
        "from_user_id": c1_id,
        "to_user_id": c2_id,
        "application_ids": [app_id],
        "reason": "Handover to subsequent caller"
    })
    assert res_ho.status_code == 200

    # Application assigned_referrer is now caller 2, BUT incentive owner is STILL caller 1!
    db = SessionLocal()
    app_obj = db.query(Application).filter(Application.id == app_id).first()
    ledger_after = db.query(IncentiveLedger).filter(IncentiveLedger.application_id == app_id).first()
    assert app_obj.assigned_referrer_id == c2_id
    assert ledger_after.owner_user_id == c1_id, "Incentive owner MUST NEVER change after handover!"
    db.close()


# ==========================================================================
# Item 3: MISSING RULE TESTS (API pytest)
# ==========================================================================
def test_item_3_a_rule_14_workflow_versioning_existing_apps_keep_old_version(tokens):
    """
    Rule 14: after a college's workflow gets a new version, an existing application keeps its old
    version and its stages; new applications use the new version.
    Isolated: creates a dedicated college and workflow versions, leaving baseline untouched.
    """
    db = SessionLocal()
    clg_code = f"WFC_{get_unique_phone('9928')[-4:]}"
    clg = College(code=clg_code, name=f"Isolated Workflow College {clg_code}", location="Hyderabad", state="Telangana", active=True)
    db.add(clg)
    db.flush()
    clg_id = clg.id

    # Allocate college to branch 1
    db.add(BranchCollege(branch_id=1, college_id=clg_id, active=True, allocated_by=1))

    # Version 1 with 2 stages
    wv1 = WorkflowVersion(college_id=clg_id, version_no=1, is_active=True, change_notes="Initial v1", created_by=1)
    db.add(wv1)
    db.flush()
    wv1_id = wv1.id
    stg1 = WorkflowStage(workflow_version_id=wv1_id, stage_order=1, name="V1 Submitted", stage_type="APPLICATION", is_final_payment=False)
    stg2 = WorkflowStage(workflow_version_id=wv1_id, stage_order=2, name="V1 Enrolled", stage_type="FINAL_ENROLLMENT", is_final_payment=True)
    db.add_all([stg1, stg2])
    db.commit()
    db.close()

    # 1. Create application on Version 1
    phone_old = get_unique_phone("9928")
    res_app_old = client.post("/api/v1/applications", headers=tokens["caller"], json={
        "student_name": "Old Workflow Student",
        "student_phone": phone_old,
        "college_id": clg_id,
        "course_name": "B.Tech CSE"
    })
    assert res_app_old.status_code == 201, f"Create v1 app failed: {res_app_old.text}"
    app_old = res_app_old.json()
    assert app_old["workflow_version_id"] == wv1_id

    # 2. Deactivate v1, create and activate Version 2
    db = SessionLocal()
    db.query(WorkflowVersion).filter(WorkflowVersion.id == wv1_id).update({"is_active": False})
    wv2 = WorkflowVersion(college_id=clg_id, version_no=2, is_active=True, change_notes="Upgraded v2", created_by=1)
    db.add(wv2)
    db.flush()
    wv2_id = wv2.id
    stg2_1 = WorkflowStage(workflow_version_id=wv2_id, stage_order=1, name="V2 Submitted", stage_type="APPLICATION", is_final_payment=False)
    stg2_2 = WorkflowStage(workflow_version_id=wv2_id, stage_order=2, name="V2 Verification", stage_type="DOCUMENTATION", is_final_payment=False)
    stg2_3 = WorkflowStage(workflow_version_id=wv2_id, stage_order=3, name="V2 Enrolled", stage_type="FINAL_ENROLLMENT", is_final_payment=True)
    db.add_all([stg2_1, stg2_2, stg2_3])
    db.commit()
    db.close()

    # 3. Create application on Version 2
    phone_new = get_unique_phone("9929")
    res_app_new = client.post("/api/v1/applications", headers=tokens["caller"], json={
        "student_name": "New Workflow Student",
        "student_phone": phone_new,
        "college_id": clg_id,
        "course_name": "B.Tech CSE"
    })
    assert res_app_new.status_code == 201, f"Create v2 app failed: {res_app_new.text}"
    app_new = res_app_new.json()

    # Existing application keeps old version!
    res_old = client.get(f"/api/v1/applications/{app_old['id']}", headers=tokens["caller"])
    assert res_old.status_code == 200
    assert res_old.json()["workflow_version_id"] == wv1_id

    # New application uses new version!
    res_new = client.get(f"/api/v1/applications/{app_new['id']}", headers=tokens["caller"])
    assert res_new.status_code == 200
    assert res_new.json()["workflow_version_id"] == wv2_id


def test_item_3_b_rule_24_leadership_and_membership_history_kept_with_dates(tokens):
    """
    Rule 24: leadership and membership changes keep history rows with start/end dates.
    """
    db = SessionLocal()
    phone = get_unique_phone("9920")
    user = User(employee_code=f"EMP-H-{phone[-4:]}", full_name="History Member", phone=phone, password_hash=hash_password("Password@2026"), role_code="CALLER", home_branch_id=1, active=True, must_change_password=False)
    db.add(user)
    db.flush()
    uid = user.id

    # 1. Ensure at least two teams exist
    teams = db.query(Team).all()
    if len(teams) < 2:
        b = db.query(Branch).first()
        extra_t = Team(branch_id=b.id, name=f"Extra History Team {uuid.uuid4().hex[:6]}", active=True, created_by=1)
        db.add(extra_t)
        db.commit()
        teams = db.query(Team).all()
    t1_id = teams[0].id
    t2_id = teams[1].id

    # Add membership to Team 1
    t1_start = utc_now() - datetime.timedelta(days=30)
    tm1 = TeamMembership(team_id=t1_id, user_id=uid, started_at=t1_start, assigned_by=1)
    db.add(tm1)
    db.commit()

    # 2. End membership in Team 1 and move to Team 2
    t1_end = utc_now()
    tm1_db = db.query(TeamMembership).filter(TeamMembership.team_id == t1_id, TeamMembership.user_id == uid, TeamMembership.ended_at.is_(None)).first()
    tm1_db.ended_at = t1_end
    tm2 = TeamMembership(team_id=t2_id, user_id=uid, started_at=t1_end, assigned_by=1)
    db.add(tm2)
    db.commit()
    db.close()

    # Verify both membership rows exist with correct start/end dates
    db = SessionLocal()
    hist_memberships = db.query(TeamMembership).filter(TeamMembership.user_id == uid).order_by(TeamMembership.started_at.asc()).all()
    assert len(hist_memberships) == 2, "Both membership history rows must be preserved!"
    assert hist_memberships[0].ended_at is not None
    assert hist_memberships[1].ended_at is None
    assert hist_memberships[0].team_id == t1_id
    assert hist_memberships[1].team_id == t2_id
    db.close()


def test_item_3_c_rule_27_home_endpoints_default_all_time_and_month_filter(tokens):
    """
    Rule 27: home endpoints default to All time; month filter changes the figures.
    """
    # Default without parameter: period is All time
    res_default = client.get("/api/v1/dashboard/overview", headers=tokens["sa"])
    assert res_default.status_code == 200
    data_def = res_default.json()
    assert data_def["period"] == "ALL"

    # With month filter: period is applied
    res_month = client.get("/api/v1/dashboard/overview?period=2026-10", headers=tokens["sa"])
    assert res_month.status_code == 200
    data_month = res_month.json()
    assert data_month["period"] == "2026-10"


def test_item_3_d_rule_28_super_admin_incentive_totals_coherence(tokens):
    """
    Rule 28: Super Admin incentive totals: company = sum of branches = sum of teams = sum of callers.
    """
    res_kpi = client.get("/api/v1/incentives/kpi/summary", headers=tokens["sa"])
    assert res_kpi.status_code == 200
    kpi_data = res_kpi.json()

    # Company total equals sum of branches
    comp_earned = kpi_data["company_total"]["earned_amount"]
    branches_earned_sum = sum(b["earned_amount"] for b in kpi_data["branches"])
    assert abs(comp_earned - branches_earned_sum) < 0.01

    # Branch drilldown: branch total equals sum of teams equals sum of callers
    res_drill = client.get("/api/v1/incentives/kpi/branch/HYD", headers=tokens["sa"])
    assert res_drill.status_code == 200
    drill_data = res_drill.json()
    branch_earned = drill_data["earned_amount"]

    teams_earned_sum = sum(t["earned_amount"] for t in drill_data["teams"])
    callers_earned_sum = sum(c["earned_amount"] for t in drill_data["teams"] for c in t.get("callers", []))
    assert abs(branch_earned - teams_earned_sum) < 0.01
    assert abs(teams_earned_sum - callers_earned_sum) < 0.01


def test_rule_13_draft_is_saved_without_review_and_submitted_once(tokens):
    draft = client.post("/api/v1/applications", headers=tokens["caller"], json={
        "student_name": "Test Draft", "student_phone": get_unique_phone("9931"),
        "college_id": 1, "review_status": "DRAFT",
    })
    assert draft.status_code == 201, draft.text
    assert draft.json()["review_status"] == "DRAFT"
    app_id = draft.json()["id"]
    with SessionLocal() as db:
        assert db.query(Application).filter_by(id=app_id).one().review_status == "DRAFT"
        assert not db.query(Request).filter_by(application_id=app_id).count()

    export = client.get("/api/v1/applications/export", headers=tokens["sa"])
    assert export.status_code == 200
    assert all(row["id"] != app_id for row in export.json()["data"])
    blocked_stage = client.post(f"/api/v1/applications/{app_id}/stage-update", headers=tokens["caller"], json={"stage": "Application Started"})
    assert blocked_stage.status_code == 409

    submit = client.post(f"/api/v1/applications/{app_id}/submit", headers=tokens["caller"])
    assert submit.status_code == 200, submit.text
    assert submit.json()["review_status"] == "PENDING_REVIEW"
    assert client.post(f"/api/v1/applications/{app_id}/submit", headers=tokens["caller"]).status_code == 409
    with SessionLocal() as db:
        assert db.query(Request).filter_by(application_id=app_id, request_type="NEW_APPLICATION").count() == 1

    unsupported = client.post("/api/v1/applications", headers=tokens["caller"], json={
        "student_name": "Test FollowUp", "student_phone": get_unique_phone("9932"),
        "college_id": 1, "review_status": "FOLLOW_UP_REQUIRED",
    })
    assert unsupported.status_code == 422


def test_non_sequential_stage_progression_rejected(tokens):
    """
    Non-sequential stage progression rejected:
    An application cannot skip intermediate stages (e.g., from stage 1 to stage 3).
    """
    app_data = create_app(tokens["caller"])
    app_id = app_data["id"]

    # TL approves new application (moves to official stage order 1)
    res_tl = client.post(f"/api/v1/requests/{app_data['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    assert res_tl.status_code == 200

    db = SessionLocal()
    stg3 = db.query(WorkflowStage).filter(WorkflowStage.stage_order == 3, WorkflowStage.workflow_version_id == app_data["workflow_version_id"]).first()
    stg2 = db.query(WorkflowStage).filter(WorkflowStage.stage_order == 2, WorkflowStage.workflow_version_id == app_data["workflow_version_id"]).first()
    db.close()

    # Trying to jump directly to stage 3 is rejected
    res_skip = client.post(f"/api/v1/applications/{app_id}/stage-update", headers=tokens["caller"], json={
        "stage": stg3.name,
        "stage_id": stg3.id
    })
    assert res_skip.status_code == 400
    assert "Non-sequential stage progression rejected" in res_skip.json()["detail"]

    # Advancing sequentially to stage 2 succeeds
    res_seq = client.post(f"/api/v1/applications/{app_id}/stage-update", headers=tokens["caller"], json={
        "stage": stg2.name,
        "stage_id": stg2.id
    })
    assert res_seq.status_code == 200
    assert "request_id" in res_seq.json()


def test_item_4_a_rule_10_pending_cancellation_still_blocks_new_application(tokens):
    """
    Rule 10: a pending cancellation still blocks a new application for the same student + college.
    Only after official cancellation is approved is a new application permitted.
    """
    phone = get_unique_phone("9941")
    # 1. Create first application for student at College 2
    res1 = client.post("/api/v1/applications", headers=tokens["caller"], json={
        "student_name": "Student Rule10",
        "student_phone": phone,
        "college_id": 2,
        "course_name": "B.Tech"
    })
    assert res1.status_code == 201
    app1 = res1.json()

    # Approve new app request
    db = SessionLocal()
    req1 = db.query(Request).filter(Request.application_id == app1["id"], Request.request_type == "NEW_APPLICATION").first()
    db.close()
    client.post(f"/api/v1/requests/{req1.id}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})

    # 2. Submit cancellation request on App 1 -> cancellation request is PENDING
    res_cancel_req = client.post(f"/api/v1/applications/{app1['id']}/cancel", headers=tokens["caller"], json={
        "reason": "Student requested cancellation"
    })
    assert res_cancel_req.status_code == 200
    canc_req_id = res_cancel_req.json().get("request_id")

    # 3. While cancellation is pending, trying to create a new application for same student + college is BLOCKED
    res_block = client.post("/api/v1/applications", headers=tokens["caller"], json={
        "student_name": "Student Rule10",
        "student_phone": phone,
        "college_id": 2,
        "course_name": "B.Tech"
    })
    assert res_block.status_code == 400
    assert "Duplicate application blocked" in res_block.json()["detail"]

    # 4. Approve the cancellation request -> App 1 lifecycle status becomes CANCELLED
    res_dec = client.post(f"/api/v1/requests/{canc_req_id}/decisions", headers=tokens["tl"], json={
        "decision": "APPROVED"
    })
    assert res_dec.status_code == 200

    # 5. Now creating a new application for the same student + college SUCCEEDS!
    res_allowed = client.post("/api/v1/applications", headers=tokens["caller"], json={
        "student_name": "Student Rule10",
        "student_phone": phone,
        "college_id": 2,
        "course_name": "B.Tech"
    })
    assert res_allowed.status_code == 201


def test_item_4_b_rule_17_cap_lowering_is_blocked_when_branch_rate_exceeds_cap(tokens):
    """
    Approved Owner Decision O7: reject a cap reduction that conflicts with an
    active branch rate and identify the rate that must be revised first.
    """
    db = SessionLocal()
    today = date.today()
    branch = db.query(Branch).filter(Branch.code == "HYD").first()
    br_rate = db.query(BranchIncentiveRate).filter(
        BranchIncentiveRate.branch_id == branch.id,
        BranchIncentiveRate.college_id == 1
    ).first()
    assert br_rate is not None and br_rate.amount > Decimal("7000.00")
    original_caps = [
        (cap.id, cap.max_amount, cap.effective_from, cap.effective_to)
        for cap in db.query(IncentiveCap).filter(IncentiveCap.college_id == br_rate.college_id).all()
    ]
    rate_id = br_rate.id
    college_id = br_rate.college_id
    db.close()

    res_cap = client.post("/api/v1/incentives/caps", headers=tokens["sa"], json={
        "college_id": college_id,
        "max_amount": 7000.00,
        "effective_from": today.isoformat(),
    })
    assert res_cap.status_code == 409
    conflict = res_cap.json()["detail"]["conflicting_rates"]
    assert any(item["rate_id"] == rate_id for item in conflict)

    db = SessionLocal()
    assert [
        (cap.id, cap.max_amount, cap.effective_from, cap.effective_to)
        for cap in db.query(IncentiveCap).filter(IncentiveCap.college_id == college_id).all()
    ] == original_caps
    db.close()


def test_item_4_c_handover_authorization_target_checks_and_audit(tokens):
    """
    Handover:
    - only an authorized Branch Admin (or Super Admin) can hand over
    - target must be an active caller/TL in an authorized team
    - each handover writes an audit log entry
    """
    db = SessionLocal()
    anil = db.query(User).filter(User.phone == "7009100035").first()
    sneha = db.query(User).filter(User.phone == "7009100037").first()
    ba = db.query(User).filter(User.phone == "7009100027").first()
    anil_id = anil.id
    sneha_id = sneha.id
    ba_id = ba.id

    # Create open application assigned to caller Anil
    phone = get_unique_phone("9951")
    res_app = client.post("/api/v1/applications", headers=tokens["caller"], json={
        "student_name": "Student Handover Auth",
        "student_phone": phone,
        "college_id": 1,
        "course_name": "B.Tech"
    })
    assert res_app.status_code == 201
    app_id = res_app.json()["id"]

    # 1. Caller attempts handover -> 403 Forbidden
    res_caller = client.post("/api/v1/applications/handover", headers=tokens["caller"], json={
        "from_user_id": anil_id, "to_user_id": sneha_id, "application_ids": [app_id]
    })
    assert res_caller.status_code == 403

    # 2. Manager attempts handover -> 403 Forbidden
    res_mgr = client.post("/api/v1/applications/handover", headers=tokens["mgr"], json={
        "from_user_id": anil_id, "to_user_id": sneha_id, "application_ids": [app_id]
    })
    assert res_mgr.status_code == 403

    # 3. Branch Admin attempts handover to inactive caller -> 400 Bad Request
    inact = User(employee_code=f"EMP-IN-{phone[-4:]}", full_name="Inactive Person", phone=get_unique_phone("9952"), password_hash=hash_password("Password@2026"), role_code="CALLER", home_branch_id=1, active=False)
    db.add(inact)
    db.commit()
    inact_id = inact.id

    res_inact = client.post("/api/v1/applications/handover", headers=tokens["ba"], json={
        "from_user_id": anil_id, "to_user_id": inact_id, "application_ids": [app_id]
    })
    assert res_inact.status_code == 400

    # 4. Branch Admin attempts handover to another Branch Admin -> 400 Bad Request
    res_ba_target = client.post("/api/v1/applications/handover", headers=tokens["ba"], json={
        "from_user_id": anil_id, "to_user_id": ba_id, "application_ids": [app_id]
    })
    assert res_ba_target.status_code == 400

    # 5. Branch Admin hands over to active caller Sneha in authorized team -> 200 OK
    res_ok = client.post("/api/v1/applications/handover", headers=tokens["ba"], json={
        "from_user_id": anil_id, "to_user_id": sneha_id, "application_ids": [app_id], "reason": "Authorized test handover"
    })
    assert res_ok.status_code == 200
    assert res_ok.json()["count"] >= 1

    # 6. Verify AuditLog written
    db2 = SessionLocal()
    audit = db2.query(AuditLog).filter(
        AuditLog.action == "APPLICATION_HANDOVER",
        AuditLog.actor_user_id == ba_id
    ).order_by(desc(AuditLog.id)).first()
    assert audit is not None
    db2.close()
    assert str(app_id) in audit.entity_id
    db.close()

def test_college_edit_and_activation_are_persistent_and_audited(tokens):
    from uuid import uuid4

    payload = {
        "code": "QA" + uuid4().hex[:8].upper(),
        "name": "Synthetic College",
        "location": "QA City",
        "state": "QA State",
    }
    created = client.post("/api/v1/colleges", headers=tokens["sa"], json=payload)
    assert created.status_code == 201, created.text
    college_id = created.json()["id"]
    url = f"/api/v1/colleges/{college_id}"
    payload["name"] = "Synthetic College Edited"

    assert client.put(url, headers=tokens["caller"], json=payload).status_code == 403
    assert client.patch(f"{url}/status", headers=tokens["ba"], json={"active": False}).status_code == 403
    with SessionLocal() as db:
        row = db.get(College, college_id)
        assert (row.name, row.active) == ("Synthetic College", True)
        assert not db.query(AuditLog).filter_by(entity_id=str(college_id), entity_type="COLLEGE", action="COLLEGE_STATUS_CHANGED").count()

    updated = client.put(url, headers=tokens["sa"], json=payload)
    assert updated.status_code == 200, updated.text
    assert updated.json()["name"] == payload["name"]
    disabled = client.patch(f"{url}/status", headers=tokens["sa"], json={"active": False})
    assert disabled.status_code == 200, disabled.text
    assert disabled.json()["active"] is False
    with SessionLocal() as db:
        assert db.get(College, college_id).active is False

    blocked = client.post("/api/v1/applications", headers=tokens["caller"], json={
        "student_name": "Synthetic College Gate", "student_phone": get_unique_phone("9933"),
        "college_id": college_id,
    })
    assert blocked.status_code == 409

    enabled = client.patch(f"{url}/status", headers=tokens["sa"], json={"active": True})
    assert enabled.status_code == 200, enabled.text
    with SessionLocal() as db:
        row = db.get(College, college_id)
        assert (row.name, row.active, row.approval_status) == (payload["name"], True, "APPROVED")
        logs = db.query(AuditLog).filter_by(entity_type="COLLEGE", entity_id=str(college_id)).all()
        assert sum(log.action == "COLLEGE_UPDATED" for log in logs) == 1
        assert sum(log.action == "COLLEGE_STATUS_CHANGED" for log in logs) == 2

def test_workflow_publication_and_branch_rate_configuration(tokens):
    from uuid import uuid4

    code = "QA" + uuid4().hex[:8].upper()
    college = client.post("/api/v1/colleges", headers=tokens["sa"], json={
        "code": code, "name": "Synthetic Versioned College", "location": "QA", "state": "QA",
    })
    assert college.status_code == 201
    college_id = college.json()["id"]
    workflow_url = f"/api/v1/colleges/{college_id}/workflows"
    workflow = {"stages": [
        {"name": "Application Started", "stage_type": "APPLICATION"},
        {"name": "Final Enrollment", "stage_type": "FINAL_ENROLLMENT"},
    ]}
    assert client.post(workflow_url, headers=tokens["caller"], json=workflow).status_code == 403
    assert client.post(workflow_url, headers=tokens["sa"], json={"stages": workflow["stages"][::-1]}).status_code == 422
    first = client.post(workflow_url, headers=tokens["sa"], json=workflow)
    assert first.status_code == 201, first.text
    first_id = first.json()["id"]
    with SessionLocal() as db:
        admin_id = db.query(User).filter_by(role_code="SUPER_ADMIN").first().id
        db.add(BranchCollege(branch_id=1, college_id=college_id, allocated_by=admin_id, active=True))
        db.add(IncentiveCap(college_id=college_id, max_amount=10000, effective_from=date(2099, 1, 1), set_by=admin_id))
        db.commit()

    def create_application_for_workflow():
        result = client.post("/api/v1/applications", headers=tokens["caller"], json={
            "student_name": "Synthetic Workflow Student", "student_phone": get_unique_phone("9991"),
            "college_id": college_id,
        })
        assert result.status_code == 201, result.text
        return result.json()["id"]

    old_application = create_application_for_workflow()
    workflow["stages"][0]["name"] = "Application Received"
    second = client.post(workflow_url, headers=tokens["sa"], json=workflow)
    assert second.status_code == 201, second.text
    second_id = second.json()["id"]
    new_application = create_application_for_workflow()
    with SessionLocal() as db:
        assert db.get(Application, old_application).workflow_version_id == first_id
        assert db.get(Application, new_application).workflow_version_id == second_id
        assert db.get(WorkflowVersion, first_id).is_active is False
        assert db.get(WorkflowVersion, second_id).is_active is True
        assert db.query(WorkflowStage).filter_by(workflow_version_id=first_id, stage_order=1).one().name == "Application Started"
        assert db.query(AuditLog).filter_by(action="WORKFLOW_PUBLISHED", entity_id=str(second_id)).count() == 1

    rate_url = "/api/v1/incentives/branch-rates"
    rate = {"branch_id": 1, "college_id": college_id, "amount": "8000", "effective_from": "2099-01-01"}
    assert client.post(rate_url, headers=tokens["caller"], json=rate).status_code == 403
    assert client.post(rate_url, headers=tokens["sa"], json={**rate, "amount": "12000"}).status_code == 409
    assert client.post(rate_url, headers=tokens["sa"], json={**rate, "effective_from": "2020-01-01"}).status_code == 422
    original = client.post(rate_url, headers=tokens["sa"], json=rate)
    assert original.status_code == 201, original.text
    assert client.post(rate_url, headers=tokens["sa"], json=rate).status_code == 409
    old_rate = original.json()["id"]
    future = client.post(rate_url, headers=tokens["sa"], json={
        **rate, "amount": "9000", "effective_from": "2099-02-01", "supersedes_id": old_rate,
    })
    assert future.status_code == 201, future.text
    new_rate = future.json()["id"]
    with SessionLocal() as db:
        assert db.get(BranchIncentiveRate, old_rate).amount == Decimal("8000")
        assert db.get(BranchIncentiveRate, old_rate).effective_to == date(2099, 2, 1)
        assert db.get(BranchIncentiveRate, new_rate).amount == Decimal("9000")
        assert db.query(AuditLog).filter_by(action="BRANCH_RATE_CONFIGURED", entity_id=str(new_rate)).count() == 1
    history = client.get(workflow_url, headers=tokens["sa"])
    assert history.status_code == 200
    assert [(row["id"], row["is_active"]) for row in history.json()] == [(second_id, True), (first_id, False)]
    rate_history = client.get(rate_url, headers=tokens["sa"], params={"college_id": college_id})
    assert rate_history.status_code == 200
    assert [(row["id"], row["effective_to"]) for row in rate_history.json()["rates"]] == [
        (new_rate, None), (old_rate, "2099-02-01"),
    ]
    assert client.get(rate_url, headers=tokens["caller"], params={"college_id": college_id}).status_code == 403

def test_routine_policy_versions_preserve_pending_routes(tokens):
    from backend.app.models.all_models import ApprovalPolicyVersion

    url = "/api/v1/requests/approval-policies"
    key = "NEW_APPLICATION"

    def create_request():
        result = client.post("/api/v1/applications", headers=tokens["caller"], json={
            "student_name": "Synthetic Routing Student", "student_phone": get_unique_phone("9941"),
            "college_id": 1,
        })
        assert result.status_code == 201, result.text
        with SessionLocal() as db:
            row = db.query(Request).filter_by(application_id=result.json()["id"], request_type=key).one()
            return row.id, row.approval_policy_version_id

    before, policy_before = create_request()
    assert policy_before is None
    payload = {"request_type": key, "reviewer_roles": ["MANAGER"]}
    assert client.post(url, headers=tokens["caller"], json=payload).status_code == 403
    assert client.post(url, headers=tokens["sa"], json={**payload, "reviewer_roles": ["CALLER"]}).status_code == 422
    first = client.post(url, headers=tokens["sa"], json=payload)
    assert first.status_code == 201, first.text
    request, snapshot_id = create_request()
    assert snapshot_id == first.json()["id"]
    try:
        denied = client.post(f"/api/v1/requests/{request}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
        assert denied.status_code == 403
        with SessionLocal() as db:
            assert db.get(Request, request).status == "PENDING"
            assert not db.query(RequestDecision).filter_by(request_id=request).count()
        old = client.post(f"/api/v1/requests/{before}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
        assert old.status_code == 200, old.text
        second = client.post(url, headers=tokens["sa"], json={
            "request_type": key, "reviewer_roles": ["TEAM_LEADER", "MANAGER", "ASSISTANT_MANAGER"],
        })
        assert second.status_code == 201
        after, snapshot_after = create_request()
        assert snapshot_after == second.json()["id"]
        with SessionLocal() as db:
            assert db.get(Request, request).approval_policy_version_id == snapshot_id
            assert db.get(ApprovalPolicyVersion, snapshot_id).reviewer_roles == ["MANAGER"]
            assert db.query(AuditLog).filter_by(action="APPROVAL_POLICY_PUBLISHED", entity_id=str(snapshot_id)).count() == 1
        assert client.post(f"/api/v1/requests/{after}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"}).status_code == 200
        assert client.post(f"/api/v1/requests/{request}/decisions", headers=tokens["mgr"], json={"decision": "APPROVED"}).status_code == 200
    finally:
        # Restore baseline reviewer eligibility for subsequent tests while preserving policy history.
        client.post(url, headers=tokens["sa"], json={
            "request_type": key, "reviewer_roles": ["TEAM_LEADER", "MANAGER", "ASSISTANT_MANAGER"],
        })


def test_concurrent_workflow_publications_keep_exactly_one_active_version(tokens):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from uuid import uuid4

    college = client.post("/api/v1/colleges", headers=tokens["sa"], json={
        "code": "QA" + uuid4().hex[:8].upper(),
        "name": "Synthetic Concurrent Workflow College",
        "location": "QA",
        "state": "QA",
    })
    assert college.status_code == 201, college.text
    college_id = college.json()["id"]
    url = f"/api/v1/colleges/{college_id}/workflows"
    barrier = Barrier(2)

    def publish(name):
        with TestClient(app) as worker:
            barrier.wait(timeout=20)
            return worker.post(url, headers=tokens["sa"], json={"stages": [
                {"name": name, "stage_type": "APPLICATION"},
                {"name": "Final Enrollment", "stage_type": "FINAL_ENROLLMENT"},
            ]})

    with ThreadPoolExecutor(max_workers=2) as workers:
        responses = list(workers.map(publish, ["Application Received", "Application Started"]))
    assert [response.status_code for response in responses] == [201, 201], [
        response.text for response in responses
    ]
    ids = {response.json()["id"] for response in responses}
    with SessionLocal() as db:
        versions = (db.query(WorkflowVersion).filter_by(college_id=college_id)
                    .order_by(WorkflowVersion.version_no).all())
        assert {version.id for version in versions} == ids
        assert [version.version_no for version in versions] == [1, 2]
        assert [version.is_active for version in versions] == [False, True]
        assert db.query(AuditLog).filter(
            AuditLog.action == "WORKFLOW_PUBLISHED",
            AuditLog.entity_id.in_([str(version_id) for version_id in ids]),
        ).count() == 2


def test_newly_configured_branch_rate_is_pinned_on_qualification(tokens):
    from uuid import uuid4
    from backend.app.api.v1.incentives import REPORTING_TZ

    college = client.post("/api/v1/colleges", headers=tokens["sa"], json={
        "code": "QA" + uuid4().hex[:8].upper(), "name": "Synthetic Qualification College",
        "location": "QA", "state": "QA",
    })
    assert college.status_code == 201, college.text
    college_id = college.json()["id"]
    publication = client.post(f"/api/v1/colleges/{college_id}/workflows", headers=tokens["sa"], json={
        "stages": [{"name": "Application Started", "stage_type": "APPLICATION"},
                   {"name": "Final Enrollment", "stage_type": "FINAL_ENROLLMENT"}],
    })
    assert publication.status_code == 201, publication.text
    today = utc_now().astimezone(REPORTING_TZ).date()
    with SessionLocal() as db:
        admin = db.query(User).filter_by(role_code="SUPER_ADMIN").first()
        db.add(BranchCollege(branch_id=1, college_id=college_id, allocated_by=admin.id, active=True))
        db.add(IncentiveCap(college_id=college_id, max_amount=10000, effective_from=today, set_by=admin.id))
        db.commit()
        stage = db.query(WorkflowStage).filter_by(workflow_version_id=publication.json()["id"],
                                                    is_final_payment=True).one()
        stage_id, stage_name = stage.id, stage.name

    rate = client.post("/api/v1/incentives/branch-rates", headers=tokens["sa"], json={
        "branch_id": 1, "college_id": college_id, "amount": "7654", "effective_from": today.isoformat(),
    })
    assert rate.status_code == 201, rate.text
    application = client.post("/api/v1/applications", headers=tokens["caller"], json={
        "student_name": "Synthetic Qualification Student",
        "student_phone": get_unique_phone("9991"), "college_id": college_id,
    })
    assert application.status_code == 201, application.text
    record = application.json()
    with SessionLocal() as db:
        request = db.query(Request).filter_by(application_id=record["id"], request_type="NEW_APPLICATION").one()
        initial_request_id = request.id
    decision = client.post(f"/api/v1/requests/{initial_request_id}/decisions",
                           headers=tokens["tl"], json={"decision": "APPROVED"})
    assert decision.status_code == 200, decision.text
    stage_request = client.post(f"/api/v1/applications/{record['id']}/stage-update",
                                headers=tokens["caller"], json={"stage": stage_name, "stage_id": stage_id})
    assert stage_request.status_code < 300, stage_request.text
    request_id = stage_request.json()["request_id"]
    for reviewer in ("tl", "mgr"):
        decision = client.post(f"/api/v1/requests/{request_id}/decisions",
                               headers=tokens[reviewer], json={"decision": "APPROVED"})
        assert decision.status_code == 200, decision.text
    with SessionLocal() as db:
        ledger = db.query(IncentiveLedger).filter_by(application_id=record["id"]).one()
        assert ledger.rate_id == rate.json()["id"]
        assert ledger.branch_rate_amount == ledger.amount == Decimal("7654")
        assert ledger.cap_amount == Decimal("10000")
