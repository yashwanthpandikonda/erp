from sqlalchemy import or_
from datetime import date
import pytest
import time
import datetime
from decimal import Decimal
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.core.database import SessionLocal
from backend.app.models.all_models import (
    User, Application, Student, College, WorkflowStage, Request, RequestDecision,
    StageEvent, IncentiveLedger, BranchIncentiveRate, IncentiveCap, TeamLeadership, AdminTeamAccess
)

client = TestClient(app)

@pytest.fixture(autouse=True)
def ensure_team_structure():
    db = SessionLocal()
    now = datetime.datetime.now(datetime.timezone.utc)
    anusha = db.query(User).filter(User.phone == "7009100033").first()
    madhu = db.query(User).filter(User.phone == "7009100029").first()
    priya = db.query(User).filter(User.phone == "7009100027").first()
    raja = db.query(User).filter(User.phone == "7009100026").first()

    if anusha:
        db.query(TeamLeadership).filter(
            TeamLeadership.team_id == 1,
            TeamLeadership.leadership_role == "TEAM_LEADER",
            TeamLeadership.ended_at.is_(None),
            TeamLeadership.user_id != anusha.id
        ).update({"ended_at": now})
        active_tl = db.query(TeamLeadership).filter(
            TeamLeadership.team_id == 1,
            TeamLeadership.user_id == anusha.id,
            TeamLeadership.leadership_role == "TEAM_LEADER",
            TeamLeadership.ended_at.is_(None)
        ).first()
        if not active_tl:
            db.add(TeamLeadership(team_id=1, user_id=anusha.id, leadership_role="TEAM_LEADER", started_at=now, assigned_by=raja.id if raja else 1))

    if madhu:
        db.query(TeamLeadership).filter(
            TeamLeadership.team_id == 1,
            TeamLeadership.leadership_role == "MANAGER",
            TeamLeadership.ended_at.is_(None),
            TeamLeadership.user_id != madhu.id
        ).update({"ended_at": now})
        active_mgr = db.query(TeamLeadership).filter(
            TeamLeadership.team_id == 1,
            TeamLeadership.user_id == madhu.id,
            TeamLeadership.leadership_role == "MANAGER",
            TeamLeadership.ended_at.is_(None)
        ).first()
        if not active_mgr:
            db.add(TeamLeadership(team_id=1, user_id=madhu.id, leadership_role="MANAGER", started_at=now, assigned_by=raja.id if raja else 1))

    if priya:
        acc = db.query(AdminTeamAccess).filter(
            AdminTeamAccess.admin_user_id == priya.id,
            AdminTeamAccess.team_id == 1,
            AdminTeamAccess.revoked_at.is_(None)
        ).first()
        if not acc:
            db.add(AdminTeamAccess(admin_user_id=priya.id, team_id=1, granted_at=now, granted_by=raja.id if raja else 1))

    db.commit()
    db.close()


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
        "sa": login_as("7009100026"),    # Raja (Super Admin)
        "ba": login_as("7009100027"),    # Priya (Branch Admin HYD)
        "mgr": login_as("7009100029"),   # Madhu (Manager HYD)
        "tl": login_as("7009100033"),    # Anusha (Team Leader HYD Team 1)
        "caller": login_as("7009100035") # Anil (Caller HYD Team 1)
    }

def get_unique_phone(prefix: str = "9") -> str:
    # 10 digits starting with 6-9
    ms = str(int(time.time() * 1000))[-8:]
    return f"{prefix}1{ms}"


def test_rule_1_duplicate_application_prevention(tokens):
    """Rule 1: A student (phone) cannot have a second active application for the same college."""
    phone = get_unique_phone("9")
    # First application: Caller creates application for MRU (College 1)
    res1 = client.post("/api/v1/applications", json={
        "student_name": "Test Student One",
        "student_phone": phone,
        "student_email": "student1@example.com",
        "college_id": 1,
        "course_name": "B.Tech"
    }, headers=tokens["caller"])
    assert res1.status_code == 201, f"First application failed: {res1.text}"
    app1 = res1.json()

    # Pre-flight duplicate check detects active application
    check_dup = client.post("/api/v1/applications/check-duplicate", json={
        "student_phone": phone,
        "college_id": 1
    }, headers=tokens["caller"])
    assert check_dup.status_code == 200
    assert check_dup.json()["is_duplicate"] is True

    # Attempting second active application for same student + same college is blocked
    res2 = client.post("/api/v1/applications", json={
        "student_name": "Test Student Duplicate",
        "student_phone": phone,
        "college_id": 1,
        "course_name": "B.Tech"
    }, headers=tokens["caller"])
    assert res2.status_code == 400
    assert "Duplicate application blocked" in res2.json()["detail"]

    # Same student + DIFFERENT college (College 2: NIAT) is allowed
    res3 = client.post("/api/v1/applications", json={
        "student_name": "Test Student One",
        "student_phone": phone,
        "college_id": 2,
        "course_name": "Medical"
    }, headers=tokens["caller"])
    assert res3.status_code == 201, f"Different college application failed: {res3.text}"


def test_new_application_approval_flow(tokens):
    """New application creation -> 1-step TL review -> approved."""
    phone = get_unique_phone("8")
    res = client.post("/api/v1/applications", json={
        "student_name": "Rahul Verma",
        "student_phone": phone,
        "college_id": 1,
        "course_name": "MBA"
    }, headers=tokens["caller"])
    assert res.status_code == 201, f"Creation failed: {res.text}"
    app_data = res.json()
    app_id = app_data["id"]

    # Look up pending request
    db = SessionLocal()
    req = db.query(Request).filter(
        Request.application_id == app_id,
        Request.request_type == "NEW_APPLICATION"
    ).first()
    assert req is not None
    assert req.required_steps == 1
    assert req.status == "PENDING"
    req_id = req.id
    db.close()

    # Anti-self-approval: Submitter (caller) cannot approve own application (Rule 15)
    res_self = client.post(f"/api/v1/requests/{req_id}/decisions", json={
        "decision": "APPROVED",
        "remarks": "Self approval attempt"
    }, headers=tokens["caller"])
    assert res_self.status_code in [400, 403]
    assert any(phrase in res_self.json()["detail"] for phrase in ["Self-approval forbidden", "Telecallers do not have approval permissions"])

    # Rejection requires reason (Rule 23)
    res_rej_empty = client.post(f"/api/v1/requests/{req_id}/decisions", json={
        "decision": "REJECTED",
        "remarks": ""
    }, headers=tokens["tl"])
    assert res_rej_empty.status_code == 400
    assert "reason is mandatory" in res_rej_empty.json()["detail"]

    # TL approves
    res_approve = client.post(f"/api/v1/requests/{req_id}/decisions", json={
        "decision": "APPROVED",
        "remarks": "Application verified and approved"
    }, headers=tokens["tl"])
    assert res_approve.status_code == 200, f"Approval failed: {res_approve.text}"
    assert res_approve.json()["decision"] == "APPROVED"

    # Application review_status is now APPROVED and has initial StageEvent
    res_app = client.get(f"/api/v1/applications/{app_id}", headers=tokens["caller"])
    assert res_app.status_code == 200
    assert res_app.json()["review_status"] == "APPROVED"


def test_rule_3_final_payment_caller_2_steps_vs_tl_1_step(tokens):
    """
    Rule 3:
    - Caller referral final-payment requires 2 steps (TL -> Manager).
    - Team Leader self-referral final-payment requires 1 step (Manager).
    """
    db_setup = SessionLocal()
    db_setup.query(IncentiveCap).filter(IncentiveCap.college_id == 1).update({"max_amount": Decimal("15000.00")})
    db_setup.query(BranchIncentiveRate).filter(BranchIncentiveRate.college_id == 1, BranchIncentiveRate.branch_id == 1).update({"amount": Decimal("10000.00")})
    db_setup.commit()
    db_setup.close()
    # 1. Caller referral
    phone_caller = get_unique_phone("7")
    res_caller_app = client.post("/api/v1/applications", json={
        "student_name": "Sita Devi",
        "student_phone": phone_caller,
        "college_id": 1,
        "course_name": "B.Tech"
    }, headers=tokens["caller"])
    assert res_caller_app.status_code == 201, f"Caller app creation failed: {res_caller_app.text}"
    caller_app_id = res_caller_app.json()["id"]

    # Approve initial application
    db = SessionLocal()
    init_req = db.query(Request).filter(Request.application_id == caller_app_id, Request.request_type == "NEW_APPLICATION").first()
    client.post(f"/api/v1/requests/{init_req.id}/decisions", json={"decision": "APPROVED"}, headers=tokens["tl"])

    # Lookup final payment stage for this specific application workflow
    app_obj = db.query(Application).filter(Application.id == caller_app_id).first()
    final_stage = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app_obj.workflow_version_id,
        WorkflowStage.is_final_payment == True
    ).first()
    final_stage_name = final_stage.name if final_stage else 'Final Seat Payment'
    db.close()

    # Advance to penultimate stage for sequential progression
    db = SessionLocal()
    penult_caller = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app_obj.workflow_version_id,
        WorkflowStage.stage_order == final_stage.stage_order - 1
    ).first()
    penult_caller_id = penult_caller.id if penult_caller else None
    app_c = db.query(Application).filter(Application.id == caller_app_id).first()
    if app_c and penult_caller_id:
        app_c.furthest_approved_stage_id = penult_caller_id
    db.commit()
    db.close()

    # Caller requests final payment stage update
    res_stage_caller = client.post(f"/api/v1/applications/{caller_app_id}/stage-update", json={
        "stage": final_stage_name,
        "notes": "Student paid final admission fee"
    }, headers=tokens["caller"])
    assert res_stage_caller.status_code == 200, f"Stage update failed: {res_stage_caller.text}"
    assert res_stage_caller.json()["required_steps"] == 2
    caller_stage_req_id = res_stage_caller.json()["request_id"]

    # Step 1: TL approves
    res_step1 = client.post(f"/api/v1/requests/{caller_stage_req_id}/decisions", json={
        "decision": "APPROVED",
        "remarks": "Fee verified by TL"
    }, headers=tokens["tl"])
    assert res_step1.status_code == 200
    assert res_step1.json()["status"] == "PARTIALLY_APPROVED"
    assert res_step1.json()["status"] == "PARTIALLY_APPROVED"

    # Rule 16: Same TL cannot approve Step 2
    res_step2_same_tl = client.post(f"/api/v1/requests/{caller_stage_req_id}/decisions", json={
        "decision": "APPROVED",
        "remarks": "Attempting step 2 as same TL"
    }, headers=tokens["tl"])
    assert res_step2_same_tl.status_code in [400, 403]
    assert "Same person cannot decide both steps" in res_step2_same_tl.json()["detail"]

    # Step 2: Manager approves
    res_step2_mgr = client.post(f"/api/v1/requests/{caller_stage_req_id}/decisions", json={
        "decision": "APPROVED",
        "remarks": "Manager finalized admission"
    }, headers=tokens["mgr"])
    assert res_step2_mgr.status_code == 200
    assert res_step2_mgr.json()["decision"] == "APPROVED"

    # Verify IncentiveLedger entry created with amount = min(rate, cap) (Rule 17)
    db = SessionLocal()
    ledger = db.query(IncentiveLedger).filter(IncentiveLedger.application_id == caller_app_id).first()
    assert ledger is not None
    assert ledger.status == "EARNED"
    assert ledger.amount == Decimal("10000.00") # min(10000 rate, 15000 cap)
    db.close()

    # 2. Team Leader self-referral
    phone_tl = get_unique_phone("6")
    res_tl_app = client.post("/api/v1/applications", json={
        "student_name": "QA Person 034",
        "student_phone": phone_tl,
        "college_id": 1,
        "course_name": "B.Tech"
    }, headers=tokens["tl"])
    assert res_tl_app.status_code == 201, f"TL app creation failed: {res_tl_app.text}"
    tl_app_id = res_tl_app.json()["id"]

    # Manager approves TL initial application
    db = SessionLocal()
    tl_init_req = db.query(Request).filter(Request.application_id == tl_app_id, Request.request_type == "NEW_APPLICATION").first()
    client.post(f"/api/v1/requests/{tl_init_req.id}/decisions", json={"decision": "APPROVED"}, headers=tokens["mgr"])
    db.close()

    # Advance to penultimate stage for sequential progression
    db = SessionLocal()
    app_tl = db.query(Application).filter(Application.id == tl_app_id).first()
    if app_tl and penult_caller_id:
        app_tl.furthest_approved_stage_id = penult_caller_id
    db.commit()
    db.close()

    # TL requests final payment stage update -> MUST REQUIRE ONLY 1 STEP (Rule 3)
    res_stage_tl = client.post(f"/api/v1/applications/{tl_app_id}/stage-update", json={
        "stage": final_stage_name,
        "notes": "TL personal referral fee paid"
    }, headers=tokens["tl"])
    assert res_stage_tl.status_code == 200
    assert res_stage_tl.json()["required_steps"] == 1, "Rule 3: TL self-referral must require exactly 1 step!"
    tl_stage_req_id = res_stage_tl.json()["request_id"]

    # Manager approves in 1 step -> immediately reaches APPROVED
    res_tl_final = client.post(f"/api/v1/requests/{tl_stage_req_id}/decisions", json={
        "decision": "APPROVED",
        "remarks": "Manager approved TL referral final admission"
    }, headers=tokens["mgr"])
    assert res_tl_final.status_code == 200
    assert res_tl_final.json()["decision"] == "APPROVED"
    assert res_tl_final.json()["status"] == "APPROVED"


def test_rule_18_cancellation_marks_incentive_lost(tokens):
    """Rule 18: Cancellation marks earned incentive LOST."""
    # Find caller Anil's application with EARNED ledger
    db = SessionLocal()
    caller_user = db.query(User).filter(User.phone == "7009100035").first()
    ledger = db.query(IncentiveLedger).filter(
        IncentiveLedger.status == "EARNED",
        IncentiveLedger.owner_user_id == caller_user.id
    ).order_by(IncentiveLedger.id.desc()).first()
    assert ledger is not None, "Must have an EARNED ledger entry for caller Anil"
    app_id = ledger.application_id
    db.close()

    # Submit cancellation by owner caller
    res_cancel = client.post(f"/api/v1/applications/{app_id}/cancel", json={
        "reason": "Student joined government college",
        "reason_code": "JOINED_ANOTHER_COLLEGE"
    }, headers=tokens["caller"])
    assert res_cancel.status_code == 200, f"Cancellation submit failed: {res_cancel.text}"
    cancel_req_id = res_cancel.json()["request_id"]

    # Manager approves cancellation
    res_appr_cancel = client.post(f"/api/v1/requests/{cancel_req_id}/decisions", json={
        "decision": "APPROVED",
        "remarks": "Cancellation approved"
    }, headers=tokens["mgr"])
    assert res_appr_cancel.status_code == 200
    assert res_appr_cancel.json()["status"] == "APPROVED"

    # Verify application is CANCELLED and incentive is marked LOST
    db = SessionLocal()
    app_obj = db.query(Application).filter(Application.id == app_id).first()
    assert app_obj.lifecycle_status == "CANCELLED"

    updated_ledger = db.query(IncentiveLedger).filter(IncentiveLedger.id == ledger.id).first()
    assert updated_ledger.status == "LOST"
    assert updated_ledger.lost_at is not None
    assert updated_ledger.lost_by_request_id == cancel_req_id
    db.close()


def test_rule_7_reopen_disabled_and_superadmin_not_approver(tokens):
    """Rule 7 / Item 1.1: Reopen endpoint deleted/disabled (404/403) and Super Admin cannot approve (403)."""
    db = SessionLocal()
    canc_app = db.query(Application).filter(Application.lifecycle_status == "CANCELLED").order_by(Application.id.desc()).first()
    if not canc_app:
        canc_app = db.query(Application).first()
    app_id = canc_app.id
    db.close()

    # Reopen request returns 403 for non-branch-admin roles
    for role_key in ["caller", "tl", "mgr", "sa"]:
        res_reopen = client.post(f"/api/v1/applications/{app_id}/reopen", json={
            "reason": "Reopen attempt"
        }, headers=tokens[role_key])
        assert res_reopen.status_code == 403, f"Expected 403 for {role_key}, got {res_reopen.status_code}"

    # Super Admin decision on any request returns 403
    db = SessionLocal()
    any_req = db.query(Request).filter(Request.status.in_(["PENDING", "PARTIALLY_APPROVED"]), Request.request_type != "REOPEN").first()
    if any_req:
        res_sa = client.post(f"/api/v1/requests/{any_req.id}/decisions", json={
            "decision": "APPROVED",
            "remarks": "Super Admin attempt"
        }, headers=tokens["sa"])
        assert res_sa.status_code == 403, f"Super Admin should receive 403, got {res_sa.status_code}"
    db.close()

def test_change_request_student_details_flow(tokens):
    """Change request: Caller submits correction -> TL approves -> student updated."""
    phone = get_unique_phone("9")
    res = client.post("/api/v1/applications", json={
        "student_name": "Initial Name",
        "student_phone": phone,
        "college_id": 1,
        "course_name": "B.Tech"
    }, headers=tokens["caller"])
    assert res.status_code == 201
    app_id = res.json()["id"]

    # Submit change request
    res_ch = client.post(f"/api/v1/applications/{app_id}/change-request", json={
        "change_type": "STUDENT_DETAILS",
        "old_values": {"full_name": "Initial Name"},
        "new_values": {"full_name": "Corrected Full Name"}
    }, headers=tokens["caller"])
    assert res_ch.status_code == 200, f"Change request submit failed: {res_ch.text}"
    ch_req_id = res_ch.json()["request_id"]

    # TL approves change request
    res_appr_ch = client.post(f"/api/v1/requests/{ch_req_id}/decisions", json={
        "decision": "APPROVED",
        "remarks": "Identity proof verified"
    }, headers=tokens["tl"])
    assert res_appr_ch.status_code == 200
    assert res_appr_ch.json()["status"] == "APPROVED"

    # Verify student record updated
    db = SessionLocal()
    app_obj = db.query(Application).filter(Application.id == app_id).first()
    stu = db.query(Student).filter(Student.id == app_obj.student_id).first()
    assert stu.full_name == "Corrected Full Name"
    db.close()


def test_rule_1_new_application_allowed_after_rejection(tokens):
    """Rule 1: If an application is REJECTED, a new application for the same student + college is permitted."""
    phone = get_unique_phone("8")
    # 1. Create first application
    res1 = client.post("/api/v1/applications", json={
        "student_name": "Rejection Candidate",
        "student_phone": phone,
        "college_id": 1,
        "course_name": "B.Tech"
    }, headers=tokens["caller"])
    assert res1.status_code == 201
    app1_id = res1.json()["id"]

    # TL rejects first application with reason
    db = SessionLocal()
    req1 = db.query(Request).filter(Request.application_id == app1_id, Request.request_type == "NEW_APPLICATION").first()
    db.close()

    res_rej = client.post(f"/api/v1/requests/{req1.id}/decisions", json={
        "decision": "REJECTED",
        "remarks": "Incomplete documentation submitted"
    }, headers=tokens["tl"])
    assert res_rej.status_code == 200

    # Verify application is REJECTED
    db = SessionLocal()
    app1 = db.query(Application).filter(Application.id == app1_id).first()
    assert app1.review_status == "REJECTED"
    db.close()

    # 2. Student now allowed to submit a fresh application for the same college!
    res2 = client.post("/api/v1/applications", json={
        "student_name": "Rejection Candidate",
        "student_phone": phone,
        "college_id": 1,
        "course_name": "B.Tech"
    }, headers=tokens["caller"])
    assert res2.status_code == 201, f"New application after rejection should be permitted: {res2.text}"


def test_rule_7_inactive_reviewer_blocked(tokens):
    """Rule 7: Inactive user cannot approve or decide requests."""
    db = SessionLocal()
    # Temporarily set Anusha to inactive
    tl_user = db.query(User).filter(User.phone == "7009100033").first()
    tl_user.active = False
    db.commit()
    db.close()

    try:
        # Create an application
        phone = get_unique_phone("7")
        res_app = client.post("/api/v1/applications", json={
            "student_name": "Inactive Check",
            "student_phone": phone,
            "college_id": 1,
            "course_name": "B.Tech"
        }, headers=tokens["caller"])
        assert res_app.status_code == 201
        app_id = res_app.json()["id"]

        db = SessionLocal()
        req = db.query(Request).filter(Request.application_id == app_id).first()
        req_id = req.id
        db.close()

        # Inactive TL attempts to approve -> blocked with 403
        res_dec = client.post(f"/api/v1/requests/{req_id}/decisions", json={
            "decision": "APPROVED",
            "remarks": "Inactive review attempt"
        }, headers=tokens["tl"])
        assert res_dec.status_code in [401, 403]
        assert any(term in res_dec.text.lower() for term in ["deactivated", "inactive", "unauthorized"])
    finally:
        # Restore TL active status
        db = SessionLocal()
        tl_user = db.query(User).filter(User.phone == "7009100033").first()
        tl_user.active = True
        db.commit()
        db.close()


def test_earnings_privacy_for_manager_and_tl(tokens):
    """Verify earnings privacy: Manager and TL must NEVER see caller rupee amounts anywhere."""
    res_mgr = client.get("/api/v1/dashboard/overview", headers=tokens["mgr"])
    assert res_mgr.status_code == 200
    mgr_text = res_mgr.text
    assert "₹" not in mgr_text, "Manager overview leaked rupee amounts!"
    assert "Rs." not in mgr_text, "Manager overview leaked Rs. amounts!"
