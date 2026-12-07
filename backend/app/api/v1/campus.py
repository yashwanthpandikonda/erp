import datetime
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import func
from pydantic import BaseModel, Field

from backend.app.core.database import get_db
from backend.app.core.security import hash_password
from backend.app.api.deps import get_current_user, RoleChecker
from backend.app.models.all_models import (
    User, CampusDailyUpdate, Branch, AuditLog, utc_now
)

router = APIRouter(prefix="/campus", tags=["Campus Coordinator"])

class MorningSubmissionRequest(BaseModel):
    expected_visitors: int = Field(..., ge=0)

class EveningSubmissionRequest(BaseModel):
    actual_visitors: int = Field(..., ge=0)
    converted_admissions: int = Field(..., ge=0)

class CampusDailyUpdateResponse(BaseModel):
    id: int
    date: str
    branch_id: int
    branch_name: Optional[str] = None
    expected_visitors: int
    morning_submitted_at: Optional[str] = None
    actual_visitors: Optional[int] = None
    converted_admissions: Optional[int] = None
    evening_submitted_at: Optional[str] = None
    submission_status: str
    coordinator_name: Optional[str] = None


def _require_assigned_branch_id(current_user: User) -> int:
    """Return an explicit numeric branch assignment or fail closed."""
    branch_id = current_user.home_branch_id
    if branch_id is None:
        legacy_branch_id = current_user.branch_id
        if legacy_branch_id is not None and str(legacy_branch_id).isdigit():
            branch_id = int(legacy_branch_id)
    try:
        resolved_branch_id = int(branch_id) if branch_id is not None else 0
    except (TypeError, ValueError):
        resolved_branch_id = 0
    if resolved_branch_id <= 0:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: a valid branch assignment is required.",
        )
    return resolved_branch_id


@router.get("/today", response_model=CampusDailyUpdateResponse)
def get_today_update(
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["CAMPUS_COORDINATOR", "BRANCH_ADMIN", "SUPER_ADMIN"])),
):
    """Retrieves or initializes today's campus visitor tracking record."""
    ist_tz = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
    today_ist = datetime.datetime.now(ist_tz).date()

    if current_user.role == "SUPER_ADMIN" and not current_user.home_branch_id:
        first_branch = db.query(Branch).first()
        if first_branch is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No branches are configured.",
            )
        branch_id = first_branch.id
    else:
        branch_id = _require_assigned_branch_id(current_user)

    record = db.query(CampusDailyUpdate).filter(
        CampusDailyUpdate.branch_id == branch_id,
        CampusDailyUpdate.date == today_ist
    ).first()

    branch = db.query(Branch).filter(Branch.id == branch_id).first()
    branch_name = branch.name if branch else "Branch"

    if not record:
        return CampusDailyUpdateResponse(
            id=0,
            date=today_ist.isoformat(),
            branch_id=branch_id,
            branch_name=branch_name,
            expected_visitors=0,
            morning_submitted_at=None,
            actual_visitors=None,
            converted_admissions=None,
            evening_submitted_at=None,
            submission_status="PENDING_MORNING",
            coordinator_name=current_user.full_name,
        )

    return CampusDailyUpdateResponse(
        id=record.id,
        date=record.date.isoformat(),
        branch_id=record.branch_id,
        branch_name=branch_name,
        expected_visitors=record.expected_visitors,
        morning_submitted_at=record.morning_submitted_at.isoformat() if record.morning_submitted_at else None,
        actual_visitors=record.actual_visitors,
        converted_admissions=record.converted_admissions,
        evening_submitted_at=record.evening_submitted_at.isoformat() if record.evening_submitted_at else None,
        submission_status=record.submission_status,
        coordinator_name=current_user.full_name,
    )


@router.post("/morning", response_model=CampusDailyUpdateResponse)
def submit_morning_expected(
    req: MorningSubmissionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["CAMPUS_COORDINATOR"])),
):
    """Campus Coordinator submits morning expected visitor headcount."""
    ist_tz = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
    today_ist = datetime.datetime.now(ist_tz).date()

    branch_id = _require_assigned_branch_id(current_user)
    record = db.query(CampusDailyUpdate).filter(
        CampusDailyUpdate.branch_id == branch_id,
        CampusDailyUpdate.date == today_ist
    ).first()

    if not record:
        record = CampusDailyUpdate(
            date=today_ist,
            coordinator_user_id=current_user.id,
            branch_id=branch_id,
            expected_visitors=req.expected_visitors,
            morning_submitted_at=utc_now(),
            submission_status="MORNING_SUBMITTED",
            created_at=utc_now(),
            updated_at=utc_now(),
        )
        db.add(record)
    else:
        record.expected_visitors = req.expected_visitors
        record.morning_submitted_at = utc_now()
        if record.submission_status == "PENDING_MORNING":
            record.submission_status = "MORNING_SUBMITTED"
        record.updated_at = utc_now()

    db.commit()
    db.refresh(record)

    branch = db.query(Branch).filter(Branch.id == branch_id).first()

    return CampusDailyUpdateResponse(
        id=record.id,
        date=record.date.isoformat(),
        branch_id=record.branch_id,
        branch_name=branch.name if branch else "Branch",
        expected_visitors=record.expected_visitors,
        morning_submitted_at=record.morning_submitted_at.isoformat() if record.morning_submitted_at else None,
        actual_visitors=record.actual_visitors,
        converted_admissions=record.converted_admissions,
        evening_submitted_at=record.evening_submitted_at.isoformat() if record.evening_submitted_at else None,
        submission_status=record.submission_status,
        coordinator_name=current_user.full_name,
    )


@router.post("/evening", response_model=CampusDailyUpdateResponse)
def submit_evening_actual(
    req: EveningSubmissionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["CAMPUS_COORDINATOR"])),
):
    """
    Campus Coordinator submits evening actual visitors and converted admissions.
    Strictly validates: converted_admissions <= actual_visitors.
    """
    if req.converted_admissions > req.actual_visitors:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Validation error: Converted admissions cannot exceed actual visitors."
        )

    ist_tz = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
    today_ist = datetime.datetime.now(ist_tz).date()

    branch_id = _require_assigned_branch_id(current_user)
    record = db.query(CampusDailyUpdate).filter(
        CampusDailyUpdate.branch_id == branch_id,
        CampusDailyUpdate.date == today_ist
    ).first()

    if not record:
        record = CampusDailyUpdate(
            date=today_ist,
            coordinator_user_id=current_user.id,
            branch_id=branch_id,
            expected_visitors=0,
            actual_visitors=req.actual_visitors,
            converted_admissions=req.converted_admissions,
            evening_submitted_at=utc_now(),
            submission_status="COMPLETED",
            created_at=utc_now(),
            updated_at=utc_now(),
        )
        db.add(record)
    else:
        record.actual_visitors = req.actual_visitors
        record.converted_admissions = req.converted_admissions
        record.evening_submitted_at = utc_now()
        record.submission_status = "COMPLETED"
        record.updated_at = utc_now()

    db.commit()
    db.refresh(record)

    branch = db.query(Branch).filter(Branch.id == branch_id).first()

    return CampusDailyUpdateResponse(
        id=record.id,
        date=record.date.isoformat(),
        branch_id=record.branch_id,
        branch_name=branch.name if branch else "Branch",
        expected_visitors=record.expected_visitors,
        morning_submitted_at=record.morning_submitted_at.isoformat() if record.morning_submitted_at else None,
        actual_visitors=record.actual_visitors,
        converted_admissions=record.converted_admissions,
        evening_submitted_at=record.evening_submitted_at.isoformat() if record.evening_submitted_at else None,
        submission_status=record.submission_status,
        coordinator_name=current_user.full_name,
    )


@router.get("/history", response_model=List[CampusDailyUpdateResponse])
def get_campus_history(
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["CAMPUS_COORDINATOR", "BRANCH_ADMIN", "SUPER_ADMIN"])),
):
    """Retrieves chronological daily history of visitor headcounts."""
    query = db.query(CampusDailyUpdate, Branch.name, User.full_name).join(
        Branch, CampusDailyUpdate.branch_id == Branch.id
    ).join(
        User, CampusDailyUpdate.coordinator_user_id == User.id
    )

    if current_user.role == "CAMPUS_COORDINATOR" or current_user.role == "BRANCH_ADMIN":
        user_b_id = _require_assigned_branch_id(current_user)
        query = query.filter(CampusDailyUpdate.branch_id == user_b_id)

    records = query.order_by(CampusDailyUpdate.date.desc()).limit(30).all()
    results = []
    for r, b_name, c_name in records:
        results.append(CampusDailyUpdateResponse(
            id=r.id,
            date=r.date.isoformat(),
            branch_id=r.branch_id,
            branch_name=b_name,
            expected_visitors=r.expected_visitors,
            morning_submitted_at=r.morning_submitted_at.isoformat() if r.morning_submitted_at else None,
            actual_visitors=r.actual_visitors,
            converted_admissions=r.converted_admissions,
            evening_submitted_at=r.evening_submitted_at.isoformat() if r.evening_submitted_at else None,
            submission_status=r.submission_status,
            coordinator_name=c_name,
        ))
    return results


@router.get("/metrics")
def get_campus_metrics(
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN", "BRANCH_ADMIN"])),
):
    """Aggregated campus visitor metrics for Super Admin and Branch Admin overview."""
    ist_tz = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
    today_ist = datetime.datetime.now(ist_tz).date()

    query = db.query(CampusDailyUpdate)
    if current_user.role == "BRANCH_ADMIN":
        user_b_id = _require_assigned_branch_id(current_user)
        query = query.filter(CampusDailyUpdate.branch_id == user_b_id)

    today_record = query.filter(CampusDailyUpdate.date == today_ist).first()

    # 30-day totals
    thirty_days_ago = today_ist - datetime.timedelta(days=30)
    month_query = db.query(
        func.coalesce(func.sum(CampusDailyUpdate.expected_visitors), 0),
        func.coalesce(func.sum(CampusDailyUpdate.actual_visitors), 0),
        func.coalesce(func.sum(CampusDailyUpdate.converted_admissions), 0)
    ).filter(CampusDailyUpdate.date >= thirty_days_ago)

    if current_user.role == "BRANCH_ADMIN":
        month_query = month_query.filter(CampusDailyUpdate.branch_id == user_b_id)

    exp_sum, act_sum, conv_sum = month_query.first() or (0, 0, 0)

    return {
        "today": {
            "expected_visitors": today_record.expected_visitors if today_record else 0,
            "actual_visitors": today_record.actual_visitors if today_record else 0,
            "converted_admissions": today_record.converted_admissions if today_record else 0,
            "status": today_record.submission_status if today_record else "PENDING_MORNING",
        },
        "last_30_days": {
            "total_expected": int(exp_sum),
            "total_actual": int(act_sum),
            "total_converted": int(conv_sum),
            "conversion_rate": f"{round((conv_sum / max(1, act_sum)) * 100, 1)}%"
        }
    }


# ---------------------------------------------------------------------------
# Super Admin Campus Coordinator Management
# ---------------------------------------------------------------------------

class CreateCoordinatorRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    phone: str = Field(..., pattern=r"^[6-9]\d{9}$")
    email: Optional[str] = None
    password: str = Field(..., min_length=8)
    campus_name: str = Field(..., min_length=2, max_length=150)
    branch_id: int


class UpdateCoordinatorRequest(BaseModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    campus_name: Optional[str] = None
    branch_id: Optional[int] = None


class CoordinatorStatusRequest(BaseModel):
    active: bool


class CoordinatorItemResponse(BaseModel):
    id: int
    employee_code: str
    full_name: str
    phone: str
    email: Optional[str] = None
    campus_name: Optional[str] = None
    branch_id: Optional[int] = None
    branch_name: Optional[str] = None
    active: bool
    created_at: str
    today_submission_status: str
    today_expected_visitors: int
    today_actual_visitors: Optional[int] = None
    today_converted_admissions: Optional[int] = None


@router.get("/coordinators", response_model=List[CoordinatorItemResponse])
def list_coordinators(
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN"])),
):
    """Lists all Campus Coordinators across all branches (Super Admin only)."""
    ist_tz = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
    today_ist = datetime.datetime.now(ist_tz).date()

    coordinators = db.query(User).filter(
        User.role_code == "CAMPUS_COORDINATOR"
    ).order_by(User.id.asc()).all()

    results = []
    for c in coordinators:
        branch = db.query(Branch).filter(Branch.id == c.home_branch_id).first()
        today_upd = db.query(CampusDailyUpdate).filter(
            CampusDailyUpdate.branch_id == c.home_branch_id,
            CampusDailyUpdate.date == today_ist
        ).first()

        results.append(CoordinatorItemResponse(
            id=c.id,
            employee_code=c.employee_code,
            full_name=c.full_name,
            phone=c.phone,
            email=c.email,
            campus_name=c.designation or "Main Campus",
            branch_id=c.home_branch_id,
            branch_name=branch.name if branch else "Unassigned",
            active=c.active,
            created_at=c.created_at.isoformat() if c.created_at else "",
            today_submission_status=today_upd.submission_status if today_upd else "PENDING_MORNING",
            today_expected_visitors=today_upd.expected_visitors if today_upd else 0,
            today_actual_visitors=today_upd.actual_visitors if today_upd else None,
            today_converted_admissions=today_upd.converted_admissions if today_upd else None,
        ))

    return results


@router.post("/coordinators", response_model=CoordinatorItemResponse, status_code=status.HTTP_201_CREATED)
def create_coordinator(
    req: CreateCoordinatorRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN"])),
):
    """Creates a new Campus Coordinator account (Super Admin only)."""
    # Validate branch
    branch = db.query(Branch).filter(Branch.id == req.branch_id).first()
    if not branch:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Branch with ID {req.branch_id} not found."
        )

    # Validate phone uniqueness
    if db.query(User).filter(User.phone == req.phone).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Phone number '{req.phone}' is already registered to an existing user."
        )

    # Validate email uniqueness if provided
    clean_email = req.email.strip().lower() if req.email else None
    if clean_email and db.query(User).filter(User.email == clean_email).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Email '{clean_email}' is already registered to an existing user."
        )

    # Generate sequential employee code EMP-CC-####
    count = db.query(func.count(User.id)).filter(User.role_code == "CAMPUS_COORDINATOR").scalar() or 0
    candidate_code = f"EMP-CC-{count + 1:04d}"
    while db.query(User).filter(User.employee_code == candidate_code).first():
        count += 1
        candidate_code = f"EMP-CC-{count + 1:04d}"

    new_user = User(
        employee_code=candidate_code,
        full_name=req.full_name.strip(),
        phone=req.phone,
        email=clean_email,
        password_hash=hash_password(req.password),
        role_code="CAMPUS_COORDINATOR",
        home_branch_id=req.branch_id,
        designation=req.campus_name.strip(),
        active=True,
        must_change_password=True,
        created_at=utc_now(),
        updated_at=utc_now(),
    )
    db.add(new_user)
    db.flush()

    audit = AuditLog(
        action="CAMPUS_COORDINATOR_CREATED",
        entity_type="USER",
        entity_id=str(new_user.id),
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        branch_id=req.branch_id,
        after_values={
            "full_name": new_user.full_name,
            "campus_name": req.campus_name,
            "branch_id": req.branch_id,
            "employee_code": candidate_code,
        }
    )
    db.add(audit)
    db.commit()
    db.refresh(new_user)

    return CoordinatorItemResponse(
        id=new_user.id,
        employee_code=new_user.employee_code,
        full_name=new_user.full_name,
        phone=new_user.phone,
        email=new_user.email,
        campus_name=new_user.designation,
        branch_id=new_user.home_branch_id,
        branch_name=branch.name,
        active=new_user.active,
        created_at=new_user.created_at.isoformat(),
        today_submission_status="PENDING_MORNING",
        today_expected_visitors=0,
        today_actual_visitors=None,
        today_converted_admissions=None,
    )


@router.put("/coordinators/{coordinator_id}", response_model=CoordinatorItemResponse)
def update_coordinator(
    coordinator_id: int,
    req: UpdateCoordinatorRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN"])),
):
    """Updates Campus Coordinator account and assignment (Super Admin only)."""
    user = db.query(User).filter(
        User.id == coordinator_id,
        User.role_code == "CAMPUS_COORDINATOR"
    ).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Campus Coordinator not found."
        )

    if req.branch_id is not None:
        branch = db.query(Branch).filter(Branch.id == req.branch_id).first()
        if not branch:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Branch with ID {req.branch_id} not found."
            )
        user.home_branch_id = req.branch_id

    if req.full_name is not None and req.full_name.strip():
        user.full_name = req.full_name.strip()

    if req.campus_name is not None and req.campus_name.strip():
        user.designation = req.campus_name.strip()

    if req.email is not None:
        clean_email = req.email.strip().lower() if req.email.strip() else None
        if clean_email and clean_email != user.email:
            if db.query(User).filter(User.email == clean_email, User.id != user.id).first():
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Email '{clean_email}' is already registered to another user."
                )
            user.email = clean_email

    user.updated_at = utc_now()
    db.commit()
    db.refresh(user)

    branch = db.query(Branch).filter(Branch.id == user.home_branch_id).first()
    ist_tz = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
    today_ist = datetime.datetime.now(ist_tz).date()
    today_upd = db.query(CampusDailyUpdate).filter(
        CampusDailyUpdate.branch_id == user.home_branch_id,
        CampusDailyUpdate.date == today_ist
    ).first()

    return CoordinatorItemResponse(
        id=user.id,
        employee_code=user.employee_code,
        full_name=user.full_name,
        phone=user.phone,
        email=user.email,
        campus_name=user.designation or "Main Campus",
        branch_id=user.home_branch_id,
        branch_name=branch.name if branch else "Unassigned",
        active=user.active,
        created_at=user.created_at.isoformat() if user.created_at else "",
        today_submission_status=today_upd.submission_status if today_upd else "PENDING_MORNING",
        today_expected_visitors=today_upd.expected_visitors if today_upd else 0,
        today_actual_visitors=today_upd.actual_visitors if today_upd else None,
        today_converted_admissions=today_upd.converted_admissions if today_upd else None,
    )


@router.patch("/coordinators/{coordinator_id}/status")
def toggle_coordinator_status(
    coordinator_id: int,
    req: CoordinatorStatusRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN"])),
):
    """Activates or deactivates a Campus Coordinator account (Super Admin only)."""
    user = db.query(User).filter(
        User.id == coordinator_id,
        User.role_code == "CAMPUS_COORDINATOR"
    ).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Campus Coordinator not found."
        )

    user.active = req.active
    user.updated_at = utc_now()

    audit = AuditLog(
        action="CAMPUS_COORDINATOR_STATUS_CHANGED",
        entity_type="USER",
        entity_id=str(user.id),
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        branch_id=user.home_branch_id,
        after_values={"active": req.active}
    )
    db.add(audit)
    db.commit()

    return {
        "success": True,
        "coordinator_id": user.id,
        "active": user.active,
        "message": f"Coordinator account has been {'activated' if user.active else 'deactivated'}."
    }


@router.get("/submissions", response_model=List[CampusDailyUpdateResponse])
def get_all_submissions(
    branch_id: Optional[int] = Query(None),
    status_filter: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN", "BRANCH_ADMIN"])),
):
    """Retrieves footfall submissions across branches with filters."""
    query = db.query(CampusDailyUpdate, Branch.name, User.full_name).join(
        Branch, CampusDailyUpdate.branch_id == Branch.id
    ).outerjoin(
        User, CampusDailyUpdate.coordinator_user_id == User.id
    )

    if current_user.role == "BRANCH_ADMIN":
        user_b_id = _require_assigned_branch_id(current_user)
        query = query.filter(CampusDailyUpdate.branch_id == user_b_id)
    elif branch_id:
        query = query.filter(CampusDailyUpdate.branch_id == int(branch_id))

    if status_filter:
        query = query.filter(CampusDailyUpdate.submission_status == status_filter.upper())

    records = query.order_by(CampusDailyUpdate.date.desc()).limit(limit).all()
    results = []
    for r, b_name, c_name in records:
        results.append(CampusDailyUpdateResponse(
            id=r.id,
            date=r.date.isoformat(),
            branch_id=r.branch_id,
            branch_name=b_name,
            expected_visitors=r.expected_visitors,
            morning_submitted_at=r.morning_submitted_at.isoformat() if r.morning_submitted_at else None,
            actual_visitors=r.actual_visitors,
            converted_admissions=r.converted_admissions,
            evening_submitted_at=r.evening_submitted_at.isoformat() if r.evening_submitted_at else None,
            submission_status=r.submission_status,
            coordinator_name=c_name or "Campus Coordinator",
        ))
    return results
