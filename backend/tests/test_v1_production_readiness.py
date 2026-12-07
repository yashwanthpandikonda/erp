"""
V1 Production Readiness Test Suite
Verifies:
1. Super Admin Application Creation Restriction (Section 2.A)
2. Cancelled Application Reopening Workflow (Section 2.B)
3. Reopened Application Incentive Policy Conflict Resolution & Duplicate Suppression (Section 2.C)
"""

import pytest
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.core.database import SessionLocal
from backend.app.core.security import hash_password
from backend.app.models.all_models import (
    User, Application, Student, College, WorkflowStage, Request, RequestDecision,
    StageEvent, IncentiveLedger, BranchIncentiveRate, IncentiveCap, TeamLeadership, AdminTeamAccess,
    AuditLog
)
from backend.tests.test_approval_routing import login_as, get_unique_phone, create_test_application

client = TestClient(app)

@pytest.fixture(scope="module")
def tokens():
    # Ensure a Branch Admin in Branch 2 exists for cross-branch testing
    db = SessionLocal()
    other_ba = db.query(User).filter(User.phone == "9849022399").first()
    if not other_ba:
        other_ba = User(
            employee_code="EMP-BZA-99",
            full_name="Vijayawada BA",
            phone="9849022399",
            email="qa-contact-015@example.invalid",
            password_hash=hash_password("Password@2026"),
            role_code="BRANCH_ADMIN",
            home_branch_id=2,
            active=True
        )
        db.add(other_ba)
        db.commit()
    db.close()

    return {
        "sa": login_as("7009100026"),      # Raja (Super Admin)
        "ba": login_as("7009100027"),      # Priya (Branch Admin Hyderabad)
        "ba_vja": login_as("9849022399"),  # Vijayawada Branch Admin
        "mgr": login_as("7009100029"),     # Madhu (Manager Hyderabad)
        "tl": login_as("7009100033"),      # Anusha (Team Leader Hyderabad)
        "caller": login_as("7009100035"),  # Ravi/Anil (Caller Hyderabad)
    }


# ==============================================================================
# SECTION 2.A: SUPER ADMIN APPLICATION CREATION RESTRICTION & BRANCH SCOPING
# ==============================================================================

def test_super_admin_cannot_create_application(tokens):
    """Super Admin Raja must receive 403 Forbidden when attempting to create an application."""
    phone = get_unique_phone()
    payload = {
        "student_name": "Test SA Prohibited",
        "student_phone": phone,
        "college_id": 1,
        "course_name": "B.Tech CSE"
    }
    res = client.post("/api/v1/applications", json=payload, headers=tokens["sa"])
    assert res.status_code == 403, f"Expected 403, got {res.status_code}: {res.text}"
    assert "Super Admin is an executive role and cannot create student applications" in res.json()["detail"]


def test_caller_and_branch_staff_can_create_in_home_branch(tokens):
    """Branch staff can create applications in their assigned branch."""
    phone = get_unique_phone()
    payload = {
        "student_name": "Test Caller Creation",
        "student_phone": phone,
        "college_id": 1,
        "course_name": "B.Tech CSE"
    }
    res = client.post("/api/v1/applications", json=payload, headers=tokens["caller"])
    assert res.status_code == 201, f"Expected 201, got {res.status_code}: {res.text}"
    data = res.json()
    assert data["student_name"] == "Test Caller Creation"
    assert data["branch_id"] == 1


def test_cross_branch_creation_blocked(tokens):
    """Branch staff attempting to create an application in another branch must receive 403."""
    phone = get_unique_phone()
    payload = {
        "student_name": "Cross Branch Attempt",
        "student_phone": phone,
        "college_id": 1,
        "course_name": "B.Tech CSE",
        "branch_id": 2  # Attempting Vijayawada while user is in Hyderabad
    }
    res = client.post("/api/v1/applications", json=payload, headers=tokens["caller"])
    assert res.status_code == 403
    assert "outside their assigned branch" in res.json()["detail"]


# ==============================================================================
# SECTION 2.B: CANCELLED APPLICATION REOPENING WORKFLOW
# ==============================================================================

def test_reopen_workflow_end_to_end(tokens):
    """
    Complete Reopening Lifecycle:
    1. Create and approve an application
    2. Cancel the application (Manager confirms cancellation)
    3. Caller/TL/Manager/SA cannot submit reopen (403)
    4. Out-of-branch Branch Admin cannot submit reopen (403)
    5. Reopen without reason returns 400
    6. Home Branch Admin submits reopening request (201)
    7. Duplicate reopening request is rejected (400)
    8. Non-Super Admin cannot decide reopen request (403)
    9. Super Admin decides reopen request (APPROVED)
    10. Application is restored to ACTIVE with complete audit trail
    """
    # Step 1: Create application
    app_data = create_test_application(tokens["caller"])
    app_id = app_data["id"]
    req_id = app_data["pending_request_id"]

    # TL approves initial application
    res_appr = client.post(f"/api/v1/requests/{req_id}/decisions", json={
        "decision": "APPROVED",
        "remarks": "Approved by TL"
    }, headers=tokens["tl"])
    assert res_appr.status_code == 200

    # Step 2: Request cancellation
    res_cancel_req = client.post(f"/api/v1/applications/{app_id}/cancel", json={
        "reason": "Student requested withdrawal",
        "reason_code": "STUDENT_REQUEST"
    }, headers=tokens["caller"])
    assert res_cancel_req.status_code == 200
    cancel_req_id = res_cancel_req.json()["request_id"]

    # Manager approves cancellation
    res_cancel_dec = client.post(f"/api/v1/requests/{cancel_req_id}/decisions", json={
        "decision": "APPROVED",
        "remarks": "Cancellation approved"
    }, headers=tokens["mgr"])
    assert res_cancel_dec.status_code == 200

    # Verify application is CANCELLED
    db = SessionLocal()
    app_record = db.query(Application).filter(Application.id == app_id).first()
    assert app_record.lifecycle_status == "CANCELLED"
    db.close()

    # Step 3: Caller, TL, Manager, SA receive 403 on reopen
    for role in ["caller", "tl", "mgr", "sa"]:
        res_ro_unauth = client.post(f"/api/v1/applications/{app_id}/reopen", json={
            "reason": f"Attempt by {role}"
        }, headers=tokens[role])
        assert res_ro_unauth.status_code == 403, f"Expected 403 for {role}, got {res_ro_unauth.status_code}"

    # Step 4: Out-of-branch Branch Admin receives 403
    res_ro_cross = client.post(f"/api/v1/applications/{app_id}/reopen", json={
        "reason": "Attempt from Vijayawada BA"
    }, headers=tokens["ba_vja"])
    assert res_ro_cross.status_code == 403

    # Step 5: Empty reason returns 400
    res_ro_empty = client.post(f"/api/v1/applications/{app_id}/reopen", json={
        "reason": "   "
    }, headers=tokens["ba"])
    assert res_ro_empty.status_code == 400

    # Step 6: Home Branch Admin submits reopening request (201)
    res_ro = client.post(f"/api/v1/applications/{app_id}/reopen", json={
        "reason": "Candidate resolved personal situation and paid pending fee"
    }, headers=tokens["ba"])
    assert res_ro.status_code == 201, f"Expected 201, got {res_ro.status_code}: {res_ro.text}"
    ro_req_data = res_ro.json()
    assert ro_req_data["request_type"] == "REOPEN"
    assert ro_req_data["status"] == "PENDING"
    reopen_req_id = ro_req_data["id"]

    # Step 7: Duplicate pending reopen request is blocked (400)
    res_ro_dup = client.post(f"/api/v1/applications/{app_id}/reopen", json={
        "reason": "Second reopen attempt while first pending"
    }, headers=tokens["ba"])
    assert res_ro_dup.status_code == 400
    assert "already" in res_ro_dup.json()["detail"].lower()

    # Step 8: Non-Super Admin approvers receive 403 when trying to decide REOPEN request
    for role in ["tl", "mgr", "ba"]:
        res_dec_unauth = client.post(f"/api/v1/requests/{reopen_req_id}/decisions", json={
            "decision": "APPROVED",
            "remarks": f"Illegal approval attempt by {role}"
        }, headers=tokens[role])
        assert res_dec_unauth.status_code == 403, f"Expected 403 for {role}, got {res_dec_unauth.status_code}"
        assert "Only Super Admin" in res_dec_unauth.json()["detail"]

    # Verify reopen request is visible in Super Admin waiting_on_me tab
    sa_me = client.get("/api/v1/requests?tab=waiting_on_me", headers=tokens["sa"])
    assert sa_me.status_code == 200
    sa_reopen_ids = [r["id"] for r in sa_me.json() if r.get("submission_type") == "REOPEN"]
    assert reopen_req_id in sa_reopen_ids

    # Step 9: Super Admin Raja approves reopening request
    res_sa_appr = client.post(f"/api/v1/requests/{reopen_req_id}/decisions", json={
        "decision": "APPROVED",
        "remarks": "Super Admin Raja approved reopening after verification"
    }, headers=tokens["sa"])
    assert res_sa_appr.status_code == 200
    assert res_sa_appr.json()["status"] == "APPROVED"

    # Step 10: Verify application is ACTIVE and audit logs exist
    db = SessionLocal()
    app_reopened = db.query(Application).filter(Application.id == app_id).first()
    assert app_reopened.lifecycle_status == "ACTIVE"

    # Check audit log for APPLICATION_REOPEN_REQUESTED and APPLICATION_REOPENED
    audit_req = db.query(AuditLog).filter(
        AuditLog.action == "APPLICATION_REOPEN_REQUESTED",
        AuditLog.entity_id == str(app_id)
    ).first()
    assert audit_req is not None

    audit_appr = db.query(AuditLog).filter(
        AuditLog.action == "APPLICATION_REOPENED",
        AuditLog.entity_id == str(app_id)
    ).first()
    assert audit_appr is not None
    db.close()


def test_reopen_rejection_flow(tokens):
    """Super Admin Raja can reject reopening request with mandatory remarks."""
    # Create, approve, and cancel
    app_data = create_test_application(tokens["caller"])
    app_id = app_data["id"]
    req_id = app_data["pending_request_id"]
    client.post(f"/api/v1/requests/{req_id}/decisions", json={"decision": "APPROVED", "remarks": "TL ok"}, headers=tokens["tl"])
    res_canc = client.post(f"/api/v1/applications/{app_id}/cancel", json={
        "reason": "Cancelled by caller",
        "reason_code": "STUDENT_REQUEST"
    }, headers=tokens["caller"])
    assert res_canc.status_code == 200
    canc_req_id = res_canc.json()["request_id"]
    client.post(f"/api/v1/requests/{canc_req_id}/decisions", json={"decision": "APPROVED", "remarks": "Mgr ok"}, headers=tokens["mgr"])

    # Branch admin requests reopen
    res_ro = client.post(f"/api/v1/applications/{app_id}/reopen", json={
        "reason": "Requesting reopening for rejected case"
    }, headers=tokens["ba"])
    assert res_ro.status_code == 201
    ro_req_id = res_ro.json()["id"]

    # Rejection without remarks returns 400
    res_rej_empty = client.post(f"/api/v1/requests/{ro_req_id}/decisions", json={
        "decision": "REJECTED",
        "remarks": "   "
    }, headers=tokens["sa"])
    assert res_rej_empty.status_code == 400

    # Super Admin Raja rejects reopening
    res_rej = client.post(f"/api/v1/requests/{ro_req_id}/decisions", json={
        "decision": "REJECTED",
        "remarks": "Super Admin Raja: Reopening denied due to college capacity cap"
    }, headers=tokens["sa"])
    assert res_rej.status_code == 200
    assert res_rej.json()["status"] == "REJECTED"

    # Application remains CANCELLED
    db = SessionLocal()
    app_check = db.query(Application).filter(Application.id == app_id).first()
    assert app_check.lifecycle_status == "CANCELLED"

    audit_rej = db.query(AuditLog).filter(
        AuditLog.action == "APPLICATION_REOPEN_REJECTED",
        AuditLog.entity_id == str(app_id)
    ).first()
    assert audit_rej is not None
    db.close()


def test_reopen_blocked_if_duplicate_active_exists_rule_d1(tokens):
    """Reopening must fail if another active application already exists for (student_phone, college_id)."""
    phone = get_unique_phone()
    college_id = 1

    # App 1: Create, approve, cancel
    app1_data = create_test_application(tokens["caller"], student_phone=phone)
    app1_id = app1_data["id"]
    client.post(f"/api/v1/requests/{app1_data['pending_request_id']}/decisions", json={"decision": "APPROVED", "remarks": "ok"}, headers=tokens["tl"])
    res_canc = client.post(f"/api/v1/applications/{app1_id}/cancel", json={
        "reason": "Drop",
        "reason_code": "STUDENT_REQUEST"
    }, headers=tokens["caller"])
    assert res_canc.status_code == 200
    canc_req_id = res_canc.json()["request_id"]
    client.post(f"/api/v1/requests/{canc_req_id}/decisions", json={"decision": "APPROVED", "remarks": "ok"}, headers=tokens["mgr"])

    # App 2: Create for same phone and same college while App 1 is cancelled
    res_2 = client.post("/api/v1/applications", json={
        "student_name": "Student Rule D1 B",
        "student_phone": phone,
        "college_id": college_id,
        "course_name": "B.Tech IT"
    }, headers=tokens["caller"])
    assert res_2.status_code == 201

    # Now attempt to reopen App 1 -> Rule D1 conflict!
    res_ro = client.post(f"/api/v1/applications/{app1_id}/reopen", json={
        "reason": "Attempting reopen when another active app exists"
    }, headers=tokens["ba"])
    assert res_ro.status_code == 400
    assert "active application" in res_ro.json()["detail"].lower() or "already exists" in res_ro.json()["detail"].lower()


# ==============================================================================
# SECTION 2.C: INCENTIVE CONFLICT RESOLUTION & DUPLICATE SUPPRESSION
# ==============================================================================

def test_reopened_application_incentive_duplicate_suppression(tokens):
    """
    Section 2.C:
    When a cancelled application (which already had an incentive ledger record) is reopened
    and subsequently reaches final payment, automated second incentive creation is suppressed
    to preserve financial governance (Rule O4), and an audit record is logged.
    """
    # 1. Create and approve application
    app_data = create_test_application(tokens["caller"])
    app_id = app_data["id"]
    client.post(f"/api/v1/requests/{app_data['pending_request_id']}/decisions", json={"decision": "APPROVED", "remarks": "TL ok"}, headers=tokens["tl"])

    # Look up final stage and penultimate stage
    db = SessionLocal()
    app_obj = db.query(Application).filter(Application.id == app_id).first()
    final_stage = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app_obj.workflow_version_id,
        WorkflowStage.is_final_payment == True
    ).first()
    final_stage_name = final_stage.name if final_stage else "Final Seat Payment"
    
    penult_caller = db.query(WorkflowStage).filter(
        WorkflowStage.workflow_version_id == app_obj.workflow_version_id,
        WorkflowStage.stage_order == final_stage.stage_order - 1
    ).first()
    penult_id = penult_caller.id if penult_caller else None
    if penult_id:
        app_obj.furthest_approved_stage_id = penult_id
        db.commit()
    db.close()

    # 2. Advance to Final Payment stage
    res_stage1 = client.post(f"/api/v1/applications/{app_id}/stage-update", json={
        "stage": final_stage_name,
        "notes": "Student paid final fee"
    }, headers=tokens["caller"])
    assert res_stage1.status_code == 200, f"Stage update failed: {res_stage1.text}"
    stage1_req_id = res_stage1.json()["request_id"]

    # Two-step approval for Final Payment:
    # Step 1: TL Anusha
    res_s1 = client.post(f"/api/v1/requests/{stage1_req_id}/decisions", json={"decision": "APPROVED", "remarks": "TL Step 1 ok"}, headers=tokens["tl"])
    assert res_s1.status_code == 200
    # Step 2: Manager Madhu
    res_s2 = client.post(f"/api/v1/requests/{stage1_req_id}/decisions", json={"decision": "APPROVED", "remarks": "Mgr Step 2 ok"}, headers=tokens["mgr"])
    assert res_s2.status_code == 200

    # Verify initial incentive was created
    db = SessionLocal()
    ledgers_before = db.query(IncentiveLedger).filter(IncentiveLedger.application_id == app_id).all()
    assert len(ledgers_before) == 1
    orig_ledger_id = ledgers_before[0].id
    assert ledgers_before[0].status == "EARNED"
    db.close()

    # 3. Cancel application -> Ledger marked LOST
    res_canc = client.post(f"/api/v1/applications/{app_id}/cancel", json={
        "reason": "Temporary exit",
        "reason_code": "STUDENT_REQUEST"
    }, headers=tokens["caller"])
    assert res_canc.status_code == 200
    canc_req_id = res_canc.json()["request_id"]
    client.post(f"/api/v1/requests/{canc_req_id}/decisions", json={"decision": "APPROVED", "remarks": "Cancel ok"}, headers=tokens["mgr"])

    db = SessionLocal()
    lost_ledger = db.query(IncentiveLedger).filter(IncentiveLedger.id == orig_ledger_id).first()
    assert lost_ledger.status == "LOST"
    db.close()

    # 4. Branch Admin requests reopen -> Super Admin Raja approves
    res_ro = client.post(f"/api/v1/applications/{app_id}/reopen", json={"reason": "Candidate resolved payment and re-enrolled"}, headers=tokens["ba"])
    assert res_ro.status_code == 201
    ro_id = res_ro.json()["id"]
    client.post(f"/api/v1/requests/{ro_id}/decisions", json={"decision": "APPROVED", "remarks": "Super Admin Raja approved reopening"}, headers=tokens["sa"])

    # 5. Reopened application is active. Ensure penultimate stage set and submit another final payment update
    db = SessionLocal()
    app_reopened = db.query(Application).filter(Application.id == app_id).first()
    assert app_reopened.lifecycle_status == "ACTIVE"
    if penult_id:
        app_reopened.furthest_approved_stage_id = penult_id
        db.commit()
    db.close()

    res_stage2 = client.post(f"/api/v1/applications/{app_id}/stage-update", json={
        "stage": final_stage_name,
        "notes": "Re-enrolled final fee verification"
    }, headers=tokens["caller"])
    assert res_stage2.status_code == 200
    stage2_req_id = res_stage2.json()["request_id"]

    # Two-step approval for final payment on reopened app:
    client.post(f"/api/v1/requests/{stage2_req_id}/decisions", json={"decision": "APPROVED", "remarks": "TL Step 1 ok"}, headers=tokens["tl"])
    res_final_appr = client.post(f"/api/v1/requests/{stage2_req_id}/decisions", json={"decision": "APPROVED", "remarks": "Mgr Step 2 ok"}, headers=tokens["mgr"])
    assert res_final_appr.status_code == 200

    # 6. Verify duplicate incentive suppression (Section 2.C):
    # No duplicate incentive ledger should be created; original ledger preserved; audit log recorded
    db = SessionLocal()
    ledgers_after = db.query(IncentiveLedger).filter(IncentiveLedger.application_id == app_id).all()
    assert len(ledgers_after) == 1, "Duplicate incentive ledger was illegally created!"
    assert ledgers_after[0].id == orig_ledger_id

    # Check audit log for duplicate guard activation
    audit_guard = db.query(AuditLog).filter(
        AuditLog.action == "INCENTIVE_DUPLICATE_GUARD_ACTIVATED",
        AuditLog.entity_id == str(app_id)
    ).first()
    assert audit_guard is not None
    assert "governance conflict o4" in str(audit_guard.after_values).lower() or "duplicate incentive" in str(audit_guard.after_values).lower()
    db.close()
