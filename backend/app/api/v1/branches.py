from typing import List, Optional
import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import func

from backend.app.core.database import get_db
from backend.app.api.deps import get_current_user
from backend.app.models.all_models import (
    Branch,
    User,
    Application,
    Request,
    IncentiveLedger,
    Team,
    AuditLog,
)
from backend.app.schemas.all_schemas import (
    BranchCreateRequest,
    BranchUpdateRequest,
    BranchDeactivateRequest,
    BranchItemResponse,
    BranchDependencyCheckResponse,
)

router = APIRouter(prefix="/branches", tags=["Branch Management"])


def find_branch(db: Session, branch_id_or_code: str) -> Optional[Branch]:
    """Finds a branch by numeric ID or branch code safely without type errors."""
    if not branch_id_or_code:
        return None
    clean = str(branch_id_or_code).strip()
    if clean.isdigit():
        b = db.query(Branch).filter(Branch.id == int(clean)).first()
        if b:
            return b
    return db.query(Branch).filter(func.upper(Branch.code) == clean.upper()).first()


def to_branch_response(b: Branch) -> BranchItemResponse:
    return BranchItemResponse(
        id=str(b.id),
        name=b.name,
        code=b.code,
        address=b.address or "",
        city=b.city,
        state=b.state,
        pin_code=b.pin_code or "",
        phone=b.phone or "",
        email=b.email,
        active=b.active,
        target_enrollments=b.target_enrollments or 100,
        deactivation_reason=getattr(b, "deactivation_reason", None),
        created_at=b.created_at.isoformat() if b.created_at else None,
        updated_at=getattr(b, "updated_at", None).isoformat() if getattr(b, "updated_at", None) else None,
    )


@router.get("", response_model=List[BranchItemResponse])
def list_branches(
    search: Optional[str] = Query(None, description="Search by branch name or branch code"),
    active: Optional[bool] = Query(None, description="Filter by active status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Lists branches.
    Super Admin sees all branches.
    Branch operational staff can read branch metadata.
    """
    query = db.query(Branch)

    if active is not None:
        query = query.filter(Branch.active == active)

    if search:
        s = f"%{search.strip().lower()}%"
        query = query.filter(
            (Branch.name.ilike(s)) | (Branch.code.ilike(s)) | (Branch.city.ilike(s))
        )

    branches = query.order_by(Branch.name.asc()).all()
    return [to_branch_response(b) for b in branches]


@router.get("/{branch_id}/dependencies", response_model=BranchDependencyCheckResponse)
def get_branch_dependencies(
    branch_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Checks active employees, applications, and incentives linked to this branch before deactivation.
    Only Super Admin can check dependencies for management operations.
    """
    if current_user.role != "SUPER_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission Denied: Only Super Admin can inspect branch management dependencies.",
        )

    branch = find_branch(db, branch_id)
    if not branch:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Branch '{branch_id}' not found.",
        )

    # Count dependents
    active_employees = db.query(User).filter(User.home_branch_id == branch.id, User.active == True).count()
    managers = db.query(User).filter(User.home_branch_id == branch.id, User.role_code == "MANAGER", User.active == True).count()
    team_leaders = db.query(User).filter(User.home_branch_id == branch.id, User.role_code == "TEAM_LEADER", User.active == True).count()
    callers = db.query(User).filter(User.home_branch_id == branch.id, User.role_code == "CALLER", User.active == True).count()
    applications_count = db.query(Application).filter(Application.branch_id == branch.id).count()
    pending_approvals = db.query(Request).filter(
        Request.branch_id == branch.id,
        Request.status == "PENDING"
    ).count()
    ledger_entries = db.query(IncentiveLedger).filter(
        IncentiveLedger.owner_user_id.in_(
            db.query(User.id).filter(User.home_branch_id == branch.id)
        )
    ).count()

    warnings = []
    if active_employees > 0:
        warnings.append(f"{active_employees} active employee(s) ({callers} callers, {team_leaders} TLs, {managers} managers)")
    if applications_count > 0:
        warnings.append(f"{applications_count} historical application record(s)")
    if pending_approvals > 0:
        warnings.append(f"{pending_approvals} pending approval request(s)")

    warning_msg = (
        f"Branch '{branch.name}' has dependencies: {', '.join(warnings)}. "
        f"Deactivating will block new applications and staff assignments while preserving historical records."
        if warnings else None
    )

    return BranchDependencyCheckResponse(
        branch_id=str(branch.id),
        branch_name=branch.name,
        active_employees=active_employees,
        managers=managers,
        team_leaders=team_leaders,
        callers=callers,
        applications=applications_count,
        pending_approvals=pending_approvals,
        incentive_ledger_entries=ledger_entries,
        can_deactivate=True,
        warning_message=warning_msg,
    )


@router.post("", response_model=BranchItemResponse, status_code=status.HTTP_201_CREATED)
def create_branch(
    req: BranchCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Creates a new company branch.
    Only Super Admin can add company branches.
    Branch Admins and all other roles receive 403 Forbidden.
    """
    if current_user.role != "SUPER_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission Denied: Only Super Admin can create company branches.",
        )

    code_clean = req.code.strip().upper()
    name_clean = req.name.strip()
    if not code_clean:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Branch code is required.")
    if not name_clean:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Branch name is required.")
    if not req.city or not req.city.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="City is required.")
    if not req.state or not req.state.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="State is required.")
    if req.target_enrollments is not None and req.target_enrollments < 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Enrollment target cannot be negative.")

    # Check duplicate code case-insensitively
    existing_code = db.query(Branch).filter(func.upper(Branch.code) == code_clean).first()
    if existing_code:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Branch code '{code_clean}' already exists. Please choose a unique code.",
        )

    new_branch = Branch(
        name=name_clean,
        code=code_clean,
        address=req.address.strip() if req.address else "",
        city=req.city.strip(),
        state=req.state.strip(),
        pin_code=req.pin_code.strip() if req.pin_code else "",
        phone=req.phone.strip() if req.phone else "",
        email=req.email.strip() if req.email else None,
        target_enrollments=req.target_enrollments if req.target_enrollments is not None else 100,
        active=req.active,
        created_at=datetime.now(timezone.utc),
    )

    db.add(new_branch)
    db.commit()
    db.refresh(new_branch)

    # Audit log
    audit_entry = AuditLog(
        id=f"AUD-BR-CREATE-{uuid.uuid4().hex[:8].upper()}",
        action="BRANCH_CREATED",
        entity_type="BRANCH",
        entity_id=str(new_branch.id),
        actor_id=current_user.id,
        actor_name=current_user.name,
        actor_role=current_user.role,
        branch_id=new_branch.id,
        new_value=f"Created branch {new_branch.name} ({new_branch.code})",
        reason="Super Admin branch creation",
        created_at=datetime.now(timezone.utc),
    )
    db.add(audit_entry)
    db.commit()

    return to_branch_response(new_branch)


@router.put("/{branch_id}", response_model=BranchItemResponse)
def update_branch(
    branch_id: str,
    req: BranchUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Updates branch details. Branch Code remains read-only.
    Super Admin only.
    """
    if current_user.role != "SUPER_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission Denied: Only Super Admin can update branch configurations.",
        )

    branch = find_branch(db, branch_id)
    if not branch:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Branch '{branch_id}' not found.",
        )

    old_values = f"name={branch.name}, city={branch.city}, target={branch.target_enrollments}, active={branch.active}"

    if req.name is not None:
        branch.name = req.name.strip()
    if req.address is not None:
        branch.address = req.address.strip()
    if req.city is not None:
        branch.city = req.city.strip()
    if req.state is not None:
        branch.state = req.state.strip()
    if req.pin_code is not None:
        branch.pin_code = req.pin_code.strip()
    if req.phone is not None:
        branch.phone = req.phone.strip()
    if req.email is not None:
        branch.email = req.email.strip() if req.email else None
    if req.target_enrollments is not None:
        if req.target_enrollments < 0:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Enrollment target cannot be negative.")
        branch.target_enrollments = req.target_enrollments
    if req.active is not None:
        branch.active = req.active

    db.commit()
    db.refresh(branch)

    new_values = f"name={branch.name}, city={branch.city}, target={branch.target_enrollments}, active={branch.active}"

    audit_entry = AuditLog(
        id=f"AUD-BR-UPDATE-{uuid.uuid4().hex[:8].upper()}",
        action="BRANCH_UPDATED",
        entity_type="BRANCH",
        entity_id=str(branch.id),
        actor_id=current_user.id,
        actor_name=current_user.name,
        actor_role=current_user.role,
        branch_id=branch.id,
        previous_value=old_values,
        new_value=new_values,
        reason="Super Admin configuration update",
        created_at=datetime.now(timezone.utc),
    )
    db.add(audit_entry)
    db.commit()

    return to_branch_response(branch)


@router.post("/{branch_id}/deactivate", response_model=BranchItemResponse)
def deactivate_branch(
    branch_id: str,
    req: BranchDeactivateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Safely deactivates a company branch.
    Requires a reason. Never cascade-deletes employees or applications.
    Super Admin only.
    """
    if current_user.role != "SUPER_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission Denied: Only Super Admin can deactivate branches.",
        )

    branch = find_branch(db, branch_id)
    if not branch:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Branch '{branch_id}' not found.",
        )

    reason_clean = req.reason.strip()
    if not reason_clean or len(reason_clean) < 5:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A substantive reason (at least 5 characters) is required to deactivate a branch.",
        )

    branch.active = False
    db.commit()
    db.refresh(branch)

    audit_entry = AuditLog(
        id=f"AUD-BR-DEACT-{uuid.uuid4().hex[:8].upper()}",
        action="BRANCH_DEACTIVATED",
        entity_type="BRANCH",
        entity_id=str(branch.id),
        actor_id=current_user.id,
        actor_name=current_user.name,
        actor_role=current_user.role,
        branch_id=branch.id,
        previous_value="active=True",
        new_value="active=False",
        reason=reason_clean,
        created_at=datetime.now(timezone.utc),
    )
    db.add(audit_entry)
    db.commit()

    return to_branch_response(branch)


@router.post("/{branch_id}/reactivate", response_model=BranchItemResponse)
def reactivate_branch(
    branch_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Reactivates a deactivated branch.
    Super Admin only.
    """
    if current_user.role != "SUPER_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission Denied: Only Super Admin can reactivate branches.",
        )

    branch = find_branch(db, branch_id)
    if not branch:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Branch '{branch_id}' not found.",
        )

    branch.active = True
    db.commit()
    db.refresh(branch)

    audit_entry = AuditLog(
        id=f"AUD-BR-REACT-{uuid.uuid4().hex[:8].upper()}",
        action="BRANCH_REACTIVATED",
        entity_type="BRANCH",
        entity_id=str(branch.id),
        actor_id=current_user.id,
        actor_name=current_user.name,
        actor_role=current_user.role,
        branch_id=branch.id,
        previous_value="active=False",
        new_value="active=True",
        reason="Super Admin branch reactivation",
        created_at=datetime.now(timezone.utc),
    )
    db.add(audit_entry)
    db.commit()

    return to_branch_response(branch)
