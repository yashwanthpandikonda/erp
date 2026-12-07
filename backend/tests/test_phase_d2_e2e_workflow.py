import time
import pytest
from decimal import Decimal
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.models.all_models import (
    Application, Request, RequestDecision, StageEvent, IncentiveLedger,
    BranchIncentiveRate, IncentiveCap, User, Student, StudentMatchReview,
    College, WorkflowVersion, WorkflowStage
)

def login_user(phone: str, password: str = "Password@2026") -> TestClient:
    """Helper to authenticate and return a client session with httpOnly cookie."""
    c = TestClient(app)
    res = c.post("/api/v1/auth/login", json={"phone_or_email": phone, "password": password})
    assert res.status_code == 200, f"Login failed for {phone}: {res.text}"
    data = res.json()
    if data.get("requires_otp"):
        otp = data.get("dev_otp")
        v_res = c.post("/api/v1/auth/verify-otp", json={
            "challenge_id": data["challenge_id"],
            "otp": otp
        })
        assert v_res.status_code == 200, f"Verify OTP failed for {phone}: {v_res.text}"
    return c


# =========================================================================
# 1. FULL E2E (Final Payment, Routing, Rates vs Caps, Earnings Visibility)
# =========================================================================
def test_1_full_e2e_final_payment_routing_and_earnings_visibility(db_session):
    """
    Item 1:
    - Caller adds application -> TL approves -> stage updates -> final payment request
    - TL approves step 1 -> Manager approves step 2 -> incentive EARNED
      with amount = LEAST(BA rate, Raja max), owner = caller.
    - Visibility check:
      - caller sees the amount
      - authorized Branch Admin and Super Admin see it
      - TL and Manager get counts only (no amount in any response)
    - Also run the same with BA acting at step 1 (BA step 1, Manager step 2)
    - Prove the same person cannot do both steps (BA step 1 -> BA step 2 rejected)
    """
    # Use College 2 where BA rate = 8000 and Raja max = 10000, so LEAST is 8000
    col2 = db_session.query(College).filter(College.id == 2).first()
    assert col2 is not None

    anil = db_session.query(User).filter(User.phone == "7009100035").first()
    assert anil is not None

    caller_client = login_user("7009100035")  # Anil (Caller, Hyd Branch 1)
    caller_csrf = caller_client.cookies.get("callers_csrf_token")
    tl_client = login_user("7009100033")      # Anusha (TL, Team 1)
    tl_csrf = tl_client.cookies.get("callers_csrf_token")
    mgr_client = login_user("7009100029")     # Madhu (Manager, Team 1)
    mgr_csrf = mgr_client.cookies.get("callers_csrf_token")
    ba_client = login_user("7009100027")      # Priya (Branch Admin, Hyd Branch 1)
    ba_csrf = ba_client.cookies.get("callers_csrf_token")
    sa_client = login_user("7009100026")      # Raja (Super Admin)
    sa_csrf = sa_client.cookies.get("callers_csrf_token")

    # Flow A: TL approves Step 1, Manager approves Step 2
    phone_a = f"988{int(time.time() * 1000) % 10000000:07d}"
    create_res_a = caller_client.post(
        "/api/v1/applications",
        json={
            "student_name": "Full E2E Student A",
            "student_phone": phone_a,
            "student_email": f"stu_{phone_a}@example.com",
            "college_id": "2",
            "course_name": "B.Tech CSE",
            "lead_source": "INBOUND_CALL",
            "notes": "E2E final payment flow A"
        },
        headers={"X-CSRF-Token": caller_csrf}
    )
    assert create_res_a.status_code in (200, 201)
    app_a = create_res_a.json()
    app_a_id = app_a["id"]

    # TL approves new application (1 step)
    init_req_a = db_session.query(Request).filter(
        Request.application_id == app_a_id,
        Request.request_type == "NEW_APPLICATION"
    ).first()
    assert init_req_a is not None
    dec_a = tl_client.post(
        f"/api/v1/requests/{init_req_a.id}/decisions",
        json={"decision": "APPROVE", "notes": "Approved by TL"},
        headers={"X-CSRF-Token": tl_csrf}
    )
    assert dec_a.status_code == 200

    # Advance application to penultimate stage so final payment request is sequential
    db_session.expire_all()
    app_obj_a = db_session.query(Application).filter(Application.id == app_a_id).first()
    wf_stages = db_session.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app_obj_a.workflow_version_id
    ).order_by(WorkflowStage.stage_order.asc()).all()

    fin_stage = [s for s in wf_stages if s.is_final_payment][0]
    penult_stage = [s for s in wf_stages if s.stage_order == fin_stage.stage_order - 1][0]
    app_obj_a.furthest_approved_stage_id = penult_stage.id
    db_session.commit()

    # Caller submits final payment stage update (2 steps required: TL -> Manager)
    fin_req_res = caller_client.post(
        f"/api/v1/applications/{app_a_id}/stage-update",
        json={"stage_id": str(fin_stage.id), "stage": fin_stage.name, "notes": "Final fee cleared"},
        headers={"X-CSRF-Token": caller_csrf}
    )
    assert fin_req_res.status_code == 200
    fin_req_id = fin_req_res.json()["request_id"]
    assert fin_req_res.json()["required_steps"] == 2

    # Step 1: TL approves
    st1_res = tl_client.post(
        f"/api/v1/requests/{fin_req_id}/decisions",
        json={"decision": "APPROVE", "notes": "TL verified seat payment receipt"},
        headers={"X-CSRF-Token": tl_csrf}
    )
    assert st1_res.status_code == 200
    assert st1_res.json()["status"] == "PARTIALLY_APPROVED"

    # Step 2: Manager approves
    st2_res = mgr_client.post(
        f"/api/v1/requests/{fin_req_id}/decisions",
        json={"decision": "APPROVE", "notes": "Manager final enrollment authorization"},
        headers={"X-CSRF-Token": mgr_csrf}
    )
    assert st2_res.status_code == 200

    # Verify IncentiveLedger row created: EARNED with amount = LEAST(BA rate, Raja max), owner = caller
    db_session.expire_all()
    ledger_a = db_session.query(IncentiveLedger).filter(
        IncentiveLedger.application_id == app_a_id,
        IncentiveLedger.status == "EARNED"
    ).first()
    assert ledger_a is not None
    assert ledger_a.owner_user_id == anil.id  # Anil (Caller)
    # College 2: BA rate = 8000.00, Cap = 10000.00 -> LEAST is 8000.00
    assert Decimal(str(ledger_a.amount)) == Decimal("8000.00")
    assert Decimal(str(ledger_a.branch_rate_amount)) == Decimal("8000.00")
    assert Decimal(str(ledger_a.cap_amount)) == Decimal("10000.00")

    # Visibility Checks:
    # (a) Caller sees the amount
    caller_sum = caller_client.get("/api/v1/incentives/summary").json()
    assert caller_sum["currently_eligible_earned"] >= 8000.0

    # (b) Authorized Branch Admin Priya sees caller's amount
    ba_sum = ba_client.get(f"/api/v1/incentives/summary?user_id={anil.id}").json()
    assert ba_sum["currently_eligible_earned"] >= 8000.0

    # (c) Super Admin Raja sees caller's amount
    sa_sum = sa_client.get(f"/api/v1/incentives/summary?user_id={anil.id}").json()
    assert sa_sum["currently_eligible_earned"] >= 8000.0

    # (d) TL Anusha and Manager Madhu get 403 on caller incentive summary (privacy enforcement)
    tl_probe = tl_client.get(f"/api/v1/incentives/summary?user_id={anil.id}")
    assert tl_probe.status_code == 403

    mgr_probe = mgr_client.get(f"/api/v1/incentives/summary?user_id={anil.id}")
    assert mgr_probe.status_code == 403

    # (e) TL and Manager home dashboards contain counts only (no financial amounts)
    tl_dash = tl_client.get("/api/v1/dashboard/overview").json()
    # No incentives_earned card on TL dashboard
    tl_card_ids = [c["id"] for c in tl_dash["cards"]]
    assert "incentives_earned" not in tl_card_ids
    # Table rows have earned=None / incentives_earned=None
    for r in tl_dash["main_table"]["rows"]:
        assert r.get("incentives_earned") is None

    mgr_dash = mgr_client.get("/api/v1/dashboard/overview").json()
    mgr_card_ids = [c["id"] for c in mgr_dash["cards"]]
    assert "incentives_earned" not in mgr_card_ids
    for r in mgr_dash["main_table"]["rows"]:
        assert r.get("incentives_earned") is None

    # Flow B: Authorized BA acts at Step 1, Manager approves Step 2
    phone_b = f"987{int(time.time() * 1000) % 10000000:07d}"
    create_res_b = caller_client.post(
        "/api/v1/applications",
        json={
            "student_name": "Full E2E Student B",
            "student_phone": phone_b,
            "student_email": f"stu_{phone_b}@example.com",
            "college_id": "2",
            "course_name": "B.Tech CSE",
            "lead_source": "INBOUND_CALL",
            "notes": "E2E final payment flow B"
        },
        headers={"X-CSRF-Token": caller_csrf}
    )
    assert create_res_b.status_code in (200, 201)
    app_b_id = create_res_b.json()["id"]

    # TL approves new application
    init_req_b = db_session.query(Request).filter(
        Request.application_id == app_b_id,
        Request.request_type == "NEW_APPLICATION"
    ).first()
    tl_client.post(f"/api/v1/requests/{init_req_b.id}/decisions", json={"decision": "APPROVE"}, headers={"X-CSRF-Token": tl_csrf})

    # Advance to penultimate stage
    db_session.expire_all()
    app_obj_b = db_session.query(Application).filter(Application.id == app_b_id).first()
    app_obj_b.furthest_approved_stage_id = penult_stage.id
    db_session.commit()

    # Caller submits final payment stage update
    fin_req_b = caller_client.post(
        f"/api/v1/applications/{app_b_id}/stage-update",
        json={"stage_id": str(fin_stage.id), "stage": fin_stage.name, "notes": "Final fee cleared"},
        headers={"X-CSRF-Token": caller_csrf}
    ).json()["request_id"]

    # BA acts at Step 1 -> OK!
    ba_st1_res = ba_client.post(
        f"/api/v1/requests/{fin_req_b}/decisions",
        json={"decision": "APPROVE", "notes": "BA approved step 1"},
        headers={"X-CSRF-Token": ba_csrf}
    )
    assert ba_st1_res.status_code == 200
    assert ba_st1_res.json()["status"] == "PARTIALLY_APPROVED"

    # Step 2: Same BA attempts to approve Step 2 -> Proved Rejected (same person cannot do both steps)
    ba_st2_same = ba_client.post(
        f"/api/v1/requests/{fin_req_b}/decisions",
        json={"decision": "APPROVE", "notes": "BA attempting step 2"},
        headers={"X-CSRF-Token": ba_csrf}
    )
    assert ba_st2_same.status_code == 400
    assert "Same person cannot decide both steps" in ba_st2_same.json()["detail"]

    # Step 2: Manager approves Step 2 -> OK!
    mgr_st2_res = mgr_client.post(
        f"/api/v1/requests/{fin_req_b}/decisions",
        json={"decision": "APPROVE", "notes": "Manager approved step 2"},
        headers={"X-CSRF-Token": mgr_csrf}
    )
    assert mgr_st2_res.status_code == 200

    db_session.expire_all()
    ledger_b = db_session.query(IncentiveLedger).filter(
        IncentiveLedger.application_id == app_b_id,
        IncentiveLedger.status == "EARNED"
    ).first()
    assert ledger_b is not None
    assert ledger_b.owner_user_id == anil.id
    assert Decimal(str(ledger_b.amount)) == Decimal("8000.00")


# =========================================================================
# 2. LIFECYCLE REQUESTS (Rule 1 & Rule 8)
# =========================================================================
def test_2_lifecycle_requests_pending_never_changes_status(db_session):
    """
    Item 2:
    - On Hold, Not Interested, Joined Another College as requests from application detail
    - 1 approval by TL or Manager
    - Pending never changes status (Rule 8)
    """
    caller_client = login_user("7009100035")  # Anil
    caller_csrf = caller_client.cookies.get("callers_csrf_token")
    tl_client = login_user("7009100033")      # Anusha
    tl_csrf = tl_client.cookies.get("callers_csrf_token")

    phone = f"977{int(time.time() * 1000) % 10000000:07d}"
    create_res = caller_client.post(
        "/api/v1/applications",
        json={
            "student_name": "Lifecycle Test Student",
            "student_phone": phone,
            "student_email": f"stu_{phone}@example.com",
            "college_id": "1",
            "course_name": "B.Tech CSE",
            "lead_source": "INBOUND_CALL",
            "notes": "Testing lifecycle request flow"
        },
        headers={"X-CSRF-Token": caller_csrf}
    )
    assert create_res.status_code in (200, 201)
    app_id = create_res.json()["id"]

    # TL approves initial application -> ACTIVE
    init_req = db_session.query(Request).filter(
        Request.application_id == app_id,
        Request.request_type == "NEW_APPLICATION"
    ).first()
    tl_client.post(f"/api/v1/requests/{init_req.id}/decisions", json={"decision": "APPROVE"}, headers={"X-CSRF-Token": tl_csrf})

    db_session.expire_all()
    app_obj = db_session.query(Application).filter(Application.id == app_id).first()
    assert app_obj.lifecycle_status == "ACTIVE"

    # Step A: Request ON_HOLD
    hold_req_res = caller_client.post(
        f"/api/v1/applications/{app_id}/lifecycle-request",
        json={
            "requested_status": "ON_HOLD",
            "reason": "Student requested 2 weeks pause due to exams"
        },
        headers={"X-CSRF-Token": caller_csrf}
    )
    assert hold_req_res.status_code == 200
    hold_data = hold_req_res.json()
    hold_req_id = hold_data["request_id"]

    # Rule 8 Verification: While request is PENDING, application status MUST remain ACTIVE!
    db_session.expire_all()
    app_obj = db_session.query(Application).filter(Application.id == app_id).first()
    assert app_obj.lifecycle_status == "ACTIVE", "Rule 8 violated: pending request altered official status"

    # TL approves ON_HOLD request (1 step)
    dec_hold = tl_client.post(
        f"/api/v1/requests/{hold_req_id}/decisions",
        json={"decision": "APPROVE", "notes": "Approved 2 weeks hold"},
        headers={"X-CSRF-Token": tl_csrf}
    )
    assert dec_hold.status_code == 200

    # Official status now transitions to ON_HOLD
    db_session.expire_all()
    app_obj = db_session.query(Application).filter(Application.id == app_id).first()
    assert app_obj.lifecycle_status == "ON_HOLD"

    # Step B: Request NOT_INTERESTED
    ni_req_res = caller_client.post(
        f"/api/v1/applications/{app_id}/lifecycle-request",
        json={
            "requested_status": "NOT_INTERESTED",
            "reason": "Parent informed student has opted for overseas study"
        },
        headers={"X-CSRF-Token": caller_csrf}
    )
    assert ni_req_res.status_code == 200
    ni_req_id = ni_req_res.json()["request_id"]

    # Rule 8: Status remains ON_HOLD while pending
    db_session.expire_all()
    app_obj = db_session.query(Application).filter(Application.id == app_id).first()
    assert app_obj.lifecycle_status == "ON_HOLD"

    # Manager approves NOT_INTERESTED request (1 step)
    mgr_client = login_user("7009100029")
    mgr_csrf = mgr_client.cookies.get("callers_csrf_token")
    dec_ni = mgr_client.post(
        f"/api/v1/requests/{ni_req_id}/decisions",
        json={"decision": "APPROVE", "notes": "Manager confirmed not interested"},
        headers={"X-CSRF-Token": mgr_csrf}
    )
    assert dec_ni.status_code == 200

    db_session.expire_all()
    app_obj = db_session.query(Application).filter(Application.id == app_id).first()
    assert app_obj.lifecycle_status == "NOT_INTERESTED"


# =========================================================================
# 3. DUPLICATES (Rule 11 & Rule 10)
# =========================================================================
def test_3_duplicates_same_phone_differing_name_flagged_never_merged(db_session):
    """
    Item 3:
    - Same phone + different name = allowed but flagged 'Possible duplicate' for review; never merged (Rule 11).
    - Same student + same college active = blocked (Rule 10).
    """
    caller_client = login_user("7009100035")  # Anil
    caller_csrf = caller_client.cookies.get("callers_csrf_token")

    shared_phone = f"966{int(time.time() * 1000) % 10000000:07d}"

    # Student 1: John Doe
    res1 = caller_client.post(
        "/api/v1/applications",
        json={
            "student_name": "John Doe",
            "student_phone": shared_phone,
            "student_email": "john.doe@example.com",
            "college_id": "1",
            "course_name": "B.Tech CSE",
            "lead_source": "INBOUND_CALL",
            "notes": "First student on shared phone"
        },
        headers={"X-CSRF-Token": caller_csrf}
    )
    assert res1.status_code in (200, 201)
    app1_id = res1.json()["id"]

    # Rule 10 Check: Same student + same college active = BLOCKED
    dup_blocked = caller_client.post(
        "/api/v1/applications",
        json={
            "student_name": "John Doe",
            "student_phone": shared_phone,
            "college_id": "1",
            "course_name": "B.Tech CSE",
            "lead_source": "INBOUND_CALL",
            "notes": "Duplicate active student + college"
        },
        headers={"X-CSRF-Token": caller_csrf}
    )
    assert dup_blocked.status_code == 400
    assert "Duplicate application blocked" in dup_blocked.json()["detail"]

    # Rule 11 Check: Same phone + DIFFERENT NAME (e.g. sibling Jane Doe) for DIFFERENT college (College 2)
    # Allowed, creates separate Student row (never merged), flagged for review
    res2 = caller_client.post(
        "/api/v1/applications",
        json={
            "student_name": "Jane Doe",
            "student_phone": shared_phone,
            "student_email": "jane.doe@example.com",
            "college_id": "2",
            "course_name": "B.Tech ECE",
            "lead_source": "INBOUND_CALL",
            "notes": "Sibling using family shared phone"
        },
        headers={"X-CSRF-Token": caller_csrf}
    )
    assert res2.status_code in (200, 201)
    app2_id = res2.json()["id"]

    db_session.expire_all()
    app1_obj = db_session.query(Application).filter(Application.id == app1_id).first()
    app2_obj = db_session.query(Application).filter(Application.id == app2_id).first()

    # Rule 11 Verification: Two separate student records exist (NEVER auto-merged!)
    assert app1_obj.student_id != app2_obj.student_id
    s1 = db_session.query(Student).filter(Student.id == app1_obj.student_id).first()
    s2 = db_session.query(Student).filter(Student.id == app2_obj.student_id).first()
    assert s1.full_name == "John Doe"
    assert s2.full_name == "Jane Doe"
    assert s1.phone == shared_phone and s2.phone == shared_phone

    # Verify StudentMatchReview created with OPEN status
    smr = db_session.query(StudentMatchReview).filter(
        StudentMatchReview.student_id == min(s1.id, s2.id),
        StudentMatchReview.matched_student_id == max(s1.id, s2.id)
    ).first()
    assert smr is not None
    assert smr.status == "OPEN"
    assert smr.match_reason == "PHONE_MATCH_NAME_MISMATCH"

    # Verify GET /api/v1/applications/{id} flags possible_duplicate = True
    app2_detail = caller_client.get(f"/api/v1/applications/{app2_id}").json()
    assert app2_detail["possible_duplicate"] is True
    assert app2_detail["duplicate_flag_reason"] == "PHONE_MATCH_NAME_MISMATCH"
