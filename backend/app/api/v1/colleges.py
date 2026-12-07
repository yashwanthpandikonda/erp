import datetime
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from pydantic import BaseModel, Field

from backend.app.core.database import get_db
from backend.app.api.deps import get_current_user, RoleChecker
from backend.app.models.all_models import (
    User, College, Branch, Request, AuditLog, WorkflowStage, WorkflowVersion, utc_now
)

router = APIRouter(prefix="/colleges", tags=["Colleges"])

class CollegeCreateRequest(BaseModel):
    code: str = Field(..., min_length=2, max_length=20)
    name: str = Field(..., min_length=2, max_length=200)
    location: str
    state: str
    institution_type: Optional[str] = "University"
    popular_programs: Optional[str] = "Engineering, MBA"
    estimated_annual_intake: Optional[int] = 500

class CollegeReviewRequest(BaseModel):
    reason: Optional[str] = None

class CollegeResponse(BaseModel):
    id: int
    code: str
    name: str
    location: Optional[str]
    state: Optional[str]
    active: bool
    approval_status: str
    institution_type: Optional[str] = None
    popular_programs: Optional[str] = None
    estimated_annual_intake: Optional[int] = None
    submitted_by_id: Optional[int] = None
    submitted_branch_id: Optional[int] = None
    reviewed_by_id: Optional[int] = None
    reviewed_at: Optional[str] = None
    rejection_reason: Optional[str] = None


@router.get("", response_model=List[CollegeResponse])
def list_colleges(
    include_pending: bool = Query(False),
    status_filter: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    List colleges.
    Regular staff only see APPROVED colleges.
    Super Admin can view PENDING_APPROVAL and REJECTED colleges as well.
    """
    query = db.query(College)

    if current_user.role != "SUPER_ADMIN":
        # Strict isolation: non-Super Admin only sees approved colleges
        query = query.filter(College.approval_status == "APPROVED", College.active == True)
    else:
        if status_filter:
            query = query.filter(College.approval_status == status_filter.upper())
        elif not include_pending:
            query = query.filter(College.approval_status == "APPROVED")

    colleges = query.order_by(College.name.asc()).all()
    results = []
    for c in colleges:
        results.append(CollegeResponse(
            id=c.id,
            code=c.code,
            name=c.name,
            location=c.location,
            state=c.state,
            active=c.active,
            approval_status=c.approval_status or "APPROVED",
            institution_type=c.institution_type,
            popular_programs=c.popular_programs,
            estimated_annual_intake=c.estimated_annual_intake,
            submitted_by_id=c.submitted_by_id,
            submitted_branch_id=c.submitted_branch_id,
            reviewed_by_id=c.reviewed_by_id,
            reviewed_at=c.reviewed_at.isoformat() if c.reviewed_at else None,
            rejection_reason=c.rejection_reason,
        ))
    return results


@router.post("", response_model=CollegeResponse, status_code=status.HTTP_201_CREATED)
def create_college(
    req: CollegeCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN", "BRANCH_ADMIN"])),
):
    """
    Create a new college.
    Super Admin creations are immediately APPROVED.
    Branch Admin creations are marked PENDING_APPROVAL and generate an approval Request for Super Admin.
    """
    # Check duplicate code
    existing = db.query(College).filter(College.code.ilike(req.code.strip())).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"College code '{req.code}' already exists."
        )

    is_super_admin = (current_user.role == "SUPER_ADMIN")
    approval_status = "APPROVED" if is_super_admin else "PENDING_APPROVAL"

    new_college = College(
        code=req.code.strip().upper(),
        name=req.name.strip(),
        location=req.location.strip(),
        state=req.state.strip(),
        active=True,
        approval_status=approval_status,
        institution_type=req.institution_type,
        popular_programs=req.popular_programs,
        estimated_annual_intake=req.estimated_annual_intake,
        submitted_by_id=current_user.id,
        submitted_branch_id=current_user.branch_id,
        reviewed_by_id=current_user.id if is_super_admin else None,
        reviewed_at=utc_now() if is_super_admin else None,
        created_at=utc_now(),
        updated_at=utc_now(),
    )
    db.add(new_college)
    db.flush()

    # If created by Branch Admin, college remains PENDING_APPROVAL until Super Admin approves
    db.flush()

    audit = AuditLog(
        entity_type="COLLEGE",
        entity_id=str(new_college.id),
        action="COLLEGE_SUBMITTED" if not is_super_admin else "COLLEGE_CREATED",
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        branch_id=current_user.home_branch_id,
        occurred_at=utc_now(),
        after_values={
            "code": new_college.code,
            "name": new_college.name,
            "approval_status": approval_status,
        }
    )
    db.add(audit)
    db.commit()
    db.refresh(new_college)

    return CollegeResponse(
        id=new_college.id,
        code=new_college.code,
        name=new_college.name,
        location=new_college.location,
        state=new_college.state,
        active=new_college.active,
        approval_status=new_college.approval_status,
        institution_type=new_college.institution_type,
        popular_programs=new_college.popular_programs,
        estimated_annual_intake=new_college.estimated_annual_intake,
        submitted_by_id=new_college.submitted_by_id,
        submitted_branch_id=new_college.submitted_branch_id,
        reviewed_by_id=new_college.reviewed_by_id,
        reviewed_at=new_college.reviewed_at.isoformat() if new_college.reviewed_at else None,
        rejection_reason=new_college.rejection_reason,
    )


class CollegeStatusRequest(BaseModel):
    model_config = {"extra": "forbid"}
    active: bool


def college_response(college: College) -> CollegeResponse:
    return CollegeResponse(
        id=college.id, code=college.code, name=college.name,
        location=college.location, state=college.state, active=college.active,
        approval_status=college.approval_status,
        institution_type=college.institution_type, popular_programs=college.popular_programs,
        estimated_annual_intake=college.estimated_annual_intake,
        submitted_by_id=college.submitted_by_id, submitted_branch_id=college.submitted_branch_id,
        reviewed_by_id=college.reviewed_by_id,
        reviewed_at=college.reviewed_at.isoformat() if college.reviewed_at else None,
        rejection_reason=college.rejection_reason,
    )


def lock_college(db: Session, college_id: int) -> College:
    college = db.query(College).filter(College.id == college_id).with_for_update().first()
    if not college:
        raise HTTPException(status_code=404, detail="College not found.")
    return college


@router.put("/{college_id}", response_model=CollegeResponse)
def edit_college(
    college_id: int, req: CollegeCreateRequest, db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN"])),
):
    college = lock_college(db, college_id)
    values = req.model_dump()
    values["code"] = req.code.strip().upper()
    values["name"] = req.name.strip()
    if len(values["code"]) < 2 or len(values["name"]) < 2:
        raise HTTPException(status_code=422, detail="College code and name need at least two characters.")
    if req.estimated_annual_intake is not None and req.estimated_annual_intake < 0:
        raise HTTPException(status_code=422, detail="Annual intake cannot be negative.")
    if db.query(College.id).filter(College.code == values["code"], College.id != college.id).first():
        raise HTTPException(status_code=409, detail="College code already exists.")
    before = {field: getattr(college, field) for field in values}
    for field, value in values.items():
        setattr(college, field, value)
    college.updated_at = utc_now()
    db.add(AuditLog(actor_user_id=current_user.id, actor_role=current_user.role_code,
        entity_type="COLLEGE", entity_id=str(college.id), action="COLLEGE_UPDATED",
        before_values=before, after_values=values))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="College update conflicts with existing data.") from None
    return college_response(college)


class WorkflowPublishStage(BaseModel):
    model_config = {"extra": "forbid", "str_strip_whitespace": True}
    name: str = Field(min_length=1, max_length=160)
    description: Optional[str] = Field(default=None, max_length=2000)
    completion_requirements: Optional[str] = Field(default=None, max_length=2000)
    stage_type: str
    is_required: bool = True
    can_skip: bool = False
    required_fields: list[dict] = Field(default_factory=list, max_length=30)


class WorkflowPublishRequest(BaseModel):
    model_config = {"extra": "forbid"}
    stages: list[WorkflowPublishStage] = Field(min_length=1, max_length=50)
    change_notes: Optional[str] = Field(default=None, max_length=2000)


@router.get("/{college_id}/workflows")
def list_college_workflows(
    college_id: int, db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN"])),
):
    versions = db.query(WorkflowVersion).filter_by(college_id=college_id).order_by(WorkflowVersion.version_no.desc()).all()
    return [{
        "id": version.id, "version_no": version.version_no, "is_active": version.is_active,
        "change_notes": version.change_notes,
        "stages": [{
            "id": stage.id, "name": stage.name, "stage_order": stage.stage_order,
            "description": stage.description, "completion_requirements": stage.completion_requirements,
            "stage_type": stage.stage_type, "is_required": stage.is_required,
            "can_skip": stage.can_skip, "required_fields": stage.required_fields,
        } for stage in sorted(version.stages, key=lambda item: item.stage_order)],
    } for version in versions]


@router.post("/{college_id}/workflows", status_code=201)
def publish_workflow(
    college_id: int, req: WorkflowPublishRequest, db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN"])),
):
    kinds = {"APPLICATION", "APPLICATION_FEE", "DOCUMENTATION", "ENTRANCE_EXAM", "CAMPUS_VISIT",
             "COUNSELLING", "INITIAL_ADMISSION", "FINAL_ENROLLMENT", "OTHER"}
    if req.stages[0].stage_type != "APPLICATION" or any(stage.stage_type not in kinds for stage in req.stages):
        raise HTTPException(status_code=422, detail="A workflow must start with an application stage and use supported stage types.")
    if len({stage.name.casefold() for stage in req.stages}) != len(req.stages):
        raise HTTPException(status_code=422, detail="Stage names must be unique.")
    finals = [i for i, stage in enumerate(req.stages) if stage.stage_type == "FINAL_ENROLLMENT"]
    if len(finals) > 1 or finals and (finals[0] != len(req.stages) - 1 or req.stages[-1].can_skip or not req.stages[-1].is_required):
        raise HTTPException(status_code=422, detail="Final enrollment must be the last required stage and cannot be skipped.")
    college = lock_college(db, college_id)
    if college.approval_status != "APPROVED":
        raise HTTPException(status_code=409, detail="Approve the college before publishing a workflow.")
    versions = db.query(WorkflowVersion).filter(WorkflowVersion.college_id == college_id)
    number = (versions.with_entities(func.max(WorkflowVersion.version_no)).scalar() or 0) + 1
    previous = versions.filter(WorkflowVersion.is_active.is_(True)).first()
    if previous:
        previous.is_active = False
        db.flush()
    version = WorkflowVersion(college_id=college_id, version_no=number, is_active=True,
                              change_notes=req.change_notes, created_by=current_user.id, activated_at=utc_now())
    db.add(version)
    db.flush()
    stages = []
    for order, stage in enumerate(req.stages, 1):
        record = WorkflowStage(workflow_version_id=version.id, stage_order=order,
                               is_final_payment=stage.stage_type == "FINAL_ENROLLMENT", **stage.model_dump())
        db.add(record)
        stages.append(record)
    db.flush()
    db.add(AuditLog(actor_user_id=current_user.id, actor_role=current_user.role_code,
        entity_type="WORKFLOW_VERSION", entity_id=str(version.id), action="WORKFLOW_PUBLISHED",
        before_values={"active_version_id": previous.id if previous else None},
        after_values={"college_id": college_id, "version_no": number, "stage_count": len(stages)}))
    result = {
        "id": version.id, "college_id": college_id, "version_no": number,
        "created_at": version.created_at.isoformat(), "activated_at": version.activated_at.isoformat(),
        "change_notes": version.change_notes,
        "stages": [dict(stage.model_dump(), id=record.id, stage_order=record.stage_order)
                   for stage, record in zip(req.stages, stages)],
    }
    db.commit()
    return result


@router.patch("/{college_id}/status", response_model=CollegeResponse)
def update_college_status(
    college_id: int, req: CollegeStatusRequest, db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN"])),
):
    college = lock_college(db, college_id)
    if req.active and college.approval_status != "APPROVED":
        raise HTTPException(status_code=409, detail="Approve the college before activating it.")
    if college.active != req.active:
        before = college.active
        college.active = req.active
        college.updated_at = utc_now()
        db.add(AuditLog(actor_user_id=current_user.id, actor_role=current_user.role_code,
            entity_type="COLLEGE", entity_id=str(college.id), action="COLLEGE_STATUS_CHANGED",
            before_values={"active": before}, after_values={"active": req.active}))
        db.commit()
    return college_response(college)


@router.post("/{college_id}/approve")
def approve_college(
    college_id: int,
    review: CollegeReviewRequest = CollegeReviewRequest(),
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN"])),
):
    """Super Admin approves a pending college, making it available for application entry."""
    college = db.query(College).filter(College.id == college_id).first()
    if not college:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="College not found.")

    college.approval_status = "APPROVED"
    college.reviewed_by_id = current_user.id
    college.reviewed_at = utc_now()
    college.rejection_reason = None
    college.updated_at = utc_now()

    audit = AuditLog(
        entity_type="COLLEGE",
        entity_id=str(college.id),
        action="COLLEGE_APPROVED",
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        branch_id=current_user.home_branch_id,
        occurred_at=utc_now(),
        after_values={
            "approval_status": "APPROVED",
            "reviewed_by": current_user.full_name,
        }
    )
    db.add(audit)
    db.commit()

    return {
        "success": True,
        "college_id": college.id,
        "approval_status": "APPROVED",
        "message": f"College '{college.name}' has been approved and is now active for application entry."
    }


@router.post("/{college_id}/reject")
def reject_college(
    college_id: int,
    review: CollegeReviewRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN"])),
):
    """Super Admin rejects a pending college with a mandatory rejection reason."""
    reason = (review.reason or "").strip()
    if not reason:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A specific rejection reason is mandatory when rejecting a college."
        )

    college = db.query(College).filter(College.id == college_id).first()
    if not college:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="College not found.")

    college.approval_status = "REJECTED"
    college.reviewed_by_id = current_user.id
    college.reviewed_at = utc_now()
    college.rejection_reason = reason
    college.updated_at = utc_now()

    audit = AuditLog(
        entity_type="COLLEGE",
        entity_id=str(college.id),
        action="COLLEGE_REJECTED",
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        branch_id=current_user.home_branch_id,
        occurred_at=utc_now(),
        after_values={
            "approval_status": "REJECTED",
            "rejection_reason": reason,
        }
    )
    db.add(audit)
    db.commit()

    return {
        "success": True,
        "college_id": college.id,
        "approval_status": "REJECTED",
        "rejection_reason": reason,
        "message": f"College '{college.name}' has been rejected."
    }
