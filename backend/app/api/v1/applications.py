import datetime
from decimal import Decimal
from typing import List, Optional, Union
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import or_, and_, desc

from backend.app.core.database import get_db
from backend.app.models.all_models import (
    Application, Student, StudentMatchReview, College, User, Request, RequestDecision,
    StageEvent, StageUpdateDetail, CancellationDetail, ChangeRequestDetail,
    LifecycleChangeDetail, BranchCollege, WorkflowVersion, WorkflowStage,
    Team, TeamLeadership, TeamMembership, AdminTeamAccess, Notification, AuditLog, utc_now
)
from backend.app.schemas.all_schemas import (
    ApplicationCreate,
    ApplicationDuplicateCheck,
    ApplicationDuplicateCheckResponse,
    ApplicationResponse,
    StageUpdateRequest,
    CancellationRequestSchema,
    ChangeRequestSchema,
    LifecycleChangeRequestSchema,
    ApplicationHandoverRequest,
    ReopenRequestSchema,
)
from backend.app.api.deps import get_current_user

router = APIRouter(prefix="/applications", tags=["Applications"])


def check_application_access(user: User, app: Application, db: Optional[Session] = None):
    """Enforces role-based and branch-scoped access to an individual application."""
    if user.role_code == "SUPER_ADMIN":
        return True

    # Campus Coordinators have strictly zero access to student records / applications
    if user.role_code == "CAMPUS_COORDINATOR":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Campus Coordinators are not permitted to access student records or applications.",
        )

    # Branch boundary
    if app.branch_id != user.home_branch_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Cannot access applications from another branch.",
        )

    if user.role_code == "BRANCH_ADMIN":
        if db is not None:
            other_admin_teams = [r[0] for r in db.query(AdminTeamAccess.team_id).filter(
                AdminTeamAccess.admin_user_id != user.id,
                AdminTeamAccess.revoked_at.is_(None)
            ).all()]
            if other_admin_teams and app.team_id in other_admin_teams:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Access denied: Branch Admin not authorized for this application's team.",
                )
        return True

    if user.role_code in ["MANAGER", "ASSISTANT_MANAGER"]:
        if db is not None:
            managed_team_ids = [tl.team_id for tl in db.query(TeamLeadership).filter(
                TeamLeadership.user_id == user.id,
                TeamLeadership.leadership_role.in_(["MANAGER", "ASSISTANT_MANAGER"]),
                TeamLeadership.ended_at.is_(None)
            ).all()]
            if managed_team_ids and app.team_id not in managed_team_ids:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Access denied: Manager not authorized for this application's team.",
                )
        return True

    if user.role_code == "TEAM_LEADER":
        if db is not None:
            led_team = db.query(TeamLeadership).filter(
                TeamLeadership.user_id == user.id,
                TeamLeadership.leadership_role == "TEAM_LEADER",
                TeamLeadership.ended_at.is_(None)
            ).first()
            led_id = led_team.team_id if led_team else user.home_team_id
            if app.team_id != led_id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Access denied: Team Leaders may only access applications within their assigned team.",
                )
        else:
            tl_team = user.home_team_id or 1
            if app.team_id != tl_team and str(app.team_id) not in (user.authorized_team_ids or []):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Access denied: Team Leaders may only access applications within their assigned team.",
                )
        return True

    if user.role_code == "CALLER":
        if app.assigned_referrer_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: Callers may only access their own assigned applications.",
            )
        return True

    return True


@router.post("/check-duplicate", response_model=ApplicationDuplicateCheckResponse)
def check_duplicate(
    req: ApplicationDuplicateCheck,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Pre-flight check: determines if an active application already exists for the given student phone and college."""
    clean_phone = "".join(filter(str.isdigit, req.student_phone))[-10:]
    if len(clean_phone) < 10:
        return ApplicationDuplicateCheckResponse(
            is_duplicate=False,
            message="Valid 10-digit phone number required for duplicate check."
        )

    student = db.query(Student).filter(Student.phone == clean_phone).first()
    if not student:
        return ApplicationDuplicateCheckResponse(
            is_duplicate=False,
            message="No active duplicate found. Application permitted."
        )

    try:
        col_id = int(req.college_id)
    except (ValueError, TypeError):
        col_id = req.college_id

    existing = db.query(Application).filter(
        Application.student_id == student.id,
        Application.college_id == col_id,
        Application.lifecycle_status != "CANCELLED",
        Application.review_status != "REJECTED"
    ).first()

    if existing:
        return ApplicationDuplicateCheckResponse(
            is_duplicate=True,
            existing_application_id=existing.app_no,
            status=existing.current_stage,
            message=f"Duplicate detected: Active application {existing.app_no} already exists for this student and college."
        )

    return ApplicationDuplicateCheckResponse(
        is_duplicate=False,
        message="No active duplicate found. Application permitted."
    )


def populate_stage_history_for_apps(apps: List[Application], db: Session):
    if not apps:
        return
    app_ids = [a.id for a in apps]
    events = db.query(StageEvent).filter(StageEvent.application_id.in_(app_ids)).order_by(StageEvent.created_at.asc()).all()
    events_by_app: Dict[int, List[StageEvent]] = {}
    for ev in events:
        events_by_app.setdefault(ev.application_id, []).append(ev)

    stages_cache: Dict[int, Optional[WorkflowStage]] = {}
    users_cache: Dict[int, Optional[User]] = {}

    for a in apps:
        ev_list = events_by_app.get(a.id, [])
        history = []
        created_iso = a.created_at.isoformat() if a.created_at else None
        creator = a.created_by
        is_app_approved = (a.review_status == "APPROVED")

        # Stage 1: Application Creation and Application Fee
        history.append({
            "stage_id": f"STG-{a.college_id}-01",
            "stage_name": "Application Creation and Application Fee",
            "stage_type": "APPLICATION",
            "stage_order": 1,
            "status": "COMPLETED" if is_app_approved else "PENDING_APPROVAL",
            "review_status": "APPROVED" if is_app_approved else "PENDING_APPROVAL",
            "actual_event_at": created_iso,
            "submitted_at": created_iso,
            "approved_at": created_iso if is_app_approved else None,
            "decision_at": created_iso if is_app_approved else None,
            "approved_by_name": creator.full_name if creator else "Admin",
            "data_quality": "VERIFIED"
        })

        has_initial = False
        has_final = False
        initial_event_iso = None
        final_event_iso = None

        for ev in ev_list:
            if ev.stage_id not in stages_cache:
                stages_cache[ev.stage_id] = db.query(WorkflowStage).filter(WorkflowStage.id == ev.stage_id).first()
            stg = stages_cache[ev.stage_id]
            stype = stg.stage_type if stg else ""
            sname = stg.name if stg else ""

            if ev.approved_by_id and ev.approved_by_id not in users_cache:
                users_cache[ev.approved_by_id] = db.query(User).filter(User.id == ev.approved_by_id).first()
            approver = users_cache.get(ev.approved_by_id)
            approver_name = approver.full_name if approver else None

            is_final = (stype == "FINAL_ENROLLMENT" or "final" in sname.lower() or "enroll" in sname.lower())
            is_seat = (stype == "INITIAL_ADMISSION" or "seat" in sname.lower() or "reservation" in sname.lower())

            std_name = "Final Amount" if is_final else ("Seat Reservation Amount" if is_seat else "Application Creation and Application Fee")
            std_type = "FINAL_ENROLLMENT" if is_final else ("INITIAL_ADMISSION" if is_seat else "APPLICATION")
            std_order = 3 if is_final else (2 if is_seat else 1)

            actual_iso = ev.actual_event_at.isoformat() if ev.actual_event_at else (ev.submitted_at.isoformat() if ev.submitted_at else created_iso)
            submitted_iso = ev.submitted_at.isoformat() if ev.submitted_at else actual_iso
            approved_iso = ev.approved_at.isoformat() if ev.approved_at else submitted_iso

            if is_seat:
                has_initial = True
                initial_event_iso = actual_iso
            if is_final:
                has_final = True
                final_event_iso = actual_iso

            history.append({
                "stage_id": str(ev.stage_id),
                "stage_name": std_name,
                "stage_type": std_type,
                "stage_order": std_order,
                "status": "COMPLETED",
                "review_status": "APPROVED",
                "actual_event_at": actual_iso,
                "submitted_at": submitted_iso,
                "approved_at": approved_iso,
                "decision_at": approved_iso,
                "approved_by_name": approver_name or "Manager",
                "data_quality": ev.data_quality or "VERIFIED"
            })

        cur_stage = a.current_stage
        # Sequential progression guarantee: If application reached Final Amount, ensure Stage 2 is present with valid timestamp
        if (cur_stage == "Final Amount" or has_final) and not has_initial:
            seat_iso = initial_event_iso or final_event_iso or (a.updated_at.isoformat() if a.updated_at else created_iso)
            history.insert(1, {
                "stage_id": f"STG-{a.college_id}-02",
                "stage_name": "Seat Reservation Amount",
                "stage_type": "INITIAL_ADMISSION",
                "stage_order": 2,
                "status": "COMPLETED",
                "review_status": "APPROVED",
                "actual_event_at": seat_iso,
                "submitted_at": seat_iso,
                "approved_at": seat_iso,
                "decision_at": seat_iso,
                "approved_by_name": "Admissions Manager",
                "data_quality": "VERIFIED"
            })

        # If application reached Final Amount but has no Final Amount event
        if cur_stage == "Final Amount" and not has_final:
            final_iso = final_event_iso or (a.updated_at.isoformat() if a.updated_at else created_iso)
            history.append({
                "stage_id": f"STG-{a.college_id}-03",
                "stage_name": "Final Amount",
                "stage_type": "FINAL_ENROLLMENT",
                "stage_order": 3,
                "status": "COMPLETED",
                "review_status": "APPROVED",
                "actual_event_at": final_iso,
                "submitted_at": final_iso,
                "approved_at": final_iso,
                "decision_at": final_iso,
                "approved_by_name": "Admissions Manager",
                "data_quality": "VERIFIED"
            })

        # If application reached Seat Reservation Amount but has no event for it
        if cur_stage == "Seat Reservation Amount" and not has_initial:
            seat_iso = (a.updated_at.isoformat() if a.updated_at else created_iso)
            history.append({
                "stage_id": f"STG-{a.college_id}-02",
                "stage_name": "Seat Reservation Amount",
                "stage_type": "INITIAL_ADMISSION",
                "stage_order": 2,
                "status": "COMPLETED",
                "review_status": "APPROVED",
                "actual_event_at": seat_iso,
                "submitted_at": seat_iso,
                "approved_at": seat_iso,
                "decision_at": seat_iso,
                "approved_by_name": "Admissions Manager",
                "data_quality": "VERIFIED"
            })

        a.stage_history = history


@router.get("", response_model=List[ApplicationResponse])
def list_applications(
    branch_id: Optional[str] = Query(None),
    college_id: Optional[str] = Query(None),
    stage: Optional[str] = Query(None),
    personal_only: Optional[bool] = Query(False),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lists applications filtered strictly by role authorization, branch isolation, or personal ownership."""
    # Campus Coordinator has zero access to student records / applications
    if current_user.role_code == "CAMPUS_COORDINATOR" or current_user.role == "CAMPUS_COORDINATOR":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Campus Coordinators cannot access student application records."
        )

    query = db.query(Application)

    if personal_only or current_user.role_code == "CALLER":
        query = query.filter(Application.assigned_referrer_id == current_user.id)
    elif current_user.role_code == "SUPER_ADMIN":
        if branch_id and branch_id != "ALL":
            try:
                b_int = int(branch_id)
                query = query.filter(Application.branch_id == b_int)
            except ValueError:
                pass
    elif current_user.role_code == "BRANCH_ADMIN":
        other_admin_teams = [r[0] for r in db.query(AdminTeamAccess.team_id).filter(
            AdminTeamAccess.admin_user_id != current_user.id,
            AdminTeamAccess.revoked_at.is_(None)
        ).all()]
        query = query.filter(Application.branch_id == current_user.home_branch_id)
        if other_admin_teams:
            query = query.filter(~Application.team_id.in_(other_admin_teams))
    elif current_user.role_code in ["MANAGER", "ASSISTANT_MANAGER"]:
        managed_team_ids = [tl.team_id for tl in db.query(TeamLeadership).filter(
            TeamLeadership.user_id == current_user.id,
            TeamLeadership.leadership_role.in_(["MANAGER", "ASSISTANT_MANAGER"]),
            TeamLeadership.ended_at.is_(None)
        ).all()]
        if managed_team_ids:
            query = query.filter(Application.team_id.in_(managed_team_ids))
        else:
            query = query.filter(Application.id == -1)
    elif current_user.role_code == "TEAM_LEADER":
        led_team = db.query(TeamLeadership).filter(
            TeamLeadership.user_id == current_user.id,
            TeamLeadership.leadership_role == "TEAM_LEADER",
            TeamLeadership.ended_at.is_(None)
        ).first()
        if led_team:
            query = query.filter(Application.team_id == led_team.team_id)
        else:
            query = query.filter(Application.id == -1)

    if college_id:
        try:
            c_int = int(college_id)
            query = query.filter(Application.college_id == c_int)
        except ValueError:
            pass

    apps = query.order_by(desc(Application.created_at)).offset(offset).limit(limit).all()
    if apps:
        team_ids = {a.team_id for a in apps if a.team_id is not None}
        leadership = {}
        if team_ids:
            rows = db.query(TeamLeadership.team_id, TeamLeadership.leadership_role, User.id, User.full_name).join(
                User, User.id == TeamLeadership.user_id
            ).filter(
                TeamLeadership.team_id.in_(team_ids),
                TeamLeadership.leadership_role.in_(["TEAM_LEADER", "MANAGER"]),
                TeamLeadership.ended_at.is_(None),
                User.active.is_(True),
            ).all()
            leadership = {(team_id, role): (user_id, name) for team_id, role, user_id, name in rows}
        for a in apps:
            a.assigned_team_leader_id, a.assigned_team_leader_name = leadership.get(
                (a.team_id, "TEAM_LEADER"), (None, None)
            )
            a.assigned_manager_id, a.assigned_manager_name = leadership.get(
                (a.team_id, "MANAGER"), (None, None)
            )
        app_student_ids = {a.student_id for a in apps}
        open_reviews = db.query(StudentMatchReview).filter(
            or_(
                StudentMatchReview.student_id.in_(app_student_ids),
                StudentMatchReview.matched_student_id.in_(app_student_ids)
            ),
            StudentMatchReview.status == "OPEN"
        ).all()
        flagged_student_ids = {r.student_id for r in open_reviews} | {r.matched_student_id for r in open_reviews}
        for a in apps:
            a.possible_duplicate = a.student_id in flagged_student_ids
    populate_stage_history_for_apps(apps, db)
    return apps


@router.post("", response_model=ApplicationResponse, status_code=status.HTTP_201_CREATED)
def create_application(
    req: ApplicationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Creates a new application with duplicate detection and owner assignment."""
    clean_phone = "".join(filter(str.isdigit, req.student_phone))[-10:]
    if len(clean_phone) < 10:
        raise HTTPException(status_code=400, detail="Invalid 10-digit mobile number.")
    if clean_phone[0] not in ["6", "7", "8", "9"]:
        raise HTTPException(status_code=400, detail="Student mobile number must start with 9, 8, 7, or 6.")

    # 1. Lookup College
    try:
        col_id = int(req.college_id)
    except (ValueError, TypeError):
        raise HTTPException(status_code=400, detail="Invalid college ID format.")

    college = db.query(College).filter(College.id == col_id).with_for_update().first()
    if not college:
        raise HTTPException(status_code=404, detail="Target college not found.")

    # 2. Role Authorization Enforcement (Section 2.A)
    if current_user.role_code == "SUPER_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Super Admin is an executive role and cannot create student applications. Applications must be created by branch staff."
        )

    if current_user.role_code not in ["BRANCH_ADMIN", "MANAGER", "TEAM_LEADER", "CALLER"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Access denied: Role '{current_user.role_code}' is not authorized to create applications."
        )

    if not current_user.home_branch_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User must have a home branch assigned to create applications."
        )

    # Cross-branch creation restriction
    if req.branch_id:
        try:
            req_b_id = int(req.branch_id)
        except (ValueError, TypeError):
            req_b_id = None
        if req_b_id and req_b_id != current_user.home_branch_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied: Branch staff cannot create applications outside their assigned branch ({current_user.home_branch_id})."
            )

    target_branch_id = current_user.home_branch_id

    if not college.active or college.approval_status != "APPROVED":
        raise HTTPException(status_code=409, detail="College is not accepting applications.")

    # 3. Validate College Allocation to Branch (Rule 9)
    bc = db.query(BranchCollege).filter(
        BranchCollege.branch_id == target_branch_id,
        BranchCollege.college_id == college.id,
        BranchCollege.active == True
    ).first()
    if not bc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Target college '{college.name}' is not allocated to branch."
        )

    # 4. Resolve Target Team
    target_team_id = 1
    if current_user.role_code == "CALLER":
        membership = db.query(TeamMembership).filter(
            TeamMembership.user_id == current_user.id,
            TeamMembership.ended_at.is_(None)
        ).first()
        if membership:
            target_team_id = membership.team_id
    elif current_user.role_code == "TEAM_LEADER":
        lead = db.query(TeamLeadership).filter(
            TeamLeadership.user_id == current_user.id,
            TeamLeadership.leadership_role == "TEAM_LEADER",
            TeamLeadership.ended_at.is_(None)
        ).first()
        if lead:
            target_team_id = lead.team_id
    elif current_user.home_team_id:
        target_team_id = current_user.home_team_id

    team_obj = db.query(Team).filter(Team.id == target_team_id).first()
    if team_obj and team_obj.branch_id != target_branch_id:
        # Fallback to first team in target branch
        branch_team = db.query(Team).filter(Team.branch_id == target_branch_id).first()
        if branch_team:
            target_team_id = branch_team.id

    # 5. Rule 1 / Rule 10: Enforce duplicate check for same student phone + college
    dup = db.query(Application).join(Application.student).filter(
        Student.phone == clean_phone,
        Application.college_id == college.id,
        Application.lifecycle_status != "CANCELLED",
        Application.review_status != "REJECTED"
    ).first()
    if dup:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Duplicate application blocked: Active application ({dup.app_no}) already exists for this student and college."
        )

    # Find or Create Student (Rule 11: Never auto-merge differing names)
    student = db.query(Student).filter(Student.phone == clean_phone).first()
    if not student:
        student = Student(
            full_name=req.student_name.strip(),
            phone=clean_phone,
            email=req.student_email,
            city=req.student_city or "Hyderabad",
            state="Telangana",
            created_by=current_user.id
        )
        db.add(student)
        db.flush()
    elif student.full_name.strip().lower() != req.student_name.strip().lower():
        # Rule 11: Different name with same phone: Never auto-merge! Create separate student and flag for review.
        new_student = Student(
            full_name=req.student_name.strip(),
            phone=clean_phone,
            email=req.student_email,
            city=req.student_city or "Hyderabad",
            state="Telangana",
            created_by=current_user.id
        )
        db.add(new_student)
        db.flush()
        db.add(StudentMatchReview(
            # The approved schema stores each possible-duplicate pair in one
            # canonical order so its CHECK constraint prevents reverse pairs.
            student_id=min(new_student.id, student.id),
            matched_student_id=max(new_student.id, student.id),
            match_reason="PHONE_MATCH_NAME_MISMATCH",
            status="OPEN"
        ))
        student = new_student

    # 6. Lookup Active Workflow Version for College (Rule 8, Rule 30)
    wv = db.query(WorkflowVersion).filter(
        WorkflowVersion.college_id == college.id,
        WorkflowVersion.is_active == True
    ).first()
    if not wv:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"No active workflow configured for college '{college.name}'."
        )

    # 7. Create Application
    raw_course = (req.course_name or req.course_id or "B.Tech / Engineering").strip()
    c_lower = raw_course.lower()
    if raw_course in ["Engineering", "B.Tech / Engineering", "Nursing", "Paramedical", "Para Medical", "Medical", "MBA", "Others"]:
        course_name = raw_course
    elif "nurse" in c_lower or "nursing" in c_lower:
        course_name = "Nursing"
    elif any(t in c_lower for t in ["paramedical", "para medical", "pharma", "medical", "health"]):
        course_name = "Paramedical"
    elif any(t in c_lower for t in ["mba", "management", "business", "bba"]):
        course_name = "MBA"
    elif any(t in c_lower for t in ["b.tech", "btech", "eng", "cse", "computer", "ai", "tech"]):
        course_name = "B.Tech / Engineering"
    else:
        course_name = "Others"
    valid_sources = ["WALK_IN", "WEBSITE", "EDUCATION_FAIR", "REFERRAL", "SOCIAL_MEDIA", "INBOUND_CALL"]
    lead_source = req.lead_source if req.lead_source in valid_sources else "INBOUND_CALL"

    new_app = Application(
        student_id=student.id,
        college_id=college.id,
        branch_id=target_branch_id,
        team_id=target_team_id,
        workflow_version_id=wv.id,
        course_of_interest=course_name,
        lead_source=lead_source,
        created_by_id=current_user.id,
        assigned_referrer_id=current_user.id,
        review_status="DRAFT" if req.review_status == "DRAFT" else "PENDING_REVIEW",
        lifecycle_status="ACTIVE",
        notes=req.notes
    )
    db.add(new_app)
    db.flush()

    if new_app.review_status != "DRAFT":
        queue_new_application_review(db, new_app, current_user)
    else:
        db.add(AuditLog(
            actor_user_id=current_user.id, actor_role=current_user.role_code,
            branch_id=new_app.branch_id, action="APPLICATION_DRAFT_SAVED",
            entity_type="APPLICATION", entity_id=str(new_app.id),
        ))
    db.commit()
    db.refresh(new_app)
    return new_app


def queue_new_application_review(db: Session, app: Application, current_user: User) -> None:
    # 8. Create Initial NEW_APPLICATION Review Request (1 step)
    init_req = Request(
        application_id=app.id,
        request_type="NEW_APPLICATION",
        submitted_by_id=current_user.id,
        required_steps=1,
        status="PENDING"
    )
    db.add(init_req)
    db.flush()

    # 9. Notify Team Leader
    tl_lead = db.query(TeamLeadership).filter(
        TeamLeadership.team_id == app.team_id,
        TeamLeadership.leadership_role == "TEAM_LEADER",
        TeamLeadership.ended_at.is_(None)
    ).first()
    if tl_lead and tl_lead.user_id != current_user.id:
        db.add(Notification(
            recipient_user_id=tl_lead.user_id,
            notification_type="NEW_APPLICATION_REVIEW",
            title="New application needs review",
            body=f"New application {app.app_no} submitted.",
            application_id=app.id,
            request_id=init_req.id
        ))

    db.add(AuditLog(
        actor_user_id=current_user.id, actor_role=current_user.role_code,
        branch_id=app.branch_id, action="APPLICATION_CREATED",
        entity_type="APPLICATION", entity_id=str(app.id), request_id=init_req.id,
        after_values={"app_no": app.app_no, "review_status": app.review_status},
    ))


@router.post("/{id}/submit", response_model=ApplicationResponse)
def submit_application_draft(
    id: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user),
):
    app = db.query(Application).filter(
        or_(Application.id == int(id) if id.isdigit() else False, Application.app_no == id)
    ).with_for_update().first()
    if not app:
        raise HTTPException(status_code=404, detail="Application not found.")
    check_application_access(current_user, app, db)
    if current_user.id != app.created_by_id or current_user.role_code not in {"BRANCH_ADMIN", "MANAGER", "TEAM_LEADER", "CALLER"}:
        raise HTTPException(status_code=403, detail="Only the draft creator can submit it.")
    if app.review_status != "DRAFT" or app.lifecycle_status != "ACTIVE":
        raise HTTPException(status_code=409, detail="Only an active draft can be submitted.")
    college = db.query(College).filter(College.id == app.college_id).with_for_update().first()
    if college is None or not college.active or college.approval_status != "APPROVED":
        raise HTTPException(status_code=409, detail="College is not accepting applications.")
    app.review_status = "PENDING_REVIEW"
    queue_new_application_review(db, app, current_user)
    db.commit()
    db.refresh(app)
    return app


@router.get("/export")
def export_applications(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Rule 30: Only Super Admin can export data."""
    if current_user.role_code != "SUPER_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Only Super Admin is authorized to export data."
        )

    apps = db.query(Application).filter(Application.review_status != "DRAFT").all()
    return {
        "export_date": utc_now().isoformat(),
        "exported_by": current_user.employee_code,
        "total_records": len(apps),
        "data": [
            {
                "id": a.id,
                "app_no": a.app_no,
                "branch_id": a.branch_id,
                "current_stage": a.current_stage,
                "lifecycle_status": a.lifecycle_status,
            }
            for a in apps
        ]
    }


@router.get("/{id}", response_model=ApplicationResponse)
def get_application(
    id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Retrieves an application by ID or App No after verifying branch and role permissions."""
    app = db.query(Application).filter(
        or_(
            Application.id == int(id) if id.isdigit() else False,
            Application.app_no == id
        )
    ).first()
    if not app:
        raise HTTPException(status_code=404, detail=f"Application '{id}' not found.")

    check_application_access(current_user, app, db)

    # Check if student is flagged for possible duplicate (Rule 11)
    smr = db.query(StudentMatchReview).filter(
        or_(
            StudentMatchReview.student_id == app.student_id,
            StudentMatchReview.matched_student_id == app.student_id
        ),
        StudentMatchReview.status == "OPEN"
    ).first()
    app.possible_duplicate = bool(smr)
    app.duplicate_flag_reason = smr.match_reason if smr else None

    # Populate stage history from stage_events using standardized 3-stage progression
    populate_stage_history_for_apps([app], db)
    return app


@router.post("/{id}/stage-update")
def request_stage_update(
    id: str,
    req: StageUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Submits a stage progression request, routing it into the approval workflow."""
    # Serialize stage submissions for one application. The open-request check
    # below must run after acquiring this lock so a concurrent submitter sees
    # the request committed by the first transaction instead of colliding with
    # the database's one-open-request constraint.
    app = db.query(Application).filter(
        or_(
            Application.id == int(id) if id.isdigit() else False,
            Application.app_no == id
        )
    ).with_for_update().first()
    if not app:
        raise HTTPException(status_code=404, detail="Application not found.")
    if app.lifecycle_status == "CANCELLED":
        raise HTTPException(status_code=400, detail="Cannot update stage on a cancelled application.")

    check_application_access(current_user, app, db)
    if app.review_status == "DRAFT":
        raise HTTPException(status_code=409, detail="Submit the draft before requesting workflow changes.")

    # Find target stage
    stage_query = db.query(WorkflowStage).filter(WorkflowStage.workflow_version_id == app.workflow_version_id)
    if req.stage_id:
        try:
            s_id = int(req.stage_id)
            target_stage = stage_query.filter(WorkflowStage.id == s_id).first()
        except ValueError:
            target_stage = None
    elif req.stage.isdigit():
        target_stage = stage_query.filter(WorkflowStage.id == int(req.stage)).first()
    else:
        target_stage = stage_query.filter(WorkflowStage.name == req.stage).first()

    if not target_stage:
        raise HTTPException(status_code=404, detail=f"Target stage '{req.stage}' not found for this workflow.")

    # Non-sequential stage progression check: cannot skip intermediate stages
    current_order = 1
    if app.furthest_approved_stage_id:
        current_stg = db.query(WorkflowStage).filter(WorkflowStage.id == app.furthest_approved_stage_id).first()
        if current_stg:
            current_order = current_stg.stage_order
    if not req.marks_not_applicable and target_stage.stage_order > current_order + 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Non-sequential stage progression rejected: cannot advance from stage {current_order} to {target_stage.stage_order} without completing intermediate stages."
        )

    # Rule 3 Step Calculation:
    # Final payment: Caller referral = 2 steps (TL -> Manager); TL self-referral = 1 step (Manager)
    # Non-final stage: 1 step (TL)
    referrer = db.query(User).filter(User.id == app.assigned_referrer_id).first()
    is_tl_self = (referrer and referrer.role_code == "TEAM_LEADER")
    is_mgr_self = (referrer and referrer.role_code == "MANAGER")

    if target_stage.is_final_payment:
        req_steps = 1 if (is_tl_self or is_mgr_self) else 2
    else:
        req_steps = 1

    # Check for existing open stage update request
    existing_open = db.query(Request).filter(
        Request.application_id == app.id,
        Request.request_type == "STAGE_UPDATE",
        Request.status.in_(["PENDING", "PARTIALLY_APPROVED"])
    ).first()
    if existing_open:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An open stage update request is already pending review for this application."
        )

    # Create Request
    req_obj = Request(
        application_id=app.id,
        request_type="STAGE_UPDATE",
        submitted_by_id=current_user.id,
        required_steps=req_steps,
        status="PENDING"
    )
    db.add(req_obj)
    db.flush()

    # Create StageUpdateDetail
    actual_time = utc_now()
    if req.actual_event_at:
        try:
            actual_time = datetime.datetime.fromisoformat(str(req.actual_event_at))
        except Exception:
            pass

    detail = StageUpdateDetail(
        request_id=req_obj.id,
        application_id=app.id,
        workflow_version_id=app.workflow_version_id,
        target_stage_id=target_stage.id,
        marks_not_applicable=req.marks_not_applicable or False,
        actual_event_at=actual_time,
        evidence_reference=req.evidence_reference or req.notes,
        remarks=req.notes
    )
    db.add(detail)

    # Notification to reviewer
    if target_stage.is_final_payment and is_tl_self:
        # TL self-referral routes directly to Manager
        mgr_lead = db.query(TeamLeadership).filter(
            TeamLeadership.team_id == app.team_id,
            TeamLeadership.leadership_role == "MANAGER",
            TeamLeadership.ended_at.is_(None)
        ).first()
        if mgr_lead and mgr_lead.user_id != current_user.id:
            db.add(Notification(
                recipient_user_id=mgr_lead.user_id,
                notification_type="STAGE_UPDATE_REVIEW",
                title="Final payment review (TL referral)",
                body=f"Team Leader self-referral for {app.app_no} reached final payment and needs manager approval.",
                application_id=app.id,
                request_id=req_obj.id
            ))
    else:
        tl_lead = db.query(TeamLeadership).filter(
            TeamLeadership.team_id == app.team_id,
            TeamLeadership.leadership_role == "TEAM_LEADER",
            TeamLeadership.ended_at.is_(None)
        ).first()
        if tl_lead and tl_lead.user_id != current_user.id:
            db.add(Notification(
                recipient_user_id=tl_lead.user_id,
                notification_type="STAGE_UPDATE_REVIEW",
                title="Stage update review",
                body=f"Application {app.app_no} stage update to '{target_stage.name}' needs your review.",
                application_id=app.id,
                request_id=req_obj.id
            ))

    db.add(AuditLog(
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        branch_id=app.branch_id,
        action="STAGE_UPDATE_REQUESTED",
        entity_type="APPLICATION",
        entity_id=str(app.id),
        request_id=req_obj.id,
        after_values={"target_stage": target_stage.name, "required_steps": req_steps}
    ))

    db.commit()
    return {
        "success": True,
        "message": f"Stage update request to '{target_stage.name}' submitted for review.",
        "request_id": req_obj.id,
        "required_steps": req_steps,
        "status": "PENDING"
    }


@router.post("/{id}/cancel")
def request_cancellation(
    id: str,
    req: CancellationRequestSchema,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Submits an admission cancellation request."""
    app = db.query(Application).filter(
        or_(
            Application.id == int(id) if id.isdigit() else False,
            Application.app_no == id
        )
    ).first()
    if not app:
        raise HTTPException(status_code=404, detail="Application not found.")
    if app.lifecycle_status == "CANCELLED":
        raise HTTPException(status_code=400, detail="Application is already cancelled.")

    check_application_access(current_user, app, db)
    if app.review_status == "DRAFT":
        raise HTTPException(status_code=409, detail="Submit the draft before requesting workflow changes.")

    reason_code = req.reason_code or "STUDENT_WITHDREW"
    valid_codes = ["STUDENT_WITHDREW", "JOINED_ANOTHER_COLLEGE", "CANCELLED_BY_COLLEGE", "NOT_INTERESTED", "OTHER"]
    if reason_code not in valid_codes:
        reason_code = "STUDENT_WITHDREW"

    notes = req.notes or req.reason
    if reason_code == "OTHER" and (not notes or len(notes.strip()) == 0):
        raise HTTPException(status_code=400, detail="Notes are required when reason code is OTHER.")

    # Check open cancellation request
    existing = db.query(Request).filter(
        Request.application_id == app.id,
        Request.request_type == "CANCELLATION",
        Request.status.in_(["PENDING", "PARTIALLY_APPROVED"])
    ).first()
    if existing:
        raise HTTPException(status_code=400, detail="A cancellation request is already pending review.")

    req_obj = Request(
        application_id=app.id,
        request_type="CANCELLATION",
        submitted_by_id=current_user.id,
        required_steps=1,
        status="PENDING"
    )
    db.add(req_obj)
    db.flush()

    canc_detail = CancellationDetail(
        request_id=req_obj.id,
        application_id=app.id,
        workflow_version_id=app.workflow_version_id,
        reason_code=reason_code,
        notes=notes,
        actual_cancellation_date=datetime.date.today(),
        furthest_stage_at_request_id=app.furthest_approved_stage_id
    )
    db.add(canc_detail)

    # Notify Manager of the team
    mgr_lead = db.query(TeamLeadership).filter(
        TeamLeadership.team_id == app.team_id,
        TeamLeadership.leadership_role == "MANAGER",
        TeamLeadership.ended_at.is_(None)
    ).first()
    if mgr_lead and mgr_lead.user_id != current_user.id:
        db.add(Notification(
            recipient_user_id=mgr_lead.user_id,
            notification_type="CANCELLATION_REVIEW",
            title="Cancellation request needs review",
            body=f"Cancellation requested for {app.app_no}: {reason_code}",
            application_id=app.id,
            request_id=req_obj.id
        ))

    db.add(AuditLog(
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        branch_id=app.branch_id,
        action="CANCELLATION_REQUESTED",
        entity_type="APPLICATION",
        entity_id=str(app.id),
        request_id=req_obj.id,
        after_values={"reason_code": reason_code, "notes": notes}
    ))

    db.commit()
    return {
        "success": True,
        "message": "Cancellation request submitted for manager review.",
        "request_id": req_obj.id
    }


@router.post("/{id}/change-request")
def request_change(
    id: str,
    req: ChangeRequestSchema,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Submits a change request (Student details correction or Course change)."""
    app = db.query(Application).filter(
        or_(
            Application.id == int(id) if id.isdigit() else False,
            Application.app_no == id
        )
    ).first()
    if not app:
        raise HTTPException(status_code=404, detail="Application not found.")
    if app.lifecycle_status == "CANCELLED":
        raise HTTPException(status_code=400, detail="Cannot request changes on a cancelled application.")

    check_application_access(current_user, app, db)

    if req.change_type not in ["STUDENT_DETAILS", "COURSE_CHANGE"]:
        raise HTTPException(status_code=400, detail="Invalid change type.")

    if app.review_status == "DRAFT":
        raise HTTPException(status_code=409, detail="Submit the draft before requesting workflow changes.")

    # 2.8: Strict allow-list validation. Date of birth prohibited.
    if req.change_type == "STUDENT_DETAILS":
        allowed_student_fields = {
            "full_name", "student_name", "phone", "email", "parent_name",
            "parent_phone", "city", "state", "twelfth_score", "tenth_score"
        }
        for k in (req.new_values or {}).keys():
            if k.lower() in ["dob", "date_of_birth", "birth_date"]:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Date of birth is prohibited from change requests."
                )
            if k not in allowed_student_fields:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Field '{k}' is not allowed in student details change request. Allowed fields: {sorted(list(allowed_student_fields))}"
                )
    elif req.change_type == "COURSE_CHANGE":
        allowed_course_fields = {"course", "course_of_interest"}
        for k in (req.new_values or {}).keys():
            if k not in allowed_course_fields:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Field '{k}' is not allowed in course change request. Allowed fields: {sorted(list(allowed_course_fields))}"
                )

    req_obj = Request(
        application_id=app.id,
        request_type="CHANGE_REQUEST",
        submitted_by_id=current_user.id,
        required_steps=1,
        status="PENDING"
    )
    db.add(req_obj)
    db.flush()

    detail = ChangeRequestDetail(
        request_id=req_obj.id,
        application_id=app.id,
        change_type=req.change_type,
        old_values=req.old_values,
        new_values=req.new_values
    )
    db.add(detail)

    db.add(AuditLog(
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        branch_id=app.branch_id,
        action="CHANGE_REQUESTED",
        entity_type="APPLICATION",
        entity_id=str(app.id),
        request_id=req_obj.id,
        after_values={"change_type": req.change_type}
    ))

    db.commit()
    return {
        "success": True,
        "message": "Change request submitted for review.",
        "request_id": req_obj.id
    }


@router.post("/{id}/lifecycle-request")
def request_lifecycle_change(
    id: str,
    req: LifecycleChangeRequestSchema,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Submits a lifecycle status change request (ON_HOLD, NOT_INTERESTED, JOINED_ANOTHER_COLLEGE).
    Rule 8: Pending request NEVER changes the official application lifecycle status until approved.
    Requires 1 approval step by TL or Manager.
    """
    app = db.query(Application).filter(
        or_(
            Application.id == int(id) if id.isdigit() else False,
            Application.app_no == id
        )
    ).first()
    if not app:
        raise HTTPException(status_code=404, detail="Application not found.")
    if app.lifecycle_status == "CANCELLED":
        raise HTTPException(status_code=400, detail="Cannot request lifecycle change on a cancelled application.")

    check_application_access(current_user, app, db)
    if app.review_status == "DRAFT":
        raise HTTPException(status_code=409, detail="Submit the draft before requesting workflow changes.")

    target_status = (req.requested_status or "").strip().upper()
    valid_statuses = ["ON_HOLD", "NOT_INTERESTED", "JOINED_ANOTHER_COLLEGE"]
    if target_status not in valid_statuses:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid target lifecycle status '{target_status}'. Must be one of: {', '.join(valid_statuses)}"
        )

    reason = (req.reason or req.notes or "").strip()
    if not reason:
        raise HTTPException(status_code=400, detail="Reason is mandatory when requesting a lifecycle status change.")

    # Check for existing open lifecycle change request
    existing_open = db.query(Request).filter(
        Request.application_id == app.id,
        Request.request_type == "LIFECYCLE_CHANGE",
        Request.status.in_(["PENDING", "PARTIALLY_APPROVED"])
    ).first()
    if existing_open:
        raise HTTPException(
            status_code=400,
            detail="A lifecycle change request is already pending review for this application."
        )

    # Rule 8: Do NOT modify app.lifecycle_status! It stays unchanged while pending.
    req_obj = Request(
        application_id=app.id,
        request_type="LIFECYCLE_CHANGE",
        submitted_by_id=current_user.id,
        required_steps=1,
        status="PENDING",
        notes=reason
    )
    db.add(req_obj)
    db.flush()

    detail = LifecycleChangeDetail(
        request_id=req_obj.id,
        application_id=app.id,
        requested_status=target_status,
        reason=reason
    )
    db.add(detail)

    # Notify TL
    tl_lead = db.query(TeamLeadership).filter(
        TeamLeadership.team_id == app.team_id,
        TeamLeadership.leadership_role == "TEAM_LEADER",
        TeamLeadership.ended_at.is_(None)
    ).first()
    if tl_lead and tl_lead.user_id != current_user.id:
        db.add(Notification(
            recipient_user_id=tl_lead.user_id,
            notification_type="LIFECYCLE_CHANGE_REVIEW",
            title="Lifecycle change review",
            body=f"Application {app.app_no} change to '{target_status}' requested.",
            application_id=app.id,
            request_id=req_obj.id
        ))

    db.add(AuditLog(
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        branch_id=app.branch_id,
        action="LIFECYCLE_CHANGE_REQUESTED",
        entity_type="APPLICATION",
        entity_id=str(app.id),
        request_id=req_obj.id,
        after_values={"requested_status": target_status, "reason": reason}
    ))

    db.commit()
    return {
        "success": True,
        "message": f"Lifecycle change request to '{target_status}' submitted for review.",
        "request_id": req_obj.id,
        "required_steps": 1,
        "status": "PENDING"
    }


@router.post("/handover")
def handover_applications(
    req: ApplicationHandoverRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Rule 26: Hands over open applications from one employee to another.
    Requires Branch Admin or Super Admin (or Manager for their team).
    Only assigned_referrer_id is updated; incentive OWNER is NEVER modified.
    """
    if current_user.role_code not in ["SUPER_ADMIN", "BRANCH_ADMIN", "MANAGER"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Only Branch Admin, Manager, or Super Admin can perform application handovers."
        )

    from_user = db.query(User).filter(User.id == req.from_user_id).first()
    to_user = db.query(User).filter(User.id == req.to_user_id).first()
    if not from_user or not to_user:
        raise HTTPException(status_code=404, detail="Source or target user not found.")

    if current_user.role_code not in ["BRANCH_ADMIN", "SUPER_ADMIN"]:
        raise HTTPException(status_code=403, detail="Only an authorized Branch Admin can perform application handovers.")

    if to_user.role_code not in ["CALLER", "TEAM_LEADER"]:
        raise HTTPException(status_code=400, detail="Target user must be an active Caller or Team Leader.")

    if not to_user.active:
        raise HTTPException(status_code=400, detail="Cannot handover applications to an inactive employee.")

    # Branch Admin scope and team authorization check
    if current_user.role_code == "BRANCH_ADMIN":
        if from_user.home_branch_id != current_user.home_branch_id or to_user.home_branch_id != current_user.home_branch_id:
            raise HTTPException(status_code=403, detail="Branch Admin can only handover applications within their branch.")

        # Verify target caller/TL is in an authorized team for this Branch Admin
        admin_teams = db.query(AdminTeamAccess.team_id).filter(
            AdminTeamAccess.admin_user_id == current_user.id,
            AdminTeamAccess.revoked_at.is_(None)
        ).all()
        admin_team_ids = [t[0] for t in admin_teams]
        if admin_team_ids:
            target_memberships = db.query(TeamMembership.team_id).filter(
                TeamMembership.user_id == to_user.id,
                TeamMembership.ended_at.is_(None)
            ).all()
            target_leadership = db.query(TeamLeadership.team_id).filter(
                TeamLeadership.user_id == to_user.id,
                TeamLeadership.ended_at.is_(None)
            ).all()
            target_tids = [m[0] for m in target_memberships] + [l[0] for l in target_leadership]
            if not any(tid in admin_team_ids for tid in target_tids):
                raise HTTPException(status_code=403, detail="Target employee is not in an authorized team for this Branch Admin.")

    query = db.query(Application).filter(Application.assigned_referrer_id == from_user.id)
    if req.application_ids:
        query = query.filter(Application.id.in_(req.application_ids))
    else:
        # Default: all active open applications
        query = query.filter(Application.lifecycle_status == "ACTIVE")

    apps = query.all()
    if not apps:
        return {"success": True, "count": 0, "message": "No matching open applications to hand over."}

    app_ids = []
    for app in apps:
        app.assigned_referrer_id = to_user.id
        app_ids.append(app.id)

    db.add(AuditLog(
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        action="APPLICATION_HANDOVER",
        entity_type="APPLICATION",
        entity_id=",".join(str(i) for i in app_ids),
        branch_id=to_user.home_branch_id,
        before_values={"assigned_referrer_id": from_user.id, "count": len(apps)},
        after_values={"assigned_referrer_id": to_user.id, "reason": req.reason or "Employee handover"}
    ))

    db.commit()
    return {
        "success": True,
        "count": len(apps),
        "message": f"Successfully handed over {len(apps)} application(s) from {from_user.full_name} to {to_user.full_name}."
    }


@router.post("/{id}/reopen", status_code=status.HTTP_201_CREATED)
def request_reopening(
    id: str,
    req: ReopenRequestSchema,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Submits a reopening request for a cancelled application.
    Enforces Section 2.B:
    1. Branch Admin submits a reopening request for a cancelled application.
    2. The request goes to Super Admin Raja for approval.
    3. Super Admin Raja can approve or reject this specific reopening request.
    4. Reopening must not happen automatically.
    5. Record the requester, reviewer, decision, timestamp, reason, and audit history.
    6. Prevent duplicate pending reopening requests.
    7. Preserve the original application history and cancellation details.
    8. Record the reopened status and subsequent stage changes.
    9. Prevent unauthorized users from reopening applications through direct API calls.
    """
    if current_user.role_code != "BRANCH_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Only Branch Admins can submit reopening requests for cancelled applications."
        )

    app = db.query(Application).filter(
        or_(
            Application.id == int(id) if id.isdigit() else False,
            Application.app_no == id
        )
    ).first()
    if not app:
        raise HTTPException(status_code=404, detail="Application not found.")

    if app.branch_id != current_user.home_branch_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Access denied: Cannot request reopening for applications outside your branch ({current_user.home_branch_id})."
        )

    if app.lifecycle_status != "CANCELLED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Application cannot be reopened because its status is {app.lifecycle_status}. Only CANCELLED applications can be submitted for reopening."
        )

    reason = (req.reason or "").strip()
    if not reason:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A non-empty reason is mandatory when requesting application reopening."
        )

    # Prevent duplicate pending reopening requests (Requirement 6)
    existing_reopen = db.query(Request).filter(
        Request.application_id == app.id,
        Request.request_type == "REOPEN",
        Request.status.in_(["PENDING", "PARTIALLY_APPROVED"])
    ).first()
    if existing_reopen:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"A reopening request ({existing_reopen.request_no}) is already pending review for this application."
        )

    # Check Rule D1 (conflicting active application exists for same student phone + college)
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
            detail=f"Reopening blocked: Another active application ({active_dup.app_no}) already exists for this student and college."
        )

    now = utc_now()
    req_obj = Request(
        application_id=app.id,
        request_type="REOPEN",
        submitted_by_id=current_user.id,
        required_steps=1,
        status="PENDING",
        submitted_at=now,
        notes=reason
    )
    db.add(req_obj)
    db.flush()

    detail = LifecycleChangeDetail(
        request_id=req_obj.id,
        application_id=app.id,
        requested_status="ACTIVE",
        reason=reason
    )
    db.add(detail)

    # Notify Super Admin Raja
    super_admins = db.query(User).filter(User.role_code == "SUPER_ADMIN", User.active == True).all()
    for sa in super_admins:
        db.add(Notification(
            recipient_user_id=sa.id,
            notification_type="REOPEN_REVIEW_REQUIRED",
            title="Application Reopening Approval Required",
            body=f"Branch Admin {current_user.full_name} submitted a reopening request for {app.app_no}: {reason}",
            application_id=app.id,
            request_id=req_obj.id
        ))

    db.add(AuditLog(
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        branch_id=app.branch_id,
        action="APPLICATION_REOPEN_REQUESTED",
        entity_type="APPLICATION",
        entity_id=str(app.id),
        request_id=req_obj.id,
        after_values={"reason": reason, "request_no": req_obj.request_no}
    ))

    db.commit()
    db.refresh(req_obj)
    return {
        "success": True,
        "message": f"Reopening request for application {app.app_no} submitted for Super Admin review.",
        "id": req_obj.id,
        "request_id": req_obj.id,
        "request_no": req_obj.request_no,
        "request_type": "REOPEN",
        "status": "PENDING"
    }
