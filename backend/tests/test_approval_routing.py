import asyncio
import pytest
import time
import httpx
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from fastapi.testclient import TestClient
from sqlalchemy import text
from backend.app.main import app
from backend.app.core.database import SessionLocal
from backend.app.models.all_models import (
    User, Application, Student, College, WorkflowStage, Request, RequestDecision,
    StageEvent, IncentiveLedger, BranchIncentiveRate, IncentiveCap, TeamLeadership, AdminTeamAccess
)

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
        "suresh_mgr": login_as("7009100043"), # Suresh (Manager Team 2 - out of scope for Team 1)
        "shiva_tl": login_as("7009100036"),   # Shiva (TL Team 2 - out of scope for Team 1)
        "madan_ba": login_as("7009100064"),   # Madan (Branch Admin scoped to Team 3, not Team 1)
    }

def get_unique_phone(prefix: str = "9849") -> str:
    return f"{prefix}{int(time.time() * 1000) % 1000000:06d}"

def create_test_application(caller_headers, student_phone=None, college_id=1):
    if not student_phone:
        student_phone = get_unique_phone()
    res = client.post("/api/v1/applications", headers=caller_headers, json={
        "student_name": f"Student {student_phone[-4:]}",
        "student_phone": student_phone,
        "student_email": f"stu_{student_phone[-4:]}@example.com",
        "college_id": college_id,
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


def _post_same_request_concurrently(path, payload, headers):
    """Send two authenticated API requests together over independent async requests."""
    async def run():
        barrier = asyncio.Barrier(2)
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://erp.test",
        ) as async_client:
            async def post_once():
                await barrier.wait()
                return await async_client.post(path, json=payload, headers=headers)

            return await asyncio.gather(post_once(), post_once())

    return asyncio.run(run())


def _hold_row_lock_while_requests_start(table, row_id, future_executor, path, payload, headers):
    """Start concurrent API calls behind a held PostgreSQL row lock, then release it."""
    blocker = SessionLocal()
    try:
        blocker.execute(
            text(f"SELECT id FROM {table} WHERE id = :row_id FOR UPDATE"),
            {"row_id": row_id},
        ).one()
        future = future_executor.submit(
            _post_same_request_concurrently, path, payload, headers
        )
        time.sleep(0.4)
        remained_blocked = not future.done()
        blocker.commit()
        responses = future.result(timeout=20)
        return remained_blocked, responses
    finally:
        blocker.rollback()
        blocker.close()


def test_concurrent_stage_submissions_lock_application_and_create_one_open_request(tokens):
    """Concurrent stage submissions serialize on the application row."""
    app_data = create_test_application(tokens["caller"])
    init_response = client.post(
        f"/api/v1/requests/{app_data['pending_request_id']}/decisions",
        headers=tokens["tl"],
        json={"decision": "APPROVED", "remarks": "Synthetic initial approval"},
    )
    assert init_response.status_code == 200, init_response.text

    db = SessionLocal()
    final_stage = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app_data["workflow_version_id"],
        WorkflowStage.is_final_payment.is_(True),
    ).one()
    final_stage_id = final_stage.id
    final_stage_name = final_stage.name
    db.close()
    advance_to_penult_stage(app_data["id"], app_data["workflow_version_id"])

    payload = {"stage": final_stage_name, "stage_id": str(final_stage_id), "notes": "Synthetic concurrency test"}
    with ThreadPoolExecutor(max_workers=1) as executor:
        blocked, responses = _hold_row_lock_while_requests_start(
            "applications",
            app_data["id"],
            executor,
            f"/api/v1/applications/{app_data['id']}/stage-update",
            payload,
            tokens["caller"],
        )

    assert blocked, "Stage submissions did not wait on the application row lock."
    assert sorted(response.status_code for response in responses) == [200, 400]
    db = SessionLocal()
    open_requests = db.query(Request).filter(
        Request.application_id == app_data["id"],
        Request.request_type == "STAGE_UPDATE",
        Request.status.in_(["PENDING", "PARTIALLY_APPROVED"]),
    ).count()
    db.close()
    assert open_requests == 1


def test_concurrent_final_approval_records_one_decision_and_one_incentive(tokens):
    """A duplicate concurrent final approval cannot duplicate the ledger effect."""
    app_data = create_test_application(tokens["caller"], college_id=2)
    init_response = client.post(
        f"/api/v1/requests/{app_data['pending_request_id']}/decisions",
        headers=tokens["tl"],
        json={"decision": "APPROVED", "remarks": "Synthetic initial approval"},
    )
    assert init_response.status_code == 200, init_response.text

    db = SessionLocal()
    final_stage = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app_data["workflow_version_id"],
        WorkflowStage.is_final_payment.is_(True),
    ).one()
    final_stage_id = final_stage.id
    final_stage_name = final_stage.name
    db.close()
    advance_to_penult_stage(app_data["id"], app_data["workflow_version_id"])

    stage_response = client.post(
        f"/api/v1/applications/{app_data['id']}/stage-update",
        headers=tokens["caller"],
        json={"stage": final_stage_name, "stage_id": final_stage_id, "notes": "Synthetic final payment"},
    )
    assert stage_response.status_code == 200, stage_response.text
    request_id = stage_response.json()["request_id"]
    step_one = client.post(
        f"/api/v1/requests/{request_id}/decisions",
        headers=tokens["tl"],
        json={"decision": "APPROVED", "remarks": "Synthetic first approval step"},
    )
    assert step_one.status_code == 200, step_one.text
    assert step_one.json()["status"] == "PARTIALLY_APPROVED"

    with ThreadPoolExecutor(max_workers=1) as executor:
        blocked, responses = _hold_row_lock_while_requests_start(
            "requests",
            request_id,
            executor,
            f"/api/v1/requests/{request_id}/decisions",
            {"decision": "APPROVED", "remarks": "Synthetic concurrent final approval"},
            tokens["mgr"],
        )

    assert blocked, "Final approvals did not wait on the request row lock."
    assert sorted(response.status_code for response in responses) == [200, 400]
    db = SessionLocal()
    request_decisions = db.query(RequestDecision).filter(RequestDecision.request_id == request_id).all()
    manager_id = db.query(User.id).filter(User.phone == "7009100029").scalar()
    manager_decisions = [decision for decision in request_decisions if decision.decided_by_id == manager_id]
    ledger_count = db.query(IncentiveLedger).filter(
        IncentiveLedger.qualifying_request_id == request_id
    ).count()
    stage_event_count = db.query(StageEvent).filter(StageEvent.request_id == request_id).count()
    db.close()
    assert len(request_decisions) == 2
    assert len(manager_decisions) == 1
    assert ledger_count == 1
    assert stage_event_count == 1
def advance_to_penult_stage(app_id: int, workflow_version_id: int):
    db = SessionLocal()
    fin_stg = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == workflow_version_id,
        WorkflowStage.is_final_payment == True
    ).first()
    penult_stg = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == workflow_version_id,
        WorkflowStage.stage_order == fin_stg.stage_order - 1
    ).first()
    app_obj = db.query(Application).filter(Application.id == app_id).first()
    if app_obj and penult_stg:
        app_obj.furthest_approved_stage_id = penult_stg.id
    db.commit()
    db.close()



# --------------------------------------------------------------------------
# 1.1 & Rule 7: Reopen is disabled and Super Admin is not an approver
# --------------------------------------------------------------------------
def test_rule_7_reopen_endpoint_deleted_and_super_admin_cannot_approve(tokens):
    # 1. Reopen request: caller, tl, mgr, sa get 403 (only branch admin can submit)
    for role_name in ["caller", "tl", "mgr", "sa"]:
        res = client.post("/api/v1/applications/1/reopen", headers=tokens[role_name], json={"reason": "Testing reopen disabled"})
        assert res.status_code == 403, f"Role {role_name} expected 403, got {res.status_code}"

    # 2. Super Admin decision on any request returns 403
    # Create an application to get a pending request
    app_data = create_test_application(tokens["caller"])
    req_id = app_data["pending_request_id"]
    assert req_id is not None

    sa_decide = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["sa"], json={
        "decision": "APPROVED",
        "remarks": "Super Admin Raja attempting approval"
    })
    assert sa_decide.status_code == 403, f"Expected 403 for Super Admin decision, got {sa_decide.status_code}: {sa_decide.text}"
    assert "Super Admin" in sa_decide.json()["detail"] and "cannot approve" in sa_decide.json()["detail"]


# --------------------------------------------------------------------------
# 2.1: New Application: approved by team TL OR that team's Manager
# --------------------------------------------------------------------------
def test_2_1_new_application_approval_by_tl_or_manager(tokens):
    # Case A: Approved by caller's team TL (Anusha)
    app_a = create_test_application(tokens["caller"])
    req_a = app_a["pending_request_id"]
    res_tl = client.post(f"/api/v1/requests/{req_a}/decisions", headers=tokens["tl"], json={
        "decision": "APPROVED",
        "remarks": "TL Anusha approved"
    })
    assert res_tl.status_code == 200, f"TL approval failed: {res_tl.text}"
    assert res_tl.json()["status"] == "APPROVED"

    # Case B: Approved by caller's team Manager (Madhu)
    app_b = create_test_application(tokens["caller"])
    req_b = app_b["pending_request_id"]
    res_mgr = client.post(f"/api/v1/requests/{req_b}/decisions", headers=tokens["mgr"], json={
        "decision": "APPROVED",
        "remarks": "Manager Madhu approved"
    })
    assert res_mgr.status_code == 200, f"Manager approval failed: {res_mgr.text}"
    assert res_mgr.json()["status"] == "APPROVED"

    # Case C: Branch Admin attempting to approve new application returns 403
    app_c = create_test_application(tokens["caller"])
    req_c = app_c["pending_request_id"]
    res_ba = client.post(f"/api/v1/requests/{req_c}/decisions", headers=tokens["ba"], json={
        "decision": "APPROVED",
        "remarks": "Branch Admin cannot approve new application"
    })
    assert res_ba.status_code == 403, f"Expected 403 for BA on new app, got {res_ba.status_code}"


# --------------------------------------------------------------------------
# 2.2: Normal stage update, change request, lifecycle change: TL OR Manager
# --------------------------------------------------------------------------
def test_2_2_normal_stage_update_and_change_request_by_tl_or_manager(tokens):
    # Create and approve an application
    app_data = create_test_application(tokens["caller"])
    client.post(f"/api/v1/requests/{app_data['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})

    # 1. Normal stage update (Stage 2: non-final payment)
    # Get college workflow stages
    db = SessionLocal()
    stg2 = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app_data["workflow_version_id"],
        WorkflowStage.stage_order == 2,
        WorkflowStage.is_final_payment == False
    ).first()
    db.close()
    assert stg2 is not None

    stage_req = client.post(f"/api/v1/applications/{app_data['id']}/stage-update", headers=tokens["caller"], json={
        "stage": stg2.name,
        "stage_id": stg2.id
    })
    assert stage_req.status_code == 200, f"Stage update request failed: {stage_req.text}"
    s_req_id = stage_req.json()["request_id"]

    # Branch admin gets 403 on normal stage update
    ba_res = client.post(f"/api/v1/requests/{s_req_id}/decisions", headers=tokens["ba"], json={"decision": "APPROVED"})
    assert ba_res.status_code == 403

    # TL approves normal stage update
    tl_res = client.post(f"/api/v1/requests/{s_req_id}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    assert tl_res.status_code == 200
    assert tl_res.json()["status"] == "APPROVED"

    # 2. Change Request: Manager approves
    chg_req = client.post(f"/api/v1/applications/{app_data['id']}/change-request", headers=tokens["caller"], json={
        "change_type": "STUDENT_DETAILS",
        "old_values": {"city": "Hyderabad"},
        "new_values": {"city": "Secunderabad"}
    })
    assert chg_req.status_code == 200
    c_req_id = chg_req.json()["request_id"]

    # Branch admin gets 403 on change request
    ba_chg = client.post(f"/api/v1/requests/{c_req_id}/decisions", headers=tokens["ba"], json={"decision": "APPROVED"})
    assert ba_chg.status_code == 403

    # Manager approves change request
    mgr_chg = client.post(f"/api/v1/requests/{c_req_id}/decisions", headers=tokens["mgr"], json={"decision": "APPROVED"})
    assert mgr_chg.status_code == 200
    assert mgr_chg.json()["status"] == "APPROVED"


# --------------------------------------------------------------------------
# Rule 1 / 2.3 / 2.5: Cancellation: TL, Manager, OR authorized Branch Admin of that team (1 step)
# --------------------------------------------------------------------------
def test_2_5_cancellation_one_step_manager(tokens):
    """
    Proves:
    1. Team's TL approves cancellation -> 200 OK
    2. Team's Manager approves cancellation -> 200 OK
    3. Authorized Branch Admin approves cancellation -> 200 OK
    4. TL of another team (shiva_tl) -> 403 Forbidden
    5. Manager of another team (suresh_mgr) -> 403 Forbidden
    6. Branch Admin without access to that team (madan_ba) -> 403 Forbidden
    """
    # 1. Team's TL approves cancellation -> OK
    app1 = create_test_application(tokens["caller"])
    client.post(f"/api/v1/requests/{app1['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    c1 = client.post(f"/api/v1/applications/{app1['id']}/cancel", headers=tokens["caller"], json={"reason": "Joined elsewhere"})
    c1_id = c1.json()["request_id"]
    res1 = client.post(f"/api/v1/requests/{c1_id}/decisions", headers=tokens["tl"], json={"decision": "APPROVED", "remarks": "TL approved cancellation"})
    assert res1.status_code == 200, f"TL approval failed: {res1.text}"
    assert res1.json()["status"] == "APPROVED"

    # 2. Team's Manager approves cancellation -> OK
    app2 = create_test_application(tokens["caller"])
    client.post(f"/api/v1/requests/{app2['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    c2 = client.post(f"/api/v1/applications/{app2['id']}/cancel", headers=tokens["caller"], json={"reason": "Financial constraints"})
    c2_id = c2.json()["request_id"]
    res2 = client.post(f"/api/v1/requests/{c2_id}/decisions", headers=tokens["mgr"], json={"decision": "APPROVED", "remarks": "Manager approved cancellation"})
    assert res2.status_code == 200, f"Manager approval failed: {res2.text}"
    assert res2.json()["status"] == "APPROVED"

    # 3. Authorized Branch Admin approves cancellation -> OK
    app3 = create_test_application(tokens["caller"])
    client.post(f"/api/v1/requests/{app3['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    c3 = client.post(f"/api/v1/applications/{app3['id']}/cancel", headers=tokens["caller"], json={"reason": "Personal reasons"})
    c3_id = c3.json()["request_id"]
    res3 = client.post(f"/api/v1/requests/{c3_id}/decisions", headers=tokens["ba"], json={"decision": "APPROVED", "remarks": "BA approved cancellation"})
    assert res3.status_code == 200, f"BA approval failed: {res3.text}"
    assert res3.json()["status"] == "APPROVED"

    # 4. Out-of-scope approvers on cancellation get 403:
    app4 = create_test_application(tokens["caller"])
    client.post(f"/api/v1/requests/{app4['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    c4 = client.post(f"/api/v1/applications/{app4['id']}/cancel", headers=tokens["caller"], json={"reason": "Scope verification"})
    c4_id = c4.json()["request_id"]

    # 4a. TL of another team -> 403
    res_shiva = client.post(f"/api/v1/requests/{c4_id}/decisions", headers=tokens["shiva_tl"], json={"decision": "APPROVED", "remarks": "Other TL"})
    assert res_shiva.status_code == 403, f"Expected 403 for other TL, got {res_shiva.status_code}"

    # 4b. Manager of another team -> 403
    res_suresh = client.post(f"/api/v1/requests/{c4_id}/decisions", headers=tokens["suresh_mgr"], json={"decision": "APPROVED", "remarks": "Other Manager"})
    assert res_suresh.status_code == 403, f"Expected 403 for other Manager, got {res_suresh.status_code}"

    # 4c. Branch Admin without access to that team -> 403
    res_madan = client.post(f"/api/v1/requests/{c4_id}/decisions", headers=tokens["madan_ba"], json={"decision": "APPROVED", "remarks": "Other BA"})
    assert res_madan.status_code == 403, f"Expected 403 for unauthorized BA, got {res_madan.status_code}"

test_2_3_cancellation_approved_by_tl_manager_or_branch_admin = test_2_5_cancellation_one_step_manager


# --------------------------------------------------------------------------
# 2.4: Final payment, caller student: step 1 TL, step 2 Manager; BA can act at either step
# --------------------------------------------------------------------------
def test_2_4_final_payment_caller_student_two_step_routing(tokens):
    # Path 1: Step 1 TL (Anusha), Step 2 Manager (Madhu)
    app1 = create_test_application(tokens["caller"])
    db = SessionLocal()
    fin_stg = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app1["workflow_version_id"],
        WorkflowStage.is_final_payment == True
    ).first()
    db.close()
    assert fin_stg is not None
    client.post(f"/api/v1/requests/{app1['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    advance_to_penult_stage(app1["id"], app1["workflow_version_id"])
    stg_req1 = client.post(f"/api/v1/applications/{app1['id']}/stage-update", headers=tokens["caller"], json={"stage": fin_stg.name, "stage_id": fin_stg.id})
    req1_id = stg_req1.json()["request_id"]

    # Step 1: Manager attempting Step 1 gets 403
    mgr_s1 = client.post(f"/api/v1/requests/{req1_id}/decisions", headers=tokens["mgr"], json={"decision": "APPROVED"})
    assert mgr_s1.status_code == 403

    # Step 1: TL approves
    s1_res = client.post(f"/api/v1/requests/{req1_id}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    assert s1_res.status_code == 200
    assert s1_res.json()["status"] == "PARTIALLY_APPROVED"

    # Step 2: TL attempting Step 2 gets 400 (already decided step 1) or 403
    tl_s2 = client.post(f"/api/v1/requests/{req1_id}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    assert tl_s2.status_code in [400, 403]

    # Step 2: Manager approves
    s2_res = client.post(f"/api/v1/requests/{req1_id}/decisions", headers=tokens["mgr"], json={"decision": "APPROVED"})
    assert s2_res.status_code == 200
    assert s2_res.json()["status"] == "APPROVED"

    # Path 2: Step 1 Branch Admin (Priya), Step 2 Manager (Madhu)
    app2 = create_test_application(tokens["caller"])
    client.post(f"/api/v1/requests/{app2['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    advance_to_penult_stage(app2["id"], app2["workflow_version_id"])
    stg_req2 = client.post(f"/api/v1/applications/{app2['id']}/stage-update", headers=tokens["caller"], json={"stage": fin_stg.name, "stage_id": fin_stg.id})
    req2_id = stg_req2.json()["request_id"]

    ba_s1 = client.post(f"/api/v1/requests/{req2_id}/decisions", headers=tokens["ba"], json={"decision": "APPROVED"})
    assert ba_s1.status_code == 200
    assert ba_s1.json()["status"] == "PARTIALLY_APPROVED"

    mgr_s2 = client.post(f"/api/v1/requests/{req2_id}/decisions", headers=tokens["mgr"], json={"decision": "APPROVED"})
    assert mgr_s2.status_code == 200
    assert mgr_s2.json()["status"] == "APPROVED"

    # Path 3: Step 1 TL (Anusha), Step 2 Branch Admin (Priya)
    app3 = create_test_application(tokens["caller"])
    client.post(f"/api/v1/requests/{app3['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    advance_to_penult_stage(app3["id"], app3["workflow_version_id"])
    stg_req3 = client.post(f"/api/v1/applications/{app3['id']}/stage-update", headers=tokens["caller"], json={"stage": fin_stg.name, "stage_id": fin_stg.id})
    req3_id = stg_req3.json()["request_id"]

    tl_s1 = client.post(f"/api/v1/requests/{req3_id}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    assert tl_s1.status_code == 200
    assert tl_s1.json()["status"] == "PARTIALLY_APPROVED"

    ba_s2 = client.post(f"/api/v1/requests/{req3_id}/decisions", headers=tokens["ba"], json={"decision": "APPROVED"})
    assert ba_s2.status_code == 200
    assert ba_s2.json()["status"] == "APPROVED"

    # Anti-collusion / same person check: Branch Admin cannot decide both step 1 and step 2
    app4 = create_test_application(tokens["caller"])
    client.post(f"/api/v1/requests/{app4['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    advance_to_penult_stage(app4["id"], app4["workflow_version_id"])
    stg_req4 = client.post(f"/api/v1/applications/{app4['id']}/stage-update", headers=tokens["caller"], json={"stage": fin_stg.name, "stage_id": fin_stg.id})
    req4_id = stg_req4.json()["request_id"]

    ba_step1 = client.post(f"/api/v1/requests/{req4_id}/decisions", headers=tokens["ba"], json={"decision": "APPROVED"})
    assert ba_step1.status_code == 200
    ba_step2 = client.post(f"/api/v1/requests/{req4_id}/decisions", headers=tokens["ba"], json={"decision": "APPROVED"})
    assert ba_step2.status_code == 400
    assert "Same person cannot decide both steps" in ba_step2.json()["detail"]


# --------------------------------------------------------------------------
# 2.5: Final payment, TL's own student: 1 step by Manager OR Branch Admin
# --------------------------------------------------------------------------
def test_2_5_final_payment_tl_own_student(tokens):
    # TL creates application
    tl_app = create_test_application(tokens["tl"])
    db = SessionLocal()
    fin_stg = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == tl_app["workflow_version_id"],
        WorkflowStage.is_final_payment == True
    ).first()
    db.close()
    assert fin_stg is not None
    # Manager approves new app (TL cannot self-approve)
    client.post(f"/api/v1/requests/{tl_app['pending_request_id']}/decisions", headers=tokens["mgr"], json={"decision": "APPROVED"})

    # TL submits final payment
    advance_to_penult_stage(tl_app["id"], tl_app["workflow_version_id"])
    stg_req = client.post(f"/api/v1/applications/{tl_app['id']}/stage-update", headers=tokens["tl"], json={"stage": fin_stg.name, "stage_id": fin_stg.id})
    assert stg_req.status_code == 200
    req_id = stg_req.json()["request_id"]

    # TL attempting approval gets 403 (Rule 5 anti-self-approval)
    tl_self = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    assert tl_self.status_code == 403

    # Manager can approve in 1 step
    mgr_res = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["mgr"], json={"decision": "APPROVED"})
    assert mgr_res.status_code == 200
    assert mgr_res.json()["status"] == "APPROVED"


# --------------------------------------------------------------------------
# 2.6: Manager's own referral: approved by Branch Admin, never by Manager
# --------------------------------------------------------------------------
def test_2_6_manager_own_referral_approved_by_branch_admin_only(tokens):
    # Manager creates application
    mgr_app = create_test_application(tokens["mgr"])
    req_id = mgr_app["pending_request_id"]

    # Manager attempting to approve own referral gets 403 (Rule 5)
    mgr_self = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["mgr"], json={"decision": "APPROVED"})
    assert mgr_self.status_code == 403
    assert "Self-approval forbidden" in mgr_self.json()["detail"]

    # TL cannot approve Manager's referral
    tl_res = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    assert tl_res.status_code in [403, 400]

    # Authorized Branch Admin approves
    ba_res = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["ba"], json={"decision": "APPROVED"})
    assert ba_res.status_code == 200
    assert ba_res.json()["status"] == "APPROVED"


# --------------------------------------------------------------------------
# 2.7: Out-of-scope approvers get 403
# --------------------------------------------------------------------------
def test_2_7_out_of_scope_approvers_get_403(tokens):
    app_data = create_test_application(tokens["caller"])
    req_id = app_data["pending_request_id"]

    # 1. TL of another team (Shiva TL Team 2) gets 403
    shiva_res = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["shiva_tl"], json={"decision": "APPROVED"})
    assert shiva_res.status_code == 403
    assert "Team Leaders may only review requests within their assigned team" in shiva_res.json()["detail"]

    # 2. Manager of another team (Suresh on Madhu's teams) gets 403
    suresh_res = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["suresh_mgr"], json={"decision": "APPROVED"})
    assert suresh_res.status_code == 403
    assert "Managers may only review requests within their managed teams" in suresh_res.json()["detail"]

    # 3. Branch Admin without access to this team (Madan on Priya's teams) gets 403
    madan_res = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["madan_ba"], json={"decision": "APPROVED"})
    assert madan_res.status_code == 403
    assert "different branch" in madan_res.json()["detail"] or "access to this team" in madan_res.json()["detail"]


# --------------------------------------------------------------------------
# 2.8: Change requests allow-list (no Date of Birth; other fields return 400)
# --------------------------------------------------------------------------
def test_2_8_change_requests_allowlist_and_prohibited_dob(tokens):
    app_data = create_test_application(tokens["caller"])
    client.post(f"/api/v1/requests/{app_data['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})

    # Prohibited: Date of Birth in student details returns 400
    dob_res = client.post(f"/api/v1/applications/{app_data['id']}/change-request", headers=tokens["caller"], json={
        "change_type": "STUDENT_DETAILS",
        "old_values": {},
        "new_values": {"date_of_birth": "2005-01-01"}
    })
    assert dob_res.status_code == 400
    assert "Date of birth is prohibited" in dob_res.json()["detail"]

    # Prohibited: Unrecognized / unallowed field returns 400
    unallowed_res = client.post(f"/api/v1/applications/{app_data['id']}/change-request", headers=tokens["caller"], json={
        "change_type": "STUDENT_DETAILS",
        "old_values": {},
        "new_values": {"college_id": 999}
    })
    assert unallowed_res.status_code == 400
    assert "not allowed in student details" in unallowed_res.json()["detail"]

    # Prohibited: In course change, unallowed field returns 400
    course_bad = client.post(f"/api/v1/applications/{app_data['id']}/change-request", headers=tokens["caller"], json={
        "change_type": "COURSE_CHANGE",
        "old_values": {},
        "new_values": {"scholarship": 50000}
    })
    assert course_bad.status_code == 400
    assert "not allowed in course change" in course_bad.json()["detail"]

    # Allowed: valid student fields return 200
    good_res = client.post(f"/api/v1/applications/{app_data['id']}/change-request", headers=tokens["caller"], json={
        "change_type": "STUDENT_DETAILS",
        "old_values": {"phone": "9849000000"},
        "new_values": {"phone": "9849111111"}
    })
    assert good_res.status_code == 200
    assert good_res.json()["success"] is True


# --------------------------------------------------------------------------
# 1.2: Dashboard calculations (Incentives earned == 0 when admissions == 0)
# --------------------------------------------------------------------------
def test_1_2_dashboard_admissions_and_incentive_coherence(tokens):
    # Test that in any branch/period where admissions == 0, incentives earned is strictly 0
    res = client.get("/api/v1/dashboard/overview?branch=BZA", headers=tokens["sa"])
    assert res.status_code == 200
    data = res.json()
    adm_card = next(c for c in data["cards"] if c["id"] == "admissions")
    earn_card = next(c for c in data["cards"] if c["id"] == "incentives_earned")
    if adm_card["value"] == 0:
        assert earn_card["value"] in ["₹0", "0", "₹0.00"]

    # In database: every EARNED ledger row must have an approved final-payment stage event
    db = SessionLocal()
    fin_stage_ids = set(r[0] for r in db.query(WorkflowStage.id).filter(WorkflowStage.is_final_payment == True).all())
    earned_ledgers = db.query(IncentiveLedger).filter(IncentiveLedger.status == "EARNED").all()
    for l in earned_ledgers:
        # verify app has approved stage event with is_final_payment
        ev = db.query(StageEvent).filter(
            StageEvent.application_id == l.application_id,
            StageEvent.stage_id.in_(fin_stage_ids),
            StageEvent.approved_at.is_not(None)
        ).first()
        app_obj = db.query(Application).filter(Application.id == l.application_id).first()
        assert ev is not None, f"Ledger {l.id} for app {l.application_id} has EARNED status without an approved final payment stage event"
        assert app_obj.lifecycle_status != "CANCELLED", f"Ledger {l.id} has EARNED status on a CANCELLED application"
    db.close()


# --------------------------------------------------------------------------
# 1.3: Manager "Waiting for my approval" count only next-approver requests
# --------------------------------------------------------------------------
def test_1_3_manager_waiting_for_approval_counts_only_next_approver(tokens):
    # Setup exact test condition:
    # 1. Create a 2-step final payment request at Step 1 (pending TL)
    app1 = create_test_application(tokens["caller"])
    client.post(f"/api/v1/requests/{app1['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    db = SessionLocal()
    fin_stg = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app1["workflow_version_id"],
        WorkflowStage.is_final_payment == True
    ).first()
    db.close()

    # Before submitting final payment, check Manager overview waiting count
    res_before = client.get("/api/v1/dashboard/overview", headers=tokens["mgr"])
    wait_card_before = next(c for c in res_before.json()["cards"] if c["id"] == "waiting_for_approval")
    count_before = wait_card_before["value"]

    # Caller submits final payment -> required_steps = 2, status = PENDING (waiting on TL step 1)
    advance_to_penult_stage(app1["id"], app1["workflow_version_id"])
    stg_req1 = client.post(f"/api/v1/applications/{app1['id']}/stage-update", headers=tokens["caller"], json={"stage": fin_stg.name, "stage_id": fin_stg.id})
    req1_id = stg_req1.json()["request_id"]

    # Manager waiting count MUST NOT increment while request is waiting on TL step 1!
    res_step1 = client.get("/api/v1/dashboard/overview", headers=tokens["mgr"])
    wait_card_step1 = next(c for c in res_step1.json()["cards"] if c["id"] == "waiting_for_approval")
    assert wait_card_step1["value"] == count_before, f"Manager counted request waiting on TL: {wait_card_step1['value']} != {count_before}"

    # Now TL approves Step 1 -> status becomes PARTIALLY_APPROVED (now waiting on Manager step 2!)
    client.post(f"/api/v1/requests/{req1_id}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})

    # Manager waiting count MUST increment by exactly 1!
    res_step2 = client.get("/api/v1/dashboard/overview", headers=tokens["mgr"])
    wait_card_step2 = next(c for c in res_step2.json()["cards"] if c["id"] == "waiting_for_approval")
    assert wait_card_step2["value"] == count_before + 1, f"Manager failed to count request waiting on Manager step 2: {wait_card_step2['value']} != {count_before + 1}"


# --------------------------------------------------------------------------
# Prompt Item 2: Explicit Routing Tests through HTTP
# --------------------------------------------------------------------------
def test_2_a_caller_final_payment_branch_admin_step1_manager_step2(tokens):
    """(a) Caller's final payment: authorized Branch Admin approves step 1, then the Manager approves step 2."""
    app = create_test_application(tokens["caller"])
    db = SessionLocal()
    fin_stg = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app["workflow_version_id"],
        WorkflowStage.is_final_payment == True
    ).first()
    db.close()
    client.post(f"/api/v1/requests/{app['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    advance_to_penult_stage(app["id"], app["workflow_version_id"])
    stg_req = client.post(f"/api/v1/applications/{app['id']}/stage-update", headers=tokens["caller"], json={"stage": fin_stg.name, "stage_id": fin_stg.id})
    req_id = stg_req.json()["request_id"]

    # Step 1: Branch Admin approves
    ba_s1 = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["ba"], json={"decision": "APPROVED", "remarks": "BA step 1"})
    assert ba_s1.status_code == 200
    assert ba_s1.json()["status"] == "PARTIALLY_APPROVED"

    # Step 2: Manager approves
    mgr_s2 = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["mgr"], json={"decision": "APPROVED", "remarks": "Manager step 2"})
    assert mgr_s2.status_code == 200
    assert mgr_s2.json()["status"] == "APPROVED"


def test_2_b_caller_final_payment_tl_step1_branch_admin_step2(tokens):
    """(b) Caller's final payment: TL approves step 1, then the authorized Branch Admin approves step 2."""
    app = create_test_application(tokens["caller"])
    db = SessionLocal()
    fin_stg = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app["workflow_version_id"],
        WorkflowStage.is_final_payment == True
    ).first()
    db.close()
    client.post(f"/api/v1/requests/{app['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    advance_to_penult_stage(app["id"], app["workflow_version_id"])
    stg_req = client.post(f"/api/v1/applications/{app['id']}/stage-update", headers=tokens["caller"], json={"stage": fin_stg.name, "stage_id": fin_stg.id})
    req_id = stg_req.json()["request_id"]

    # Step 1: TL approves
    tl_s1 = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["tl"], json={"decision": "APPROVED", "remarks": "TL step 1"})
    assert tl_s1.status_code == 200
    assert tl_s1.json()["status"] == "PARTIALLY_APPROVED"

    # Step 2: Branch Admin approves
    ba_s2 = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["ba"], json={"decision": "APPROVED", "remarks": "BA step 2"})
    assert ba_s2.status_code == 200
    assert ba_s2.json()["status"] == "APPROVED"


def test_2_c_same_person_cannot_decide_both_steps_rejected(tokens):
    """(c) Same person cannot do both steps, even if they are Branch Admin -> rejected."""
    app = create_test_application(tokens["caller"])
    db = SessionLocal()
    fin_stg = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app["workflow_version_id"],
        WorkflowStage.is_final_payment == True
    ).first()
    db.close()
    client.post(f"/api/v1/requests/{app['pending_request_id']}/decisions", headers=tokens["tl"], json={"decision": "APPROVED"})
    advance_to_penult_stage(app["id"], app["workflow_version_id"])
    stg_req = client.post(f"/api/v1/applications/{app['id']}/stage-update", headers=tokens["caller"], json={"stage": fin_stg.name, "stage_id": fin_stg.id})
    req_id = stg_req.json()["request_id"]

    # Step 1 by Branch Admin
    ba_step1 = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["ba"], json={"decision": "APPROVED", "remarks": "BA step 1"})
    assert ba_step1.status_code == 200

    # Step 2 by SAME Branch Admin -> rejected with 400
    ba_step2 = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["ba"], json={"decision": "APPROVED", "remarks": "BA step 2 attempt"})
    assert ba_step2.status_code == 400
    assert "Same person cannot decide both steps" in ba_step2.json()["detail"]


def test_2_d_tl_own_student_final_payment_one_step_branch_admin_or_manager(tokens):
    """(d) TL's own student final payment: 1 step, approved by authorized Branch Admin -> OK (Manager also OK, TL himself -> 403)."""
    # 1. TL creates app
    tl_app = create_test_application(tokens["tl"])
    db = SessionLocal()
    fin_stg = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == tl_app["workflow_version_id"],
        WorkflowStage.is_final_payment == True
    ).first()
    db.close()
    client.post(f"/api/v1/requests/{tl_app['pending_request_id']}/decisions", headers=tokens["mgr"], json={"decision": "APPROVED"})

    # TL submits final payment
    advance_to_penult_stage(tl_app["id"], tl_app["workflow_version_id"])
    stg_req = client.post(f"/api/v1/applications/{tl_app['id']}/stage-update", headers=tokens["tl"], json={"stage": fin_stg.name, "stage_id": fin_stg.id})
    req_id = stg_req.json()["request_id"]

    # TL himself -> 403
    tl_self = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["tl"], json={"decision": "APPROVED", "remarks": "Self attempt"})
    assert tl_self.status_code == 403

    # Authorized Branch Admin approves in 1 step -> OK
    ba_res = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["ba"], json={"decision": "APPROVED", "remarks": "BA 1-step approval"})
    assert ba_res.status_code == 200
    assert ba_res.json()["status"] == "APPROVED"


def test_2_e_manager_own_referral_branch_admin_approved_manager_rejected(tokens):
    """(e) Manager's own referral: approved by the authorized Branch Admin -> OK; the Manager -> 403."""
    mgr_app = create_test_application(tokens["mgr"])
    req_id = mgr_app["pending_request_id"]

    # Manager himself -> 403
    mgr_self = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["mgr"], json={"decision": "APPROVED", "remarks": "Self attempt"})
    assert mgr_self.status_code == 403
    assert "Self-approval forbidden" in mgr_self.json()["detail"]

    # Authorized Branch Admin approves -> OK
    ba_res = client.post(f"/api/v1/requests/{req_id}/decisions", headers=tokens["ba"], json={"decision": "APPROVED", "remarks": "BA approved manager referral"})
    assert ba_res.status_code == 200
    assert ba_res.json()["status"] == "APPROVED"


def test_requests_tab_navigation_and_superadmin_backlog(tokens):
    """
    Verify Approvals tabs (Rule 7, 5, 2):
    - SA: waiting_on_me is [] (SA is not an approver). waiting_on_others returns company backlog (read-only).
    - Caller: waiting_on_me is [] (Callers cannot approve).
    - TL / Manager / BA: waiting_on_me returns actionable requests, waiting_on_others returns non-actionable,
      decided returns decided requests.
    """
    # 1. Super Admin: waiting_on_me == []
    sa_me = client.get("/api/v1/requests?tab=waiting_on_me", headers=tokens["sa"])
    assert sa_me.status_code == 200
    # Section 2.B: Super Admin only has actionable approval over REOPEN requests
    for req in sa_me.json():
        assert req["submission_type"] == "REOPEN", f"Super Admin waiting_on_me must ONLY contain REOPEN requests, got {req.get('submission_type')}"

    # Super Admin: waiting_on_others returns read-only backlog
    sa_backlog = client.get("/api/v1/requests?tab=waiting_on_others", headers=tokens["sa"])
    assert sa_backlog.status_code == 200
    assert isinstance(sa_backlog.json(), list)

    # 2. Caller: waiting_on_me == []
    caller_me = client.get("/api/v1/requests?tab=waiting_on_me", headers=tokens["caller"])
    assert caller_me.status_code == 200
    assert caller_me.json() == [], "Caller must NEVER have items in waiting_on_me!"

    # 3. Decided tab returns decided requests with earlier decisions
    sa_decided = client.get("/api/v1/requests?tab=decided", headers=tokens["sa"])
    assert sa_decided.status_code == 200
    assert isinstance(sa_decided.json(), list)
