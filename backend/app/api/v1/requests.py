from datetime import datetime, timezone, date
from decimal import Decimal
from typing import List, Optional, Union
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import or_, and_, desc, func, text
from pydantic import BaseModel, Field

from backend.app.core.database import get_db
from backend.app.models.all_models import (
    Request,
    ApprovalPolicyVersion,
    RequestDecision,
    Application,
    User,
    StageEvent,
    StageUpdateDetail,
    CancellationDetail,
    ChangeRequestDetail,
    LifecycleChangeDetail,
    IncentiveCap,
    BranchIncentiveRate,
    IncentiveLedger,
    WorkflowStage,
    Team,
    TeamLeadership,
    AdminTeamAccess,
    Notification,
    AuditLog,
    Student,
    utc_now,
)
from backend.app.schemas.all_schemas import (
    ApprovalDecisionRequest,
    RequestResponse,
)
from backend.app.api.deps import get_current_user, RoleChecker

router = APIRouter(prefix="/requests", tags=["Requests"])


ROUTINE_REVIEWERS = {"TEAM_LEADER", "MANAGER", "ASSISTANT_MANAGER"}
CONFIGURABLE_REVIEWERS = {
    "NEW_APPLICATION": ROUTINE_REVIEWERS,
    "CHANGE_REQUEST": ROUTINE_REVIEWERS,
    "LIFECYCLE_CHANGE": ROUTINE_REVIEWERS,
    "CANCELLATION": ROUTINE_REVIEWERS | {"BRANCH_ADMIN"},
}


class ApprovalPolicyPublishRequest(BaseModel):
    model_config = {"extra": "forbid"}
    request_type: str
    reviewer_roles: list[str] = Field(min_length=1, max_length=4)


def policy_record(row: ApprovalPolicyVersion) -> dict:
    return {"id": row.id, "request_type": row.request_type, "version_no": row.version_no,
            "reviewer_roles": row.reviewer_roles, "published_at": row.published_at.isoformat()}


@router.get("/approval-policies")
def list_approval_policies(
    db: Session = Depends(get_db), current_user: User = Depends(RoleChecker(["SUPER_ADMIN"])),
):
    rows = db.query(ApprovalPolicyVersion).order_by(
        ApprovalPolicyVersion.request_type, ApprovalPolicyVersion.version_no.desc()
    ).all()
    return {"supported": {key: sorted(value) for key, value in CONFIGURABLE_REVIEWERS.items()},
            "versions": [policy_record(row) for row in rows]}


@router.post("/approval-policies", status_code=201)
def publish_approval_policy(
    req: ApprovalPolicyPublishRequest, db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN"])),
):
    allowed = CONFIGURABLE_REVIEWERS.get(req.request_type, set())
    roles = set(req.reviewer_roles)
    if not roles <= allowed or len(roles) != len(req.reviewer_roles):
        raise HTTPException(status_code=422, detail="Select distinct reviewer roles allowed for this request type.")
    db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"),
               {"key": f"approval-policy:{req.request_type}"})
    previous = db.query(ApprovalPolicyVersion).filter_by(request_type=req.request_type).order_by(
        ApprovalPolicyVersion.version_no.desc()
    ).first()
    row = ApprovalPolicyVersion(request_type=req.request_type,
        version_no=previous.version_no + 1 if previous else 1,
        reviewer_roles=sorted(roles), published_by_id=current_user.id)
    db.add(row)
    db.flush()
    db.refresh(row)
    result = policy_record(row)
    db.add(AuditLog(actor_user_id=current_user.id, actor_role=current_user.role_code,
        entity_type="APPROVAL_POLICY_VERSION", entity_id=str(row.id), action="APPROVAL_POLICY_PUBLISHED",
        before_values=policy_record(previous) if previous else None, after_values=result))
    db.commit()
    return result


@router.get("", response_model=List[RequestResponse])
def list_pending_requests(
    tab: str = Query("waiting_on_me"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Lists requests according to tab:
    - 'waiting_on_me': Requests where current user is next approver (Rule 7: SA cannot approve).
    - 'waiting_on_others': Pending requests within scope waiting on other approvers (SA sees company backlog).
    - 'decided': Requests decided within scope in the past 30 days.
    """
    now = datetime.now(timezone.utc)
    thirty_days_ago = now - datetime.timedelta(days=30) if hasattr(datetime, "timedelta") else now

    if tab == "waiting_on_me":
        if current_user.role_code == "CALLER":
            return []

        if current_user.role_code == "SUPER_ADMIN":
            # Requirement 2.B: Super Admin Raja reviews only REOPEN requests
            query = db.query(Request).join(Application, Request.application_id == Application.id).filter(
                Request.request_type == "REOPEN",
                Request.status == "PENDING"
            )
            reqs = query.order_by(Request.submitted_at.asc()).all()
        else:
            # Anti-self-approval (Rule 5): Cannot review own submissions or referrals
            # Non-Super Admin approvers do NOT receive REOPEN requests (strictly reserved for Super Admin)
            query = db.query(Request).join(Application, Request.application_id == Application.id).filter(
                Request.request_type != "REOPEN",
                Request.status.in_(["PENDING", "PARTIALLY_APPROVED"]),
                Request.submitted_by_id != current_user.id,
                Application.assigned_referrer_id != current_user.id,
                Application.created_by_id != current_user.id
            )

        if current_user.role_code == "BRANCH_ADMIN":
            granted_team_ids = [
                a.team_id for a in db.query(AdminTeamAccess).filter(
                    AdminTeamAccess.admin_user_id == current_user.id,
                    AdminTeamAccess.revoked_at.is_(None)
                ).all()
            ]
            query = query.filter(
                Application.branch_id == current_user.home_branch_id,
                Application.team_id.in_(granted_team_ids) if granted_team_ids else False
            )

        elif current_user.role_code in ["MANAGER", "ASSISTANT_MANAGER"]:
            managed_team_ids = [tl.team_id for tl in db.query(TeamLeadership).filter(
                TeamLeadership.user_id == current_user.id,
                TeamLeadership.leadership_role.in_(["MANAGER", "ASSISTANT_MANAGER"]),
                TeamLeadership.ended_at.is_(None)
            ).all()]
            if not managed_team_ids:
                return []

            query = query.filter(
                Application.team_id.in_(managed_team_ids),
                or_(
                    Request.status == "PARTIALLY_APPROVED",
                    and_(Request.status == "PENDING", Request.required_steps == 1)
                )
            )

        elif current_user.role_code == "TEAM_LEADER":
            led_team = db.query(TeamLeadership).filter(
                TeamLeadership.user_id == current_user.id,
                TeamLeadership.leadership_role == "TEAM_LEADER",
                TeamLeadership.ended_at.is_(None)
            ).first()
            if not led_team:
                return []
            query = query.filter(
                Application.team_id == led_team.team_id,
                Request.status == "PENDING"
            )

        reqs = query.order_by(Request.submitted_at.asc()).all()

    elif tab == "waiting_on_others":
        # Pending requests in scope where someone else is next approver
        query = db.query(Request).join(Application, Request.application_id == Application.id).filter(
            Request.status.in_(["PENDING", "PARTIALLY_APPROVED"])
        )

        if current_user.role_code == "SUPER_ADMIN":
            # Super Admin sees full company-wide backlog (read-only)
            pass
        elif current_user.role_code == "BRANCH_ADMIN":
            granted_team_ids = [
                a.team_id for a in db.query(AdminTeamAccess).filter(
                    AdminTeamAccess.admin_user_id == current_user.id,
                    AdminTeamAccess.revoked_at.is_(None)
                ).all()
            ]
            query = query.filter(
                Application.branch_id == current_user.home_branch_id,
                Application.team_id.in_(granted_team_ids) if granted_team_ids else False
            )
        elif current_user.role_code in ["MANAGER", "ASSISTANT_MANAGER"]:
            managed_team_ids = [tl.team_id for tl in db.query(TeamLeadership).filter(
                TeamLeadership.user_id == current_user.id,
                TeamLeadership.leadership_role.in_(["MANAGER", "ASSISTANT_MANAGER"]),
                TeamLeadership.ended_at.is_(None)
            ).all()]
            query = query.filter(
                Application.team_id.in_(managed_team_ids),
                or_(
                    and_(Request.status == "PENDING", Request.required_steps > 1),
                    Request.submitted_by_id == current_user.id,
                    Application.assigned_referrer_id == current_user.id
                )
            )
        elif current_user.role_code == "TEAM_LEADER":
            led_team = db.query(TeamLeadership).filter(
                TeamLeadership.user_id == current_user.id,
                TeamLeadership.leadership_role == "TEAM_LEADER",
                TeamLeadership.ended_at.is_(None)
            ).first()
            if not led_team:
                return []
            query = query.filter(
                Application.team_id == led_team.team_id,
                or_(
                    Request.status == "PARTIALLY_APPROVED",
                    Request.submitted_by_id == current_user.id,
                    Application.assigned_referrer_id == current_user.id
                )
            )
        else:
            return []

        reqs = query.order_by(Request.submitted_at.asc()).all()

    elif tab == "decided":
        # Requests decided in scope
        query = db.query(Request).join(Application, Request.application_id == Application.id).filter(
            Request.status.in_(["APPROVED", "REJECTED"])
        )

        if current_user.role_code == "SUPER_ADMIN":
            pass
        elif current_user.role_code == "BRANCH_ADMIN":
            granted_team_ids = [
                a.team_id for a in db.query(AdminTeamAccess).filter(
                    AdminTeamAccess.admin_user_id == current_user.id,
                    AdminTeamAccess.revoked_at.is_(None)
                ).all()
            ]
            query = query.filter(
                Application.branch_id == current_user.home_branch_id,
                Application.team_id.in_(granted_team_ids) if granted_team_ids else False
            )
        elif current_user.role_code in ["MANAGER", "ASSISTANT_MANAGER"]:
            managed_team_ids = [tl.team_id for tl in db.query(TeamLeadership).filter(
                TeamLeadership.user_id == current_user.id,
                TeamLeadership.leadership_role.in_(["MANAGER", "ASSISTANT_MANAGER"]),
                TeamLeadership.ended_at.is_(None)
            ).all()]
            query = query.filter(Application.team_id.in_(managed_team_ids))
        elif current_user.role_code == "TEAM_LEADER":
            led_team = db.query(TeamLeadership).filter(
                TeamLeadership.user_id == current_user.id,
                TeamLeadership.leadership_role == "TEAM_LEADER",
                TeamLeadership.ended_at.is_(None)
            ).first()
            if not led_team:
                return []
            query = query.filter(Application.team_id == led_team.team_id)
        else:
            return []

        reqs = query.order_by(desc(Request.submitted_at)).all()
    else:
        reqs = []

    results: List[RequestResponse] = []
    for r in reqs:
        if tab == "waiting_on_me" and r.approval_policy_version and current_user.role_code not in r.approval_policy_version.reviewer_roles:
            continue
        app = r.application
        stu = app.student if app else None
        referrer = db.query(User).filter(User.id == app.assigned_referrer_id).first() if app else None
        decisions = db.query(RequestDecision).filter(RequestDecision.request_id == r.id).order_by(RequestDecision.step_no).all()

        current_step = len([d for d in decisions if d.decision == "APPROVED"]) + 1

        applicant = r.submitted_by or referrer
        applicant_id = applicant.id if applicant else (r.submitted_by_id or 1)
        applicant_name = applicant.full_name if applicant else "Unknown"
        applicant_role = applicant.role_code if applicant else "CALLER"

        # Days waiting calculation
        days_waiting = 0
        if r.submitted_at:
            submitted_aware = r.submitted_at if r.submitted_at.tzinfo else r.submitted_at.replace(tzinfo=timezone.utc)
            days_waiting = max((now - submitted_aware).days, 0)

        # Build details dictionary
        details: Dict[str, Any] = {}
        stage_target_label = getattr(r, "stage_target_label", None)
        if r.request_type == "STAGE_UPDATE":
            sud = db.query(StageUpdateDetail).filter(StageUpdateDetail.request_id == r.id).first()
            if sud:
                wf_stg = db.query(WorkflowStage).filter(WorkflowStage.id == sud.target_stage_id).first()
                if wf_stg:
                    stage_target_label = wf_stg.name
                    details["is_final_payment"] = bool(wf_stg.is_final_payment)
                    details["stage_name"] = wf_stg.name
                    details["stage_index"] = wf_stg.stage_order
                details["evidence_reference"] = sud.evidence_reference
                details["notes"] = sud.notes
                details["actual_event_at"] = sud.actual_event_at.isoformat() if sud.actual_event_at else None
        elif r.request_type == "CANCELLATION":
            cd = db.query(CancellationDetail).filter(CancellationDetail.request_id == r.id).first()
            if cd:
                details["reason_code"] = cd.reason_code
                details["reason"] = cd.reason_code
                details["cancellation_notes"] = cd.notes
                details["actual_cancellation_date"] = cd.actual_cancellation_date.isoformat() if cd.actual_cancellation_date else None
        elif r.request_type == "CHANGE_REQUEST":
            crd = db.query(ChangeRequestDetail).filter(ChangeRequestDetail.request_id == r.id).first()
            if crd:
                details["change_type"] = crd.change_type
                details["old_values"] = crd.old_values
                details["new_values"] = crd.new_values
        elif r.request_type == "LIFECYCLE_CHANGE":
            lcd = db.query(LifecycleChangeDetail).filter(LifecycleChangeDetail.request_id == r.id).first()
            if lcd:
                details["requested_status"] = lcd.requested_status
                details["reason"] = lcd.reason

        # Build earlier decisions list
        earlier_decisions = []
        for d in decisions:
            d_user = db.query(User).filter(User.id == d.decided_by_id).first()
            earlier_decisions.append({
                "step_no": d.step_no,
                "decision": d.decision,
                "decided_by_name": d_user.full_name if d_user else "Reviewer",
                "decided_by_role": d_user.role_code if d_user else "",
                "decided_at": d.decided_at.isoformat() if d.decided_at else None,
                "remarks": getattr(d, "reason", None) or getattr(d, "remarks", None),
            })

        latest_d = decisions[-1] if decisions else None

        results.append(RequestResponse(
            id=r.id,
            request_no=r.request_no,
            application_id=r.application_id,
            app_no=app.app_no if app else "UNKNOWN",
            student_name=stu.full_name if stu else "Unknown",
            college_name=app.college.name if (app and app.college) else "Unknown",
            branch_id=app.branch_id if app else None,
            branch_name=app.branch.name if (app and app.branch) else None,
            team_id=app.team_id if app else None,
            team_name=app.team.name if (app and app.team) else None,
            course_name=app.course_name if app else None,
            submission_type=r.request_type,
            stage_target=getattr(r, "stage_target", None),
            stage_target_label=stage_target_label,
            status=r.status,
            applicant_id=applicant_id,
            applicant_name=applicant_name,
            applicant_role=applicant_role,
            current_step=current_step,
            required_steps=r.required_steps,
            target_reviewer_role=r.target_reviewer_role,
            notes=r.notes,
            created_at=r.submitted_at,
            days_waiting=days_waiting,
            details=details,
            earlier_decisions=earlier_decisions,
            decided_at=latest_d.decided_at if latest_d else None,
            decided_by_name=latest_d.decided_by.full_name if (latest_d and hasattr(latest_d, "decided_by") and latest_d.decided_by) else None,
            decision_remarks=getattr(latest_d, "reason", None) if latest_d else None,
        ))

    return results


@router.post("/{id}/decisions")
def decide_request(
    id: str,
    req_body: ApprovalDecisionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Unified Decision Endpoint:
    POST /api/v1/requests/{id}/decisions
    Enforces anti-self-approval, step order, role hierarchy, and executes state transitions inside one transaction.
    """
    if not current_user.active:
        raise HTTPException(status_code=403, detail="Inactive users cannot decide requests.")
    if current_user.must_change_password:
        raise HTTPException(status_code=403, detail="Password change required before performing operational actions.")

    # Serialize decisions on this request before reading its status, step count,
    # or decision history. Without the row lock, competing approvals can both
    # pass the open-request checks and race into decision/ledger writes.
    req_obj = db.query(Request).filter(
        or_(
            Request.id == int(id) if id.isdigit() else False,
            Request.request_no == id
        )
    ).with_for_update().first()
    if not req_obj:
        raise HTTPException(status_code=404, detail=f"Request '{id}' not found.")

    if req_obj.status not in ["PENDING", "PARTIALLY_APPROVED"]:
        raise HTTPException(
            status_code=400,
            detail=f"Request {req_obj.request_no} is already closed ({req_obj.status})."
        )

    # Lock the parent application as well so different workflow requests for
    # one application cannot race its lifecycle, stage, or incentive effects.
    # Keep the order Request -> Application for all decision transactions.
    app = db.query(Application).filter(Application.id == req_obj.application_id).with_for_update().first()
    if not app:
        raise HTTPException(status_code=404, detail="Associated application not found.")

    user_role = current_user.role_code

    # Section 2.B Authorization Rule & Exception:
    if req_obj.request_type == "REOPEN":
        # Narrowly scoped exception: ONLY Super Admin Raja can approve/reject REOPEN requests
        if user_role != "SUPER_ADMIN":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: Only Super Admin Raja can approve or reject reopening requests."
            )
    else:
        # Super Admin is strictly prohibited from approving routine operational requests
        if user_role == "SUPER_ADMIN":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: Super Admin is an executive role and cannot approve routine operational requests. Approval authority is strictly delegated to branch reviewers."
            )

    # Callers cannot approve
    if user_role == "CALLER":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Telecallers do not have approval permissions."
        )

    # Anti-Self-Approval Enforcement (Rule 5)
    if current_user.id in [req_obj.submitted_by_id, app.assigned_referrer_id, app.created_by_id]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Self-approval forbidden: Reviewers cannot approve or reject their own submissions or students."
        )

    # Branch boundary check (Super Admin has global branch scope for REOPEN)
    if user_role != "SUPER_ADMIN" and app.branch_id != current_user.home_branch_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Reviewer belongs to a different branch."
        )

    # Team Scope Verification (2.7)
    if user_role == "TEAM_LEADER":
        tl_lead = db.query(TeamLeadership).filter(
            TeamLeadership.user_id == current_user.id,
            TeamLeadership.team_id == app.team_id,
            TeamLeadership.leadership_role == "TEAM_LEADER",
            TeamLeadership.ended_at.is_(None)
        ).first()
        if not tl_lead:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: Team Leaders may only review requests within their assigned team."
            )

    elif user_role in ["MANAGER", "ASSISTANT_MANAGER"]:
        mgr_lead = db.query(TeamLeadership).filter(
            TeamLeadership.user_id == current_user.id,
            TeamLeadership.team_id == app.team_id,
            TeamLeadership.leadership_role.in_(["MANAGER", "ASSISTANT_MANAGER"]),
            TeamLeadership.ended_at.is_(None)
        ).first()
        if not mgr_lead:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: Managers may only review requests within their managed teams."
            )

    elif user_role == "BRANCH_ADMIN":
        admin_access = db.query(AdminTeamAccess).filter(
            AdminTeamAccess.admin_user_id == current_user.id,
            AdminTeamAccess.team_id == app.team_id,
            AdminTeamAccess.revoked_at.is_(None)
        ).first()
        if not admin_access:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: Branch Admin does not have access to this team."
            )

    # Determine Current Step & Verify Step Order
    approved_steps = db.query(RequestDecision).filter(
        RequestDecision.request_id == req_obj.id,
        RequestDecision.decision == "APPROVED"
    ).count()
    current_step = approved_steps + 1

    if current_step > req_obj.required_steps:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Step {current_step} is invalid: Request {req_obj.request_no} requires only {req_obj.required_steps} step(s)."
        )

    # Rule 2 / 2.4: Two steps must be decided by two different people
    prev_user_decision = db.query(RequestDecision).filter(
        RequestDecision.request_id == req_obj.id,
        RequestDecision.decided_by_id == current_user.id
    ).first()
    if prev_user_decision:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Same person cannot decide both steps of a multi-step request."
        )

    # Check if this is a final payment request
    is_final_payment = False
    if req_obj.request_type == "STAGE_UPDATE":
        stg_detail = db.query(StageUpdateDetail).filter(StageUpdateDetail.request_id == req_obj.id).first()
        if stg_detail:
            wf_stg = db.query(WorkflowStage).filter(WorkflowStage.id == stg_detail.target_stage_id).first()
            if wf_stg and wf_stg.is_final_payment:
                is_final_payment = True

    # 2.6: Manager's own referral must always be approved by authorized Branch Admin, never by TL or Manager
    referrer = db.query(User).filter(User.id == app.assigned_referrer_id).first()
    is_mgr_referral = (referrer and referrer.role_code in ["MANAGER", "ASSISTANT_MANAGER"])
    if is_mgr_referral:
        if user_role != "BRANCH_ADMIN":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: Manager's own referral must be approved by an authorized Branch Admin."
            )
    else:
        # Standard routing for Caller and TL submissions:
        # 2.1: New Application -> caller's team TL OR that team's Manager
        if req_obj.request_type == "NEW_APPLICATION":
            if user_role not in ["TEAM_LEADER", "MANAGER", "ASSISTANT_MANAGER"]:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Access denied: New applications can only be approved by the caller's team TL or Manager."
                )

        # 2.2: Normal stage update, change request, lifecycle change -> TL OR Manager of that team
        elif req_obj.request_type in ["CHANGE_REQUEST", "LIFECYCLE_CHANGE"] or (req_obj.request_type == "STAGE_UPDATE" and not is_final_payment):
            if user_role not in ["TEAM_LEADER", "MANAGER", "ASSISTANT_MANAGER"]:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Access denied: Routine updates and change requests can only be approved by the team TL or Manager."
                )

        # 2.3: Cancellation -> TL, Manager, OR authorized Branch Admin of that team
        elif req_obj.request_type == "CANCELLATION":
            if user_role not in ["TEAM_LEADER", "MANAGER", "ASSISTANT_MANAGER", "BRANCH_ADMIN"]:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Access denied: Cancellations can only be approved by TL, Manager, or authorized Branch Admin."
                )

        # 2.4 - 2.5: Final Payment
        elif is_final_payment:
            if req_obj.required_steps == 2:
                # 2.4: Caller's student: Step 1 TL or Branch Admin; Step 2 Manager or Branch Admin
                if current_step == 1:
                    if user_role not in ["TEAM_LEADER", "BRANCH_ADMIN"]:
                        raise HTTPException(
                            status_code=status.HTTP_403_FORBIDDEN,
                            detail="Access denied: Step 1 of final payment requires a Team Leader or authorized Branch Admin."
                        )
                elif current_step == 2:
                    if user_role not in ["MANAGER", "ASSISTANT_MANAGER", "BRANCH_ADMIN"]:
                        raise HTTPException(
                            status_code=status.HTTP_403_FORBIDDEN,
                            detail="Access denied: Step 2 of final payment requires a Manager or authorized Branch Admin."
                        )
            else:
                # 2.5: TL's own student: 1 step by Manager OR authorized Branch Admin
                if user_role not in ["MANAGER", "ASSISTANT_MANAGER", "BRANCH_ADMIN"]:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Access denied: TL's own student final payment requires a Manager or authorized Branch Admin."
                    )

    if req_obj.approval_policy_version and user_role not in req_obj.approval_policy_version.reviewer_roles:
        raise HTTPException(status_code=403, detail="This request's approval policy does not allow your role.")

    # Decision Validation (Rule 6: Rejection needs a reason)
    decision_val = req_body.decision.upper()
    if decision_val == "APPROVE":
        decision_val = "APPROVED"
    elif decision_val == "REJECT":
        decision_val = "REJECTED"
    if decision_val not in ["APPROVED", "REJECTED"]:
        raise HTTPException(status_code=400, detail="Decision must be APPROVED or REJECTED.")

    remarks = (req_body.remarks or "").strip()
    if decision_val == "REJECTED" and len(remarks) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A non-empty reason is mandatory when rejecting a request."
        )

    # Record Decision
    now = utc_now()
    decision_entry = RequestDecision(
        request_id=req_obj.id,
        step_no=current_step,
        acting_capacity=user_role,
        decided_by_id=current_user.id,
        decision=decision_val,
        reason=remarks if remarks else None,
        decided_at=now
    )
    db.add(decision_entry)
    db.flush()

    # Rejection handling
    if decision_val == "REJECTED":
        req_obj.status = "REJECTED"
        req_obj.closed_at = now
        if req_obj.request_type == "NEW_APPLICATION":
            app.review_status = "REJECTED"
        elif req_obj.request_type == "REOPEN":
            # Application remains cancelled
            app.lifecycle_status = "CANCELLED"
            db.add(AuditLog(
                actor_user_id=current_user.id,
                actor_role=user_role,
                branch_id=app.branch_id,
                action="APPLICATION_REOPEN_REJECTED",
                entity_type="APPLICATION",
                entity_id=str(app.id),
                request_id=req_obj.id,
                after_values={"reason": remarks, "decision": "REJECTED"}
            ))

        db.add(Notification(
            recipient_user_id=req_obj.submitted_by_id,
            notification_type="REQUEST_REJECTED",
            title=f"{req_obj.request_type} rejected",
            body=f"Your request {req_obj.request_no} for {app.app_no} was rejected: {remarks}",
            application_id=app.id,
            request_id=req_obj.id
        ))

        db.add(AuditLog(
            actor_user_id=current_user.id,
            actor_role=user_role,
            branch_id=app.branch_id,
            action="REQUEST_REJECTED",
            entity_type="REQUEST",
            entity_id=str(req_obj.id),
            request_id=req_obj.id,
            after_values={"decision": "REJECTED", "reason": remarks, "step": current_step}
        ))

        db.commit()
        return {
            "success": True,
            "decision": "REJECTED",
            "message": f"Request {req_obj.request_no} officially rejected.",
            "status": "REJECTED",
            "remarks": remarks
        }

    # Approval handling
    if current_step < req_obj.required_steps:
        # Step 1 approved in 2-step process (moves to PARTIALLY_APPROVED)
        req_obj.status = "PARTIALLY_APPROVED"

        mgr_lead = db.query(TeamLeadership).filter(
            TeamLeadership.team_id == app.team_id,
            TeamLeadership.leadership_role.in_(["MANAGER", "ASSISTANT_MANAGER"]),
            TeamLeadership.ended_at.is_(None)
        ).first()

        if mgr_lead and mgr_lead.user_id != current_user.id:
            db.add(Notification(
                recipient_user_id=mgr_lead.user_id,
                notification_type="STEP_2_READY",
                title="Step 2 Final Approval Required",
                body=f"Request {req_obj.request_no} for {app.app_no} passed Step 1. Awaiting your Step 2 approval.",
                application_id=app.id,
                request_id=req_obj.id
            ))

        db.add(AuditLog(
            actor_user_id=current_user.id,
            actor_role=user_role,
            branch_id=app.branch_id,
            action="REQUEST_PARTIALLY_APPROVED",
            entity_type="REQUEST",
            entity_id=str(req_obj.id),
            request_id=req_obj.id,
            after_values={"step": current_step, "decision": "APPROVED"}
        ))

        db.commit()
        return {
            "success": True,
            "decision": "APPROVED",
            "message": f"Step {current_step} approved for request {req_obj.request_no}. Awaiting Step 2 final approval.",
            "status": "PARTIALLY_APPROVED",
            "step": current_step
        }

    # Full Approval Reached
    req_obj.status = "APPROVED"
    req_obj.closed_at = now

    if req_obj.request_type == "NEW_APPLICATION":
        app.review_status = "APPROVED"

    elif req_obj.request_type == "STAGE_UPDATE":
        stg_detail = db.query(StageUpdateDetail).filter(StageUpdateDetail.request_id == req_obj.id).first()
        if stg_detail:
            existing_se = db.query(StageEvent).filter(
                StageEvent.application_id == app.id,
                StageEvent.stage_id == stg_detail.target_stage_id
            ).first()
            if not existing_se:
                stage_event = StageEvent(
                    application_id=app.id,
                    workflow_version_id=app.workflow_version_id,
                    stage_id=stg_detail.target_stage_id,
                    event_type="APPROVED",
                    request_id=req_obj.id,
                    actual_event_at=stg_detail.actual_event_at,
                    submitted_at=req_obj.created_at,
                    approved_at=now,
                    approved_by_id=current_user.id,
                    data_quality="OK"
                )
                db.add(stage_event)
            app.furthest_approved_stage_id = stg_detail.target_stage_id

            wf_stg = db.query(WorkflowStage).filter(WorkflowStage.id == stg_detail.target_stage_id).first()
            if wf_stg and wf_stg.is_final_payment:
                # Rule 16: Owner is assigned referrer at final approval; never changed
                final_owner_id = app.assigned_referrer_id

                # Section 2.C Policy Conflict Guard:
                # Do not automatically generate duplicate incentives for reopened applications.
                existing_ledger = db.query(IncentiveLedger).filter(
                    IncentiveLedger.application_id == app.id
                ).first()

                if existing_ledger:
                    # Isolated conflict resolution logic: existing ledger row preserved;
                    # duplicate suppressed pending case-by-case resolution by Super Admin Raja.
                    db.add(AuditLog(
                        actor_user_id=current_user.id,
                        actor_role=user_role,
                        branch_id=app.branch_id,
                        action="INCENTIVE_DUPLICATE_GUARD_ACTIVATED",
                        entity_type="APPLICATION",
                        entity_id=str(app.id),
                        request_id=req_obj.id,
                        after_values={
                            "application_id": app.id,
                            "existing_ledger_id": existing_ledger.id,
                            "existing_status": existing_ledger.status,
                            "message": "Reopened application final payment reached. Automatic duplicate incentive suppressed per governance conflict O4."
                        }
                    ))
                else:


                    today = now.date()
                    cap_record = db.query(IncentiveCap).filter(
                        IncentiveCap.college_id == app.college_id,
                        IncentiveCap.effective_from <= today,
                        or_(IncentiveCap.effective_to.is_(None), IncentiveCap.effective_to > today)
                    ).order_by(desc(IncentiveCap.effective_from)).first()
                    raja_max = cap_record.max_amount if cap_record else Decimal("10000.00")

                    rate_record = db.query(BranchIncentiveRate).filter(
                        BranchIncentiveRate.branch_id == app.branch_id,
                        BranchIncentiveRate.college_id == app.college_id,
                        BranchIncentiveRate.effective_from <= today,
                        or_(BranchIncentiveRate.effective_to.is_(None), BranchIncentiveRate.effective_to > today)
                    ).order_by(desc(BranchIncentiveRate.effective_from)).first()

                    if not rate_record:
                        # Rule 19: Not configured
                        ledger_entry = IncentiveLedger(
                                application_id=app.id,
                                owner_user_id=final_owner_id,
                                status="NOT_CONFIGURED",
                                amount=None,
                                rate_id=None,
                                cap_id=None,
                                branch_rate_amount=None,
                                cap_amount=None,
                                qualifying_request_id=req_obj.id,
                                qualified_at=now
                            )
                        db.add(ledger_entry)

                        # Notify team's Branch Admin, Manager, Super Admin (Rule 19)
                        # 1. Branch Admins with access to this team / branch
                        b_admins = db.query(User).filter(User.home_branch_id == app.branch_id, User.role_code == "BRANCH_ADMIN").all()
                        for ba in b_admins:
                            db.add(Notification(
                                recipient_user_id=ba.id,
                                notification_type="INCENTIVE_RATE_MISSING",
                                title="Incentive Rate Missing",
                                body=f"Admission approved for {app.app_no} but branch incentive rate for college {app.college_id} is not configured.",
                                application_id=app.id,
                                request_id=req_obj.id
                            ))
                        # 2. Team Manager
                        mgr_lead = db.query(TeamLeadership).filter(
                            TeamLeadership.team_id == app.team_id,
                            TeamLeadership.leadership_role.in_(["MANAGER", "ASSISTANT_MANAGER"]),
                            TeamLeadership.ended_at.is_(None)
                        ).first()
                        if mgr_lead:
                            db.add(Notification(
                                recipient_user_id=mgr_lead.user_id,
                                notification_type="INCENTIVE_RATE_MISSING",
                                title="Incentive Rate Missing",
                                body=f"Admission approved for {app.app_no} but branch incentive rate for college {app.college_id} is not configured.",
                                application_id=app.id,
                                request_id=req_obj.id
                            ))
                        # 3. Super Admins
                        super_admins = db.query(User).filter(User.role_code == "SUPER_ADMIN", User.active == True).all()
                        for sa in super_admins:
                            db.add(Notification(
                                recipient_user_id=sa.id,
                                notification_type="INCENTIVE_RATE_MISSING",
                                title="Incentive Rate Missing",
                                body=f"Admission approved for {app.app_no} but branch incentive rate for college {app.college_id} is not configured.",
                                application_id=app.id,
                                request_id=req_obj.id
                            ))
                    else:
                        branch_rate = rate_record.amount
                        earned_amount = min(branch_rate, raja_max)

                        ledger_entry = IncentiveLedger(
                            application_id=app.id,
                            owner_user_id=final_owner_id,
                            status="EARNED",
                            rate_id=rate_record.id,
                            cap_id=cap_record.id if cap_record else None,
                            branch_rate_amount=branch_rate,
                            cap_amount=raja_max,
                            amount=earned_amount,
                            qualifying_request_id=req_obj.id,
                            qualified_at=now
                        )
                        db.add(ledger_entry)

    elif req_obj.request_type == "CANCELLATION":
        app.lifecycle_status = "CANCELLED"

        earned_ledger = db.query(IncentiveLedger).filter(
            IncentiveLedger.application_id == app.id,
            IncentiveLedger.status == "EARNED"
        ).first()
        if earned_ledger:
            earned_ledger.status = "LOST"
            earned_ledger.lost_at = now
            earned_ledger.lost_by_request_id = req_obj.id

    elif req_obj.request_type == "CHANGE_REQUEST":
        ch_detail = db.query(ChangeRequestDetail).filter(ChangeRequestDetail.request_id == req_obj.id).first()
        if ch_detail:
            if ch_detail.change_type == "STUDENT_DETAILS":
                stu = db.query(Student).filter(Student.id == app.student_id).first()
                if stu:
                    for k, v in (ch_detail.new_values or {}).items():
                        if hasattr(stu, k):
                            setattr(stu, k, v)
            elif ch_detail.change_type == "COURSE_CHANGE":
                app.course_of_interest = ch_detail.new_values.get("course_of_interest") or ch_detail.new_values.get("course", app.course_of_interest)

    elif req_obj.request_type == "LIFECYCLE_CHANGE":
        lc_detail = db.query(LifecycleChangeDetail).filter(LifecycleChangeDetail.request_id == req_obj.id).first()
        if lc_detail:
            app.lifecycle_status = lc_detail.requested_status

    elif req_obj.request_type == "REOPEN":
        # Check Rule D1 again at approval time
        active_dup_query = db.query(Application).filter(
            Application.college_id == app.college_id,
            Application.id != app.id,
            Application.lifecycle_status != "CANCELLED",
            Application.review_status != "REJECTED"
        )
        if app.student:
            active_dup_query = active_dup_query.join(Application.student).filter(
                or_(
                    Application.student_id == app.student_id,
                    Student.phone == app.student.phone
                )
            )
        else:
            active_dup_query = active_dup_query.filter(Application.student_id == app.student_id)
        active_dup = active_dup_query.first()
        if active_dup:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot approve reopening: Conflicting active application ({active_dup.app_no}) exists for this student and college."
            )
        app.lifecycle_status = "ACTIVE"
        app.updated_at = now
        db.add(AuditLog(
            actor_user_id=current_user.id,
            actor_role=user_role,
            branch_id=app.branch_id,
            action="APPLICATION_REOPENED",
            entity_type="APPLICATION",
            entity_id=str(app.id),
            request_id=req_obj.id,
            after_values={"lifecycle_status": "ACTIVE", "reopened_by": "SUPER_ADMIN"}
        ))

    db.add(Notification(
        recipient_user_id=req_obj.submitted_by_id,
        notification_type="REQUEST_APPROVED",
        title=f"{req_obj.request_type} approved",
        body=f"Your request {req_obj.request_no} for {app.app_no} has been officially approved.",
        application_id=app.id,
        request_id=req_obj.id
    ))

    db.add(AuditLog(
        actor_user_id=current_user.id,
        actor_role=user_role,
        branch_id=app.branch_id,
        action="REQUEST_APPROVED",
        entity_type="REQUEST",
        entity_id=str(req_obj.id),
        request_id=req_obj.id,
        after_values={"status": "APPROVED", "step": current_step}
    ))

    db.commit()
    return {
        "success": True,
        "decision": "APPROVED",
        "message": f"Request {req_obj.request_no} officially approved.",
        "status": "APPROVED",
        "step": current_step
    }
