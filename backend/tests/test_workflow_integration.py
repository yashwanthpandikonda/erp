import random
import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.core.database import SessionLocal, Base, engine
from backend.app.models.all_models import Application, Request, IncentiveLedger, WorkflowStage, User

client = TestClient(app)


def get_token(phone: str, password: str = "Password@2026") -> str:
    res = client.post("/api/v1/auth/login", json={"phone_or_email": phone, "password": password})
    assert res.status_code == 200, f"Login failed for phone {phone}: {res.text}"
    data = res.json()
    if data.get("requires_otp"):
        v_res = client.post("/api/v1/auth/verify-otp", json={
            "challenge_id": data["challenge_id"],
            "otp": data["dev_otp"]
        })
        assert v_res.status_code == 200, f"Verify OTP failed for {phone}: {v_res.text}"
        return v_res.cookies.get("callers_access_token") or v_res.json().get("access_token")
    return (res.cookies.get("callers_access_token") or res.json().get("access_token"))


def random_phone() -> str:
    return f"9988{random.randint(100000, 999999)}"


def set_penult_stage(app_id: int):
    db = SessionLocal()
    app_obj = db.query(Application).filter(Application.id == app_id).first()
    stages = db.query(WorkflowStage).filter(WorkflowStage.workflow_version_id == app_obj.workflow_version_id).order_by(WorkflowStage.stage_order).all()
    final_stg = next(s for s in stages if s.is_final_payment)
    penult_stg = next(s for s in stages if s.stage_order == final_stg.stage_order - 1)
    if app_obj and penult_stg:
        app_obj.furthest_approved_stage_id = penult_stg.id
    db.commit()
    db.close()

def get_workflow_stages(app_id: int):
    db = SessionLocal()
    try:
        app_obj = db.query(Application).filter(Application.id == app_id).first()
        stages = db.query(WorkflowStage).filter(WorkflowStage.workflow_version_id == app_obj.workflow_version_id).order_by(WorkflowStage.stage_order).all()
        non_final = next(s for s in stages if not s.is_final_payment and s.stage_order > 1)
        final_stg = next(s for s in stages if s.is_final_payment)
        return non_final.name, final_stg.name
    finally:
        db.close()


def test_caller_to_tl_to_manager_full_workflow():
    """
    End-to-End Workflow Test:
    1. Caller creates application (status: PENDING_REVIEW, NEW_APPLICATION request created).
    2. TL reviews and approves NEW_APPLICATION request.
    3. Caller requests STAGE_UPDATE to non-final stage.
       - TL reviews and approves -> stage updated, NO incentive recorded (Rule 2).
    4. Caller requests STAGE_UPDATE to final seat payment stage.
       - TL reviews and approves Step 1 -> PARTIALLY_APPROVED, forwarded to Manager.
       - Manager reviews and approves Step 2 -> stage updated, FINAL_ENROLLMENT incentive recorded (₹2,000).
    5. Incentive ledger recorded exactly once (Rule 2: exactly one incentive event at final payment).
    6. Verified in authorized caller summary and ledger views.
    """
    anil_token = get_token("7009100035")       # Caller (HYD NIAT Team)
    anusha_token = get_token("7009100033")     # TL (HYD NIAT Team)
    madhu_token = get_token("7009100029")      # Manager (HYD)

    anil_headers = {"Authorization": f"Bearer {anil_token}"}
    anusha_headers = {"Authorization": f"Bearer {anusha_token}"}
    madhu_headers = {"Authorization": f"Bearer {madhu_token}"}

    # Step 1: Caller Anil creates application for college 1
    unique_phone = random_phone()
    create_payload = {
        "student_name": "Suresh Pillai",
        "student_phone": unique_phone,
        "student_email": "suresh.pillai@example.com",
        "student_city": "Hyderabad",
        "college_id": 1,
        "course_name": "B.Tech Computer Science & Engineering",
        "lead_source": "INBOUND_CALL",
        "notes": "Verified high school diploma and parent consent."
    }
    app_res = client.post("/api/v1/applications", json=create_payload, headers=anil_headers)
    assert app_res.status_code == 201, app_res.text
    app_data = app_res.json()
    app_id = app_data["id"]
    assert app_data["review_status"] == "PENDING_REVIEW"

    # Step 2: TL Anusha sees pending NEW_APPLICATION request and approves it
    tl_pending = client.get("/api/v1/requests", headers=anusha_headers).json()
    new_app_req = next((r for r in tl_pending if r["application_id"] == app_id and r["submission_type"] == "NEW_APPLICATION"), None)
    assert new_app_req is not None, f"TL did not receive NEW_APPLICATION request for {app_id}"
    assert new_app_req["current_step"] == 1
    assert new_app_req["required_steps"] == 1

    dec_res = client.post(
        f"/api/v1/requests/{new_app_req['id']}/decisions",
        json={"decision": "APPROVED", "remarks": "Documents verified. Approved for outreach."},
        headers=anusha_headers,
    )
    assert dec_res.status_code == 200, dec_res.text
    assert dec_res.json()["decision"] == "APPROVED"

    # Verify application review status transitioned to APPROVED
    app_check = client.get(f"/api/v1/applications/{app_id}", headers=anil_headers).json()
    assert app_check["review_status"] == "APPROVED"

    non_final_name, final_name = get_workflow_stages(app_id)

    # Step 3: Caller Anil requests stage update to non-final stage
    stage1_res = client.post(
        f"/api/v1/applications/{app_id}/stage-update",
        json={"stage": non_final_name, "notes": "Student visited campus."},
        headers=anil_headers,
    )
    assert stage1_res.status_code == 200, stage1_res.text
    req1_id = stage1_res.json()["request_id"]

    # Step 3a: TL Anusha reviews non-final stage update (1 step)
    step1_dec = client.post(
        f"/api/v1/requests/{req1_id}/decisions",
        json={"decision": "APPROVED", "remarks": "Campus tour confirmed by admissions desk."},
        headers=anusha_headers,
    )
    assert step1_dec.status_code == 200
    assert step1_dec.json()["decision"] == "APPROVED"

    # Verify Rule 2: Non-final stage does NOT record incentive
    db = SessionLocal()
    mid_ledgers = db.query(IncentiveLedger).filter(
        IncentiveLedger.application_id == app_id
    ).all()
    assert len(mid_ledgers) == 0, "Rule 2 violated: Non-final stage must not create incentive"
    db.close()

    # Step 4: Caller Anil submits final seat-payment request
    set_penult_stage(app_id)
    seat_req_res = client.post(
        f"/api/v1/applications/{app_id}/stage-update",
        json={"stage": final_name, "notes": "Seat reservation deposit paid."},
        headers=anil_headers,
    )
    assert seat_req_res.status_code == 200
    seat_req_id = seat_req_res.json()["request_id"]

    # Step 4a: TL Anusha reviews Step 1 for seat payment -> PARTIALLY_APPROVED
    tl_seat_dec = client.post(
        f"/api/v1/requests/{seat_req_id}/decisions",
        json={"decision": "APPROVED", "remarks": "Seat payment slip verified in bank portal."},
        headers=anusha_headers,
    )
    assert tl_seat_dec.status_code == 200
    assert tl_seat_dec.json()["status"] == "PARTIALLY_APPROVED"

    # Step 4b: Manager Madhu performs final approval for seat payment -> APPROVED
    mgr_seat_dec = client.post(
        f"/api/v1/requests/{seat_req_id}/decisions",
        json={"decision": "APPROVED", "remarks": "Final admission seat allotted. Enrollment confirmed."},
        headers=madhu_headers,
    )
    assert mgr_seat_dec.status_code == 200
    assert mgr_seat_dec.json()["decision"] == "APPROVED"

    # Step 5: Verify Incentive Recording: exactly ONE row with status EARNED
    db = SessionLocal()
    app_ledgers = db.query(IncentiveLedger).filter(
        IncentiveLedger.application_id == app_id,
        IncentiveLedger.status == "EARNED"
    ).all()
    assert len(app_ledgers) == 1, f"Expected exactly 1 earned final payment entry per Rule 2, got {len(app_ledgers)}"
    expected_amount = min(app_ledgers[0].branch_rate_amount, app_ledgers[0].cap_amount)
    assert app_ledgers[0].amount == expected_amount
    assert app_ledgers[0].amount > 0
    db.close()

    # Step 6: Authorized caller incentive view
    summary_res = client.get("/api/v1/incentives/summary", headers=anil_headers)
    assert summary_res.status_code == 200
    summary_data = summary_res.json()
    assert summary_data["currently_eligible_earned"] >= float(expected_amount)
    assert summary_data["remaining_payable_amount"] >= float(expected_amount)

    ledger_res = client.get("/api/v1/incentives/ledger", headers=anil_headers)
    assert ledger_res.status_code == 200
    ledger_entries = ledger_res.json()
    app_entries = [e for e in ledger_entries if str(e["application_id"]) == str(app_id)]
    assert len(app_entries) == 1


def test_anti_self_approval_enforcement():
    """Verify reviewers cannot approve their own submissions or applications."""
    anusha_token = get_token("7009100033")  # TL Anusha
    madhu_token = get_token("7009100029")   # Manager Madhu
    anil_token = get_token("7009100035")    # Caller Anil

    anusha_headers = {"Authorization": f"Bearer {anusha_token}"}
    madhu_headers = {"Authorization": f"Bearer {madhu_token}"}
    anil_headers = {"Authorization": f"Bearer {anil_token}"}

    # 1. Caller Anil creates application
    unique_phone = random_phone()
    app_res = client.post("/api/v1/applications", json={
        "student_name": "Test Student AntiSelf",
        "student_phone": unique_phone,
        "college_id": 1,
    }, headers=anil_headers)
    assert app_res.status_code == 201
    app_id = app_res.json()["id"]

    # 2. Caller Anil tries to approve the pending request -> 403 Forbidden
    anusha_pending = client.get("/api/v1/requests", headers=anusha_headers).json()
    req = next(r for r in anusha_pending if r["application_id"] == app_id)
    anil_attempt = client.post(f"/api/v1/requests/{req['id']}/decisions", json={"decision": "APPROVED"}, headers=anil_headers)
    assert anil_attempt.status_code in [400, 403]

    # 3. TL Anusha creates a self-call referral
    tl_self_phone = random_phone()
    tl_app_res = client.post("/api/v1/applications", json={
        "student_name": "TL Self Candidate",
        "student_phone": tl_self_phone,
        "college_id": 1,
    }, headers=anusha_headers)
    assert tl_app_res.status_code == 201
    tl_app_id = tl_app_res.json()["id"]

    # Get the request for TL self-app
    tl_req = client.get("/api/v1/requests", headers=madhu_headers).json()
    target_tl_req = next((r for r in tl_req if r["application_id"] == tl_app_id), None)
    assert target_tl_req is not None

    # TL Anusha tries to approve her own submission -> 400/403
    anusha_self_dec = client.post(
        f"/api/v1/requests/{target_tl_req['id']}/decisions",
        json={"decision": "APPROVED", "remarks": "Approving my own referral"},
        headers=anusha_headers
    )
    assert anusha_self_dec.status_code in [400, 403]
    assert "Self-approval forbidden" in anusha_self_dec.text or "not authorized" in anusha_self_dec.text.lower()


def test_duplicate_application_prevention_workflow():
    """Verify duplicate application prevention blocks second creation for same student phone and college."""
    anil_token = get_token("7009100035")
    headers = {"Authorization": f"Bearer {anil_token}"}
    dup_phone = random_phone()

    # First creation succeeds
    res1 = client.post("/api/v1/applications", json={
        "student_name": "Duplicate Check Student",
        "student_phone": dup_phone,
        "college_id": 1,
    }, headers=headers)
    assert res1.status_code == 201

    # Pre-flight check detects duplicate
    dup_check = client.post("/api/v1/applications/check-duplicate", json={
        "student_phone": dup_phone,
        "college_id": 1,
    }, headers=headers).json()
    assert dup_check["is_duplicate"] is True

    # Second creation blocked
    res2 = client.post("/api/v1/applications", json={
        "student_name": "Duplicate Check Student",
        "student_phone": dup_phone,
        "college_id": 1,
    }, headers=headers)
    assert res2.status_code == 400
    assert "Duplicate application blocked" in res2.text


def test_branch_and_team_isolation_enforcement():
    """Verify cross-branch and wrong-team approvals are rejected."""
    anil_token = get_token("7009100035")       # Caller (HYD NIAT Team)
    anusha_token = get_token("7009100033")     # TL (HYD NIAT Team)
    shiva_token = get_token("7009100036")      # TL (HYD Team 2)
    madan_token = get_token("7009100064")      # Branch Admin (BZA Branch)

    anil_headers = {"Authorization": f"Bearer {anil_token}"}
    anusha_headers = {"Authorization": f"Bearer {anusha_token}"}
    shiva_headers = {"Authorization": f"Bearer {shiva_token}"}
    madan_headers = {"Authorization": f"Bearer {madan_token}"}

    # 1. Caller Anil creates application
    unique_phone = random_phone()
    app_res = client.post("/api/v1/applications", json={
        "student_name": "Branch Isolation Student",
        "student_phone": unique_phone,
        "college_id": 1,
    }, headers=anil_headers)
    assert app_res.status_code == 201
    app_id = app_res.json()["id"]

    # Request ID
    anusha_pending = client.get("/api/v1/requests", headers=anusha_headers).json()
    req_item = next(r for r in anusha_pending if r["application_id"] == app_id)

    # 2. Wrong-team TL Shiva tries to approve application -> 403
    shiva_attempt = client.post(
        f"/api/v1/requests/{req_item['id']}/decisions",
        json={"decision": "APPROVED", "remarks": "Unauthorized cross-team review"},
        headers=shiva_headers
    )
    assert shiva_attempt.status_code == 403

    # 3. Cross-branch Branch Admin Madan (BZA Branch) tries to approve HYD application -> 403
    madan_attempt = client.post(
        f"/api/v1/requests/{req_item['id']}/decisions",
        json={"decision": "APPROVED", "remarks": "Unauthorized cross-branch review"},
        headers=madan_headers
    )
    assert madan_attempt.status_code == 403

    # 4. Step hierarchy violation: TL Anusha attempts to perform Step 2 approval on 2-step request
    # First, Anusha legitimately approves Step 1 of a final payment request
    client.post(f"/api/v1/requests/{req_item['id']}/decisions", json={"decision": "APPROVED"}, headers=anusha_headers)

    _, final_name = get_workflow_stages(app_id)
    set_penult_stage(app_id)
    stage_res = client.post(
        f"/api/v1/applications/{app_id}/stage-update",
        json={"stage": final_name, "notes": "Seat fee"},
        headers=anil_headers,
    )
    assert stage_res.status_code == 200
    stage_req_id = stage_res.json()["request_id"]
    client.post(f"/api/v1/requests/{stage_req_id}/decisions", json={"decision": "APPROVED"}, headers=anusha_headers)

    # At this point, stage_req_id is at Step 2 requiring MANAGER approval.
    # If TL Anusha attempts to approve Step 2 -> 403
    tl_step2_attempt = client.post(
        f"/api/v1/requests/{stage_req_id}/decisions",
        json={"decision": "APPROVED", "remarks": "TL trying to do manager job"},
        headers=anusha_headers
    )
    assert tl_step2_attempt.status_code in [400, 403]


def test_incentive_role_scoping_and_immutable_history():
    """Verify incentive view scoping and immutable history upon cancellation."""
    anil_token = get_token("7009100035")       # Caller Anil (HYD)
    sneha_token = get_token("7009100037")      # Caller Sneha (HYD)
    anusha_token = get_token("7009100033")     # TL Anusha (HYD)
    madhu_token = get_token("7009100029")      # Manager Madhu (HYD)

    anil_headers = {"Authorization": f"Bearer {anil_token}"}
    sneha_headers = {"Authorization": f"Bearer {sneha_token}"}
    anusha_headers = {"Authorization": f"Bearer {anusha_token}"}
    madhu_headers = {"Authorization": f"Bearer {madhu_token}"}

    # 1. Caller Sneha tries to inspect Anil's summary -> 403 Forbidden
    peer_attempt = client.get("/api/v1/incentives/summary?user_id=5", headers=sneha_headers)
    assert peer_attempt.status_code == 403

    # 2. Peer caller tries to view Anil's ledger -> 403 Forbidden
    peer_ledger = client.get("/api/v1/incentives/ledger?user_id=5", headers=sneha_headers)
    assert peer_ledger.status_code == 403

    # 3. Direct API requests cannot bypass personal ownership: TL Anusha passing Anil's user_id -> 403 Forbidden
    tl_peer_view = client.get("/api/v1/incentives/summary?user_id=5", headers=anusha_headers)
    assert tl_peer_view.status_code == 403

    # 3b. TL Anusha's personal summary returns only her own personal figures
    tl_own_view = client.get("/api/v1/incentives/summary", headers=anusha_headers)
    assert tl_own_view.status_code == 200

    # 4. Immutable history: Test cancellation mutates EARNED entries to LOST without deleting
    # Create an application and move through to final payment
    unique_phone = random_phone()
    c_app_res = client.post("/api/v1/applications", json={
        "student_name": "Cancellation Candidate",
        "student_phone": unique_phone,
        "college_id": 1,
    }, headers=anil_headers)
    assert c_app_res.status_code == 201
    c_app_id = c_app_res.json()["id"]

    # TL approves initial request
    c_req_0 = next(r for r in client.get("/api/v1/requests", headers=anusha_headers).json() if r["application_id"] == c_app_id)
    client.post(f"/api/v1/requests/{c_req_0['id']}/decisions", json={"decision": "APPROVED"}, headers=anusha_headers)

    _, final_name = get_workflow_stages(c_app_id)
    set_penult_stage(c_app_id)
    c_stage_res = client.post(
        f"/api/v1/applications/{c_app_id}/stage-update",
        json={"stage": final_name, "notes": "Final fee"},
        headers=anil_headers,
    )
    assert c_stage_res.status_code == 200
    c_req_1 = c_stage_res.json()["request_id"]
    client.post(f"/api/v1/requests/{c_req_1}/decisions", json={"decision": "APPROVED"}, headers=anusha_headers)
    client.post(f"/api/v1/requests/{c_req_1}/decisions", json={"decision": "APPROVED"}, headers=madhu_headers)

    # Verify ledger was created with EARNED
    db = SessionLocal()
    c_ledger = db.query(IncentiveLedger).filter(
        IncentiveLedger.application_id == c_app_id,
        IncentiveLedger.status == "EARNED"
    ).first()
    assert c_ledger is not None
    c_ledger_id = c_ledger.id
    db.close()

    # Now submit cancellation request
    cancel_res = client.post(
        f"/api/v1/applications/{c_app_id}/cancel",
        json={"reason": "Student joined local government college instead."},
        headers=anil_headers
    )
    assert cancel_res.status_code == 200
    cancel_req_id = cancel_res.json()["request_id"]

    # TL approves cancellation (1 step for cancellation per approval routing 2.3)
    tl_cancel_dec = client.post(
        f"/api/v1/requests/{cancel_req_id}/decisions",
        json={"decision": "APPROVED", "remarks": "TL verified cancellation reason"},
        headers=anusha_headers
    )
    assert tl_cancel_dec.status_code == 200
    assert tl_cancel_dec.json()["decision"] == "APPROVED"

    # Check database: c_ledger_id must still exist, with status LOST (Rule 29: immutable ledger)
    db = SessionLocal()
    ledger_entry = db.query(IncentiveLedger).filter(IncentiveLedger.id == c_ledger_id).first()
    assert ledger_entry is not None, "Ledger row was deleted! Ledger must be immutable."
    assert ledger_entry.status == "LOST"
    assert ledger_entry.lost_by_request_id == cancel_req_id
    assert ledger_entry.lost_at is not None
    db.close()
