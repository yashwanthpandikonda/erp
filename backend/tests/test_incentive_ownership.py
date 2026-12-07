import pytest
import time
from decimal import Decimal
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.core.database import SessionLocal
from backend.app.seed.seed_data import LOCAL_DEV_PASSWORD
from backend.app.models.all_models import (
    Application, BranchIncentiveRate, IncentiveLedger, User, Request, WorkflowStage
)

client = TestClient(app)
def advance_to_penult(app_id: int):
    db = SessionLocal()
    app_obj = db.query(Application).filter(Application.id == app_id).first()
    stages = db.query(WorkflowStage).filter(WorkflowStage.workflow_version_id == app_obj.workflow_version_id).order_by(WorkflowStage.stage_order).all()
    fin_stg = next(s for s in stages if s.is_final_payment)
    penult_stg = next(s for s in stages if s.stage_order == fin_stg.stage_order - 1)
    if app_obj and penult_stg:
        app_obj.furthest_approved_stage_id = penult_stg.id
    db.commit()
    db.close()


def get_token(phone: str) -> str:
    res = client.post("/api/v1/auth/login", json={"phone_or_email": phone, "password": LOCAL_DEV_PASSWORD})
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

def get_unique_phone(prefix: str = "9") -> str:
    ms = str(int(time.time() * 1000))[-8:]
    return f"{prefix}9{ms}"


def test_tl_does_not_see_callers_incentives():
    """
    Rule 10 & Privacy:
    - Caller creates and qualifies an application.
    - Milestone is approved.
    - Caller gets incentive in personal summary.
    - Team Leader does NOT see caller's incentive in their personal incentive summary.
    """
    anil_token = get_token("7009100035")    # Caller (HYD NIAT Admissions Team)
    anusha_token = get_token("7009100033")  # TL (HYD NIAT Admissions Team)
    madhu_token = get_token("7009100029")   # Manager (HYD)

    anil_headers = {"Authorization": f"Bearer {anil_token}"}
    anusha_headers = {"Authorization": f"Bearer {anusha_token}"}
    madhu_headers = {"Authorization": f"Bearer {madhu_token}"}

    # 1. Capture initial incentive totals
    initial_anil_inc = client.get("/api/v1/incentives/summary", headers=anil_headers).json()["currently_eligible_earned"]
    initial_anusha_inc = client.get("/api/v1/incentives/summary", headers=anusha_headers).json()["currently_eligible_earned"]

    # 2. Caller Anil creates a new application for College 1
    stu_phone = get_unique_phone("9")
    create_res = client.post("/api/v1/applications", json={
        "student_name": "Qualifying Student Geetha",
        "student_phone": stu_phone,
        "college_id": 1,
        "course_name": "B.Tech CSE"
    }, headers=anil_headers)
    assert create_res.status_code == 201
    app_id = create_res.json()["id"]

    # 3. TL approves initial application
    db = SessionLocal()
    init_req = db.query(Request).filter(Request.application_id == app_id, Request.request_type == "NEW_APPLICATION").first()
    client.post(f"/api/v1/requests/{init_req.id}/decisions", json={"decision": "APPROVED", "remarks": "Approved"}, headers=anusha_headers)

    # 4. Caller requests final payment stage update
    app_obj = db.query(Application).filter(Application.id == app_id).first()
    final_stage = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app_obj.workflow_version_id,
        WorkflowStage.is_final_payment == True
    ).first()
    db.close()

    advance_to_penult(app_id)
    res_stage = client.post(f"/api/v1/applications/{app_id}/stage-update", json={
        "stage": final_stage.name,
        "notes": "Student paid fee"
    }, headers=anil_headers)
    assert res_stage.status_code == 200
    req_id = res_stage.json()["request_id"]

    # Step 1: TL approves
    client.post(f"/api/v1/requests/{req_id}/decisions", json={"decision": "APPROVED", "remarks": "Step 1 OK"}, headers=anusha_headers)
    # Step 2: Manager approves
    client.post(f"/api/v1/requests/{req_id}/decisions", json={"decision": "APPROVED", "remarks": "Step 2 OK"}, headers=madhu_headers)

    # 5. Check Caller Anil's incentive increased
    after_anil_inc = client.get("/api/v1/incentives/summary", headers=anil_headers).json()["currently_eligible_earned"]
    assert after_anil_inc > initial_anil_inc

    # 6. Check Team Leader Anusha's personal incentive DID NOT increase
    after_anusha_inc = client.get("/api/v1/incentives/summary", headers=anusha_headers).json()["currently_eligible_earned"]
    assert after_anusha_inc == initial_anusha_inc


def test_tl_own_qualifying_application_counts_correctly():
    """Verify TL self-referral awards incentive to the TL personally."""
    anusha_token = get_token("7009100033")
    madhu_token = get_token("7009100029")
    anusha_headers = {"Authorization": f"Bearer {anusha_token}"}
    madhu_headers = {"Authorization": f"Bearer {madhu_token}"}

    initial_anusha_inc = client.get("/api/v1/incentives/summary", headers=anusha_headers).json()["currently_eligible_earned"]

    # TL creates own application
    stu_phone = get_unique_phone("8")
    create_res = client.post("/api/v1/applications", json={
        "student_name": "TL Own Student",
        "student_phone": stu_phone,
        "college_id": 1,
        "course_name": "B.Tech"
    }, headers=anusha_headers)
    assert create_res.status_code == 201
    app_id = create_res.json()["id"]

    # Manager approves initial
    db = SessionLocal()
    init_req = db.query(Request).filter(Request.application_id == app_id, Request.request_type == "NEW_APPLICATION").first()
    client.post(f"/api/v1/requests/{init_req.id}/decisions", json={"decision": "APPROVED"}, headers=madhu_headers)

    app_obj = db.query(Application).filter(Application.id == app_id).first()
    final_stage = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app_obj.workflow_version_id,
        WorkflowStage.is_final_payment == True
    ).first()
    db.close()

    # TL requests final payment (1 step)
    advance_to_penult(app_id)
    res_stage = client.post(f"/api/v1/applications/{app_id}/stage-update", json={
        "stage": final_stage.name,
        "notes": "Fee paid"
    }, headers=anusha_headers)
    assert res_stage.status_code == 200
    req_id = res_stage.json()["request_id"]

    # Manager approves in 1 step
    client.post(f"/api/v1/requests/{req_id}/decisions", json={"decision": "APPROVED"}, headers=madhu_headers)

    # TL incentive increased
    after_anusha_inc = client.get("/api/v1/incentives/summary", headers=anusha_headers).json()["currently_eligible_earned"]
    assert after_anusha_inc > initial_anusha_inc


def test_direct_api_requests_cannot_bypass_personal_ownership_filter():
    """Verify Caller or TL cannot supply another user_id in /incentives endpoints."""
    anil_token = get_token("7009100035")
    headers = {"Authorization": f"Bearer {anil_token}"}

    # Querying another user's summary returns 403
    res_summary = client.get("/api/v1/incentives/summary?user_id=1", headers=headers)
    assert res_summary.status_code == 403

    # Querying another user's ledger returns 403
    res_ledger = client.get("/api/v1/incentives/ledger?user_id=1", headers=headers)
    assert res_ledger.status_code == 403

    # Querying another user's breakdown returns 403
    res_breakdown = client.get("/api/v1/incentives/breakdown?user_id=1", headers=headers)
    assert res_breakdown.status_code == 403


def test_branch_admin_and_super_admin_visibility_preserved():
    """Verify Branch Admin and Super Admin can view authorized summaries."""
    sa_token = get_token("7009100026")
    ba_token = get_token("7009100027")

    db = SessionLocal()
    caller = db.query(User).filter(User.phone == "7009100035").first()
    caller_id = caller.id
    db.close()

    sa_res = client.get(f"/api/v1/incentives/summary?user_id={caller_id}", headers={"Authorization": f"Bearer {sa_token}"})
    assert sa_res.status_code == 200

    ba_res = client.get(f"/api/v1/incentives/summary?user_id={caller_id}", headers={"Authorization": f"Bearer {ba_token}"})
    assert ba_res.status_code == 200
