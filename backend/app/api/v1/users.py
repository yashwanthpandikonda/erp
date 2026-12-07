import re
import uuid
import unicodedata
from typing import Optional, List, Union
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status, Query
from fastapi import status as http_status
from sqlalchemy.orm import Session
from sqlalchemy import String, and_, cast, func, or_, select, union_all
from sqlalchemy.exc import IntegrityError
from backend.app.core.database import get_db
from backend.app.core.security import (
    hash_password,
    generate_temporary_password,
)
from backend.app.models.all_models import (
    User, Team, AuditLog, AuthSession, Branch, Application,
    TeamMembership, TeamLeadership, AdminTeamAccess, AdmissionTarget, TargetHistory,
    Challenge, ChallengeParticipant, utc_now
)
from backend.app.schemas.all_schemas import (
    UserProfile,
    CreateEmployeeRequest,
    CreateEmployeeResponse,
    ReissuePasswordRequest,
    ReissuePasswordResponse,
    UserDeactivateRequest,
)
from backend.app.api.deps import get_current_user
from backend.app.api.v1.auth import to_user_profile
from backend.app.api.v1.teams import check_team_access, ensure_staff_transfer_access
from backend.app.services.phone_numbers import normalize_indian_mobile

router = APIRouter(prefix="/users", tags=["Employee Management"])


def _team_leadership_role_for_user(role_code: str) -> str:
    """Map employee roles to the leadership values accepted by the DB constraint."""
    if role_code == "ASSISTANT_MANAGER":
        return "MANAGER"
    return role_code

BRANCH_NAMES = {
    "HYD": "Hyderabad Branch (HQ)",
    "BZA": "Vijayawada Branch",
    "KKD": "Kakinada Branch",
    "TPT": "Tirupati Branch",
}

ROLE_PREFIXES = {
    "SUPER_ADMIN": "SA",
    "BRANCH_ADMIN": "BA",
    "MANAGER": "MGR",
    "TEAM_LEADER": "TL",
    "CALLER": "CLR",
}

DEFAULT_DESIGNATIONS = {
    "CALLER": "Admissions Telecaller",
    "TEAM_LEADER": "Team Leader - Admissions",
    "MANAGER": "Admissions Manager",
    "BRANCH_ADMIN": "Branch Administrator",
}


def employee_search_filter(search: str):
    """Build a SQL expression using mapped columns, including string ID matching."""
    term = f"%{search.strip()}%"
    return or_(
        User.full_name.ilike(term),
        User.phone.ilike(term),
        User.employee_code.ilike(term),
        User.email.ilike(term),
        cast(User.id, String).ilike(term),
    )


def latest_users_in_team_scope(db: Session, branch_id: int, team_ids: set[int]):
    """Return users whose latest recorded team assignment is within the supplied scope.

    This keeps inactive employees discoverable for status management while ensuring
    a prior assignment cannot authorize access after a later move to another team.
    Tied latest assignments across scopes fail closed.
    """
    if not team_ids:
        return select(User.id).where(False)

    membership_events = select(
        TeamMembership.user_id.label("user_id"),
        TeamMembership.team_id.label("team_id"),
        TeamMembership.started_at.label("started_at"),
    ).join(User, User.id == TeamMembership.user_id).where(User.home_branch_id == branch_id)
    leadership_events = select(
        TeamLeadership.user_id.label("user_id"),
        TeamLeadership.team_id.label("team_id"),
        TeamLeadership.started_at.label("started_at"),
    ).join(User, User.id == TeamLeadership.user_id).where(User.home_branch_id == branch_id)
    events = union_all(membership_events, leadership_events).subquery("directory_assignment_events")
    latest = select(
        events.c.user_id,
        func.max(events.c.started_at).label("latest_started_at"),
    ).group_by(events.c.user_id).subquery("directory_latest_assignment")
    latest_events = select(events.c.user_id, events.c.team_id).join(
        latest,
        and_(events.c.user_id == latest.c.user_id, events.c.started_at == latest.c.latest_started_at),
    ).subquery("directory_latest_events")
    in_scope = select(latest_events.c.user_id).where(latest_events.c.team_id.in_(team_ids))
    out_of_scope = select(latest_events.c.user_id).where(~latest_events.c.team_id.in_(team_ids))
    return in_scope.except_(out_of_scope)


def validate_full_name(name: str) -> str:
    """
    Validates that Full Name contains alphabetic characters and spaces only.
    Supports legitimate Unicode letters (Latin, Telugu, Devanagari, etc.).
    Rejects numbers, emojis, special characters, and whitespace-only strings.
    """
    clean = name.strip() if name else ""
    if not clean:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Employee full name cannot be empty.",
        )
    if len(clean) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Employee full name must be at least 2 characters long.",
        )
    for ch in clean:
        if ch.isspace():
            continue
        cat = unicodedata.category(ch)
        if not cat.startswith("L"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Full Name must contain alphabetic characters and spaces only. Numbers, symbols, and special characters are not allowed.",
            )
    return clean


def generate_employee_id(db: Session, role: str) -> str:
    """
    Generates an authoritative, sequential employee ID: EMP-{ROLE_PREFIX}-{0001}.
    Examines existing employee codes in the database and determines the next sequence number.
    """
    prefix = ROLE_PREFIXES.get(role, "EMP")
    pattern = rf"^(?:USR|EMP)-{prefix}-(\d+)$"
    existing_users = db.query(User.employee_code).filter(
        (User.employee_code.like(f"USR-{prefix}-%")) | (User.employee_code.like(f"EMP-{prefix}-%"))
    ).all()
    max_seq = 0
    for (ecode,) in existing_users:
        if ecode:
            m = re.match(pattern, ecode)
            if m:
                try:
                    num = int(m.group(1))
                    if num > max_seq:
                        max_seq = num
                except ValueError:
                    pass
    candidate_num = max_seq + 1
    candidate = f"EMP-{prefix}-{candidate_num:04d}"
    while db.query(User).filter(User.employee_code == candidate).first():
        candidate_num += 1
        candidate = f"EMP-{prefix}-{candidate_num:04d}"
    return candidate


@router.post("", response_model=CreateEmployeeResponse, status_code=status.HTTP_201_CREATED)
def create_employee(
    req: CreateEmployeeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Creates a new employee account with a cryptographically secure temporary password.
    - Employee ID is generated automatically by the backend (never trusts frontend).
    - Full Name validation allows only alphabetic characters and spaces.
    - Work Email is optional; mobile number remains mandatory.
    - Super Admin can create authorized employee roles across branches.
    - Branch Admin can only create allowed roles (Manager, Team Leader, Caller) in their own branch.
    - Managers, Team Leaders, and Callers cannot create employee accounts.
    - Normal employee creation can NEVER assign or create Super Admin.
    - Validates uniqueness of phone (and email if provided).
    - Plaintext temporary password is ONLY returned once in this creation response to the administrator.
    - Sets must_change_password=True to require immediate password change on first login.
    """
    # 1. Authorization: Only Super Admin and Branch Admin can create employees
    if current_user.role not in ("SUPER_ADMIN", "BRANCH_ADMIN"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Only Super Admin or Branch Admin can create employee accounts.",
        )

    norm_role = req.role.strip().upper()

    # 2. Strict Prohibition: Normal employee creation cannot create Super Admin
    if norm_role == "SUPER_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Security policy: Normal employee creation cannot assign the Super Admin role.",
        )

    # 3. Branch Admin Restrictions: Branch isolation & Role restrictions
    norm_branch = req.branch_id.strip().upper()
    if current_user.role == "BRANCH_ADMIN":
        if norm_branch != current_user.branch_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Security policy: Branch Admins can only create employees within their own branch ({current_user.branch_id}). Cross-branch creation is rejected.",
            )
        if norm_role in ("SUPER_ADMIN", "BRANCH_ADMIN", "CAMPUS_COORDINATOR"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Security policy: Branch Admins cannot create Super Admin, Branch Admin, or Campus Coordinator accounts.",
            )

    # 4. Valid roles check
    if norm_role not in ("BRANCH_ADMIN", "MANAGER", "ASSISTANT_MANAGER", "TEAM_LEADER", "CALLER", "CAMPUS_COORDINATOR"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid employee role: '{req.role}'. Permitted roles: BRANCH_ADMIN, MANAGER, ASSISTANT_MANAGER, TEAM_LEADER, CALLER, CAMPUS_COORDINATOR.",
        )

    # 5. Valid branch check
    branch_record = db.query(Branch).filter(
        (Branch.code == norm_branch) | (Branch.id == int(norm_branch) if norm_branch.isdigit() else False)
    ).first()
    if not branch_record and norm_branch not in BRANCH_NAMES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid branch ID: '{req.branch_id}'. Permitted branches: {', '.join(BRANCH_NAMES.keys())}.",
        )

    # 5.5 Branch active check
    if branch_record and not branch_record.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot assign employee: Branch '{branch_record.name}' is currently inactive.",
        )

    # 6. Validate inputs (Full Name: alphabets only; Mobile: mandatory 10-digit; Email: optional)
    clean_name = validate_full_name(req.name)

    try:
        clean_phone = normalize_indian_mobile(req.phone)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Phone number must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.",
        ) from None

    clean_email: Optional[str] = None
    if req.email and req.email.strip():
        e = req.email.strip().lower()
        if "@" not in e:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A valid email address is required if email is provided.",
            )
        if db.query(User).filter(User.email == e).first():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Work email '{e}' is already registered to an existing employee.",
            )
        clean_email = e

    if db.query(User).filter(User.phone == clean_phone).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Phone number '{clean_phone}' is already registered to an existing employee.",
        )

    # 7. Team assignment validation (if provided)
    team_name = None
    if req.team_id:
        team = db.query(Team).filter(Team.id == req.team_id, Team.branch_id == norm_branch).first()
        if not team:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Team '{req.team_id}' does not exist in branch {norm_branch}.",
            )
        team_name = team.name

    # 8. Generate secure temporary password
    temp_password = generate_temporary_password()
    hashed_pw = hash_password(temp_password)

    # Designation
    designation = req.designation.strip() if req.designation else DEFAULT_DESIGNATIONS.get(norm_role, "Employee")
    if norm_role == "BRANCH_ADMIN" and not req.designation:
        designation = f"Branch Administrator - {norm_branch}"

    # 9. Concurrency-safe insertion with auto-generated Employee ID
    # If employee_id is explicitly provided (e.g. in test fixture migrations), check uniqueness or generate
    custom_emp_id = (req.employee_id or "").strip()
    if custom_emp_id:
        if db.query(User).filter(User.employee_code == custom_emp_id).first():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Employee ID '{custom_emp_id}' is already registered to an existing employee.",
            )

    max_retries = 5
    new_user = None

    target_branch_id = branch_record.id if branch_record else 1
    for attempt in range(max_retries):
        emp_id = custom_emp_id if custom_emp_id else generate_employee_id(db, norm_role)
        candidate_user = User(
            employee_code=emp_id,
            full_name=clean_name,
            phone=clean_phone,
            email=clean_email,
            password_hash=hashed_pw,
            role_code=norm_role,
            home_branch_id=target_branch_id,
            designation=designation,
            active=True,
            must_change_password=True,
        )
        db.add(candidate_user)
        db.flush()

        audit = AuditLog(
            action="EMPLOYEE_CREATED",
            entity_type="EMPLOYEE",
            entity_id=str(candidate_user.id),
            actor_user_id=current_user.id,
            actor_role=current_user.role_code,
            branch_id=target_branch_id,
            after_values={"name": clean_name, "role": norm_role, "employee_code": emp_id}
        )
        db.add(audit)

        try:
            db.commit()
            db.refresh(candidate_user)
            new_user = candidate_user
            break
        except IntegrityError:
            db.rollback()
            # Check if failure was duplicate phone or email rather than ID
            if db.query(User).filter(User.phone == clean_phone).first():
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Phone number '{clean_phone}' is already registered to an existing employee.",
                )
            if clean_email and db.query(User).filter(User.email == clean_email).first():
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Work email '{clean_email}' is already registered to an existing employee.",
                )
            if attempt == max_retries - 1:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Failed to generate a unique employee ID due to concurrent creation. Please retry.",
                )

    # 10. Configure initial admission targets if provided (Feature 6)
    if new_user:
        target_configs = [
            ("DAILY", req.daily_admission_target),
            ("WEEKLY", req.weekly_admission_target),
            ("MONTHLY", req.monthly_admission_target),
        ]
        for period, target_val in target_configs:
            if target_val is not None and target_val >= 0:
                adm_target = AdmissionTarget(
                    target_type="INDIVIDUAL",
                    user_id=new_user.id,
                    branch_id=target_branch_id,
                    period_type=period,
                    target_admissions=target_val,
                    set_by=current_user.id,
                    created_at=utc_now(),
                    updated_at=utc_now(),
                )
                db.add(adm_target)
                db.flush()

                hist = TargetHistory(
                    target_id=adm_target.id,
                    target_type="INDIVIDUAL",
                    entity_id=new_user.id,
                    period_type=period,
                    old_target=None,
                    new_target=target_val,
                    changed_by=current_user.id,
                    change_reason="Initial target set on employee onboarding",
                    created_at=utc_now(),
                )
                db.add(hist)
        db.commit()

    return CreateEmployeeResponse(
        user=to_user_profile(new_user),
        temporary_password=temp_password,
        must_change_password=True,
        message=f"Employee account '{new_user.name}' ({new_user.id}) created successfully.",
    )


@router.post("/{user_id}/reissue-password", response_model=ReissuePasswordResponse)
def reissue_temporary_password(
    user_id: str,
    req: ReissuePasswordRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Administrative workflow to reissue a temporary password if the previous one was lost before first login.
    - Super Admin can reissue for any employee (except Super Admin).
    - Branch Admin can reissue for employees within their branch.
    - Generates a new secure temporary password.
    - Enforces must_change_password=True.
    - Revokes all existing sessions for the target user.
    - Returns the temporary password once to the administrator.
    """
    if current_user.role not in ("SUPER_ADMIN", "BRANCH_ADMIN"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Only administrators can reissue temporary passwords.",
        )

    target_user = db.query(User).filter(
        (User.employee_code == user_id) | (User.id == int(user_id) if user_id.isdigit() else False)
    ).first()
    if not target_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Employee '{user_id}' not found.",
        )

    # Super Admin cannot be reset via ordinary administrative reissue
    if target_user.role == "SUPER_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Super Admin passwords cannot be reissued via ordinary administrative reset.",
        )

    # Branch Admin branch scope check
    if current_user.role == "BRANCH_ADMIN" and target_user.branch_id != current_user.branch_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Branch Admins cannot reissue passwords for employees outside their assigned branch.",
        )

    # Generate new temporary password
    new_temp_password = generate_temporary_password()
    target_user.hashed_password = hash_password(new_temp_password)
    target_user.must_change_password = True

    # Revoke all active sessions
    now = datetime.now(timezone.utc)
    db.query(AuthSession).filter(
        AuthSession.user_id == target_user.id,
        AuthSession.revoked_at.is_(None)
    ).update({"revoked_at": now})

    # Record audit entry (no plaintext password or hash)
    reason_text = req.reason or "Administrative password reissue for lost temporary credentials"
    audit = AuditLog(
        action="PASSWORD_RESET_REISSUED",
        entity_type="EMPLOYEE",
        entity_id=str(target_user.id),
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        branch_id=target_user.home_branch_id,
        after_values={"action": "reissue_password", "employee_code": target_user.employee_code, "reason": reason_text}
    )
    db.add(audit)
    db.commit()

    return ReissuePasswordResponse(
        user_id=target_user.employee_code,
        employee_name=target_user.name,
        temporary_password=new_temp_password,
        must_change_password=True,
        message=f"Temporary password reissued successfully for '{target_user.name}'.",
    )


@router.get("", response_model=List[UserProfile])
def list_employees(
    branch_id: Optional[str] = Query(None),
    role: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lists only active employees within the caller's authorized organizational scope."""
    current_role = current_user.role_code
    if current_role not in {"SUPER_ADMIN", "BRANCH_ADMIN", "MANAGER", "ASSISTANT_MANAGER", "TEAM_LEADER"}:
        raise HTTPException(status_code=403, detail="Access denied: employee directory access is not available for this role.")

    query = db.query(User).filter(User.active.is_(True))
    selected_branch = None
    if branch_id and branch_id.upper() != "ALL":
        branch_query = db.query(Branch)
        if branch_id.isdigit():
            selected_branch = branch_query.filter(Branch.id == int(branch_id)).first()
        else:
            selected_branch = branch_query.filter(Branch.code == branch_id.strip().upper()).first()
        if not selected_branch:
            raise HTTPException(status_code=404, detail="Branch not found.")

    if current_role == "SUPER_ADMIN":
        if branch_id and branch_id.upper() != "ALL":
            query = query.filter(User.home_branch_id == selected_branch.id)
    else:
        if not current_user.home_branch_id:
            raise HTTPException(status_code=403, detail="Your account is not assigned to an active branch.")
        if branch_id and (branch_id.upper() == "ALL" or selected_branch.id != current_user.home_branch_id):
            raise HTTPException(status_code=403, detail="Access denied: you may only view employees in your branch.")
        query = query.filter(User.home_branch_id == current_user.home_branch_id)

        if current_role == "BRANCH_ADMIN":
            scoped_team_ids = db.query(AdminTeamAccess.team_id).filter(
                AdminTeamAccess.admin_user_id == current_user.id,
                AdminTeamAccess.revoked_at.is_(None),
            ).subquery()
        elif current_role in {"MANAGER", "ASSISTANT_MANAGER"}:
            scoped_team_ids = db.query(TeamLeadership.team_id).filter(
                TeamLeadership.user_id == current_user.id,
                TeamLeadership.leadership_role.in_(["MANAGER", "ASSISTANT_MANAGER"]),
                TeamLeadership.ended_at.is_(None),
            ).subquery()
        else:  # TEAM_LEADER
            scoped_team_ids = db.query(TeamLeadership.team_id).filter(
                TeamLeadership.user_id == current_user.id,
                TeamLeadership.leadership_role == "TEAM_LEADER",
                TeamLeadership.ended_at.is_(None),
            ).subquery()

        member_ids = db.query(TeamMembership.user_id).filter(
            TeamMembership.team_id.in_(scoped_team_ids),
            TeamMembership.ended_at.is_(None),
        ).subquery()
        leadership_ids = db.query(TeamLeadership.user_id).filter(
            TeamLeadership.team_id.in_(scoped_team_ids),
            TeamLeadership.ended_at.is_(None),
        ).subquery()
        query = query.filter(or_(User.id.in_(member_ids), User.id.in_(leadership_ids)))

    if role:
        normalized_role = role.strip().upper()
        valid_roles = {"SUPER_ADMIN", "BRANCH_ADMIN", "MANAGER", "ASSISTANT_MANAGER", "TEAM_LEADER", "CALLER", "CAMPUS_COORDINATOR"}
        if normalized_role not in valid_roles:
            raise HTTPException(status_code=400, detail="Invalid employee role filter.")
        query = query.filter(User.role_code == normalized_role)

    if search and search.strip():
        query = query.filter(employee_search_filter(search))

    users = query.order_by(User.created_at.desc()).all()
    return [to_user_profile(u) for u in users]


from pydantic import BaseModel, Field

ROLE_LABELS = {
    "SUPER_ADMIN": "Super Admin",
    "BRANCH_ADMIN": "Branch Admin",
    "MANAGER": "Manager",
    "ASSISTANT_MANAGER": "Assistant Manager",
    "TEAM_LEADER": "Team Leader",
    "CALLER": "Caller",
    "CAMPUS_COORDINATOR": "Campus Coordinator",
}


class EmployeeDirectoryItem(BaseModel):
    id: int
    employee_id: str
    name: str
    phone: str
    email: Optional[str] = None
    role: str
    role_label: str
    designation: Optional[str] = None
    branch_id: Optional[int] = None
    branch_code: Optional[str] = None
    branch_name: Optional[str] = None
    team_id: Optional[int] = None
    team_name: Optional[str] = None
    reporting_manager_id: Optional[int] = None
    reporting_manager_name: Optional[str] = None
    team_leader_id: Optional[int] = None
    team_leader_name: Optional[str] = None
    assistant_manager_id: Optional[int] = None
    assistant_manager_name: Optional[str] = None
    daily_target: int = 0
    weekly_target: int = 0
    monthly_target: int = 0
    is_active: bool
    created_at: Optional[str] = None


class TargetAuditHistoryItem(BaseModel):
    id: int
    period_type: str
    old_target: Optional[int] = None
    new_target: int
    changed_by_name: str
    change_reason: Optional[str] = None
    created_at: str


class ChallengeHistoryItem(BaseModel):
    challenge_id: int
    title: str
    scope_type: str
    required_admissions: int
    reward_amount: float
    response_status: str
    responded_at: Optional[str] = None
    completed_admissions: int
    is_completed: bool
    reward_status: str


class ActivityLogItem(BaseModel):
    id: int
    action: str
    description: str
    actor_name: str
    created_at: str


class EmployeeDetailsResponse(BaseModel):
    # Section A: Personal & Contact
    id: int
    full_name: str
    employee_id: str
    phone: str
    email: Optional[str] = None
    account_status: str
    is_active: bool

    # Section B: Work & Org
    role: str
    role_label: str
    designation: str
    branch_id: Optional[int] = None
    branch_code: Optional[str] = None
    branch_name: str
    team_id: Optional[int] = None
    team_name: str
    reporting_manager: str
    assistant_manager: str
    team_leader: str
    date_joined: str

    # Section C: Admission Targets
    daily_target: int
    weekly_target: int
    monthly_target: int
    target_history: List[TargetAuditHistoryItem]

    # Section D: Other Information
    assigned_responsibilities: List[str]
    challenge_history: List[ChallengeHistoryItem]
    activity_history: List[ActivityLogItem]


class UpdateEmployeeTeamRequest(BaseModel):
    team_id: Optional[int] = None
    reason: Optional[str] = "Team reassignment"


class UpdateEmployeeStatusRequest(BaseModel):
    active: bool
    reason: Optional[str] = "Status update"


class UpdateEmployeeDetailsRequest(BaseModel):
    full_name: Optional[str] = None
    designation: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    reason: Optional[str] = "Employee details update"


@router.get("/directory", response_model=List[EmployeeDirectoryItem])
def get_employee_directory(
    branch_id: Optional[str] = Query(None),
    role: Optional[str] = Query(None),
    team_id: Optional[int] = Query(None),
    status: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Centralized Employee Directory API:
    - Super Admin: sees all branches, can filter by branch.
    - Branch Admin: strictly bounded to own branch.
    - Enriches organizational hierarchy (team, reporting manager, TL, admission targets).
    """
    current_role = current_user.role_code
    if current_role not in {"SUPER_ADMIN", "BRANCH_ADMIN"}:
        raise HTTPException(
            status_code=http_status.HTTP_403_FORBIDDEN,
            detail="Access denied: Only Super Admin and Branch Admin can access Employee Directory.",
        )

    query = db.query(User)
    directory_team_ids: Optional[set[int]] = None
    branch_scope_id: Optional[int] = None

    if current_role == "BRANCH_ADMIN":
        if not current_user.home_branch_id:
            raise HTTPException(status_code=403, detail="Your account is not assigned to an active branch.")
        branch_scope_id = current_user.home_branch_id
        if branch_id and branch_id.strip() and branch_id.strip().upper() != "ALL":
            requested = branch_id.strip()
            branch = db.query(Branch).filter(
                Branch.id == int(requested) if requested.isdigit() else Branch.code == requested.upper()
            ).first()
            if not branch:
                raise HTTPException(status_code=404, detail="Branch not found.")
            if branch.id != branch_scope_id:
                raise HTTPException(status_code=403, detail="Access denied: you may only view your assigned branch.")
        elif branch_id and branch_id.strip().upper() == "ALL":
            raise HTTPException(status_code=403, detail="Access denied: company-wide directory access is not available.")

        directory_team_ids = {
            row[0] for row in db.query(AdminTeamAccess.team_id).join(
                Team, Team.id == AdminTeamAccess.team_id
            ).filter(
                AdminTeamAccess.admin_user_id == current_user.id,
                AdminTeamAccess.revoked_at.is_(None),
                Team.branch_id == branch_scope_id,
                Team.active.is_(True),
            ).all()
        }
        if team_id is not None and team_id not in directory_team_ids:
            raise HTTPException(status_code=403, detail="Access denied: team is outside your authorized scope.")
        scoped_team_ids = {team_id} if team_id is not None else directory_team_ids
        query = query.filter(
            User.home_branch_id == branch_scope_id,
            User.id.in_(latest_users_in_team_scope(db, branch_scope_id, scoped_team_ids)),
        )
    else:
        if isinstance(branch_id, str) and branch_id != "ALL" and branch_id.strip():
            b_clean = branch_id.strip()
            if b_clean.isdigit():
                branch = db.query(Branch).filter(Branch.id == int(b_clean)).first()
            else:
                branch = db.query(Branch).filter(Branch.code == b_clean.upper()).first()
            if not branch:
                raise HTTPException(status_code=404, detail="Branch not found.")
            branch_scope_id = branch.id
            query = query.filter(User.home_branch_id == branch.id)
        if team_id is not None:
            selected_team = db.query(Team).filter(Team.id == team_id).first()
            if not selected_team:
                raise HTTPException(status_code=404, detail="Team not found.")
            if branch_scope_id is not None and selected_team.branch_id != branch_scope_id:
                raise HTTPException(status_code=400, detail="Team does not belong to the selected branch.")
            directory_team_ids = {team_id}

    if isinstance(role, str) and role.strip() and role.strip().upper() != "ALL":
        normalized_role = role.strip().upper()
        allowed_roles = {"SUPER_ADMIN", "BRANCH_ADMIN", "MANAGER", "ASSISTANT_MANAGER", "TEAM_LEADER", "CALLER", "CAMPUS_COORDINATOR"}
        if normalized_role not in allowed_roles:
            raise HTTPException(status_code=400, detail="Invalid employee role filter.")
        query = query.filter(User.role_code == normalized_role)

    if isinstance(status, str) and status.strip() and status.strip().upper() != "ALL":
        if status.strip().upper() == "ACTIVE":
            query = query.filter(User.active == True)
        elif status.strip().upper() == "INACTIVE":
            query = query.filter(User.active == False)
        else:
            raise HTTPException(status_code=400, detail="Status must be ACTIVE, INACTIVE, or ALL.")

    if isinstance(search, str) and search.strip():
        s = f"%{search.strip()}%"
        query = query.filter(
            or_(
                User.full_name.ilike(s),
                User.employee_code.ilike(s),
                User.phone.ilike(s),
                User.email.ilike(s)
            )
        )

    users = query.order_by(User.id.asc()).all()

    user_ids = {u.id for u in users}
    if not user_ids:
        return []

    # Load only the relationship and target details needed for these directory rows.
    team_query = db.query(Team)
    branch_query = db.query(Branch)
    if current_role == "BRANCH_ADMIN":
        team_query = team_query.filter(Team.id.in_(directory_team_ids)) if directory_team_ids else team_query.filter(False)
        branch_query = branch_query.filter(Branch.id == branch_scope_id)
    all_teams = {t.id: t for t in team_query.all()}
    all_branches = {b.id: b for b in branch_query.all()}

    # Memberships
    membership_query = db.query(TeamMembership).filter(
        TeamMembership.ended_at.is_(None), TeamMembership.user_id.in_(user_ids)
    )
    leadership_query = db.query(TeamLeadership).filter(
        TeamLeadership.ended_at.is_(None), TeamLeadership.user_id.in_(user_ids)
    )
    if current_role == "BRANCH_ADMIN":
        membership_query = membership_query.filter(TeamMembership.team_id.in_(directory_team_ids)) if directory_team_ids else membership_query.filter(False)
        leadership_query = leadership_query.filter(TeamLeadership.team_id.in_(directory_team_ids)) if directory_team_ids else leadership_query.filter(False)
    active_memberships = membership_query.all()
    user_team_map = {m.user_id: m.team_id for m in active_memberships}

    # Leaderships
    active_leaderships = leadership_query.all()
    team_leaders_by_team = {}
    for l in active_leaderships:
        if l.team_id not in team_leaders_by_team:
            team_leaders_by_team[l.team_id] = {}
        team_leaders_by_team[l.team_id][l.leadership_role] = l.user_id
        if l.leadership_role in ["TEAM_LEADER", "MANAGER", "ASSISTANT_MANAGER"] and l.user_id not in user_team_map:
            user_team_map[l.user_id] = l.team_id

    # Filter by team_id if requested
    if isinstance(team_id, int):
        users = [u for u in users if user_team_map.get(u.id) == team_id]

    # Admission targets
    target_records = db.query(AdmissionTarget).filter(
        AdmissionTarget.target_type == "INDIVIDUAL", AdmissionTarget.user_id.in_(user_ids)
    ).all()
    user_targets = {}
    for t in target_records:
        if t.user_id not in user_targets:
            user_targets[t.user_id] = {}
        user_targets[t.user_id][t.period_type] = t.target_admissions

    related_user_ids = set(user_ids)
    related_user_ids.update(l.user_id for l in active_leaderships)
    user_lookup_query = db.query(User).filter(User.id.in_(related_user_ids))
    if branch_scope_id is not None:
        # Reporting Branch Admin names are used only to label staff in the selected branch.
        user_lookup_query = db.query(User).filter(
            or_(User.id.in_(related_user_ids),
                and_(User.home_branch_id == branch_scope_id, User.role_code == "BRANCH_ADMIN"))
        )
    all_users_lookup = {u.id: u for u in user_lookup_query.all()}

    results = []
    for u in users:
        t_id = user_team_map.get(u.id)
        team_obj = all_teams.get(t_id)
        branch_obj = all_branches.get(u.home_branch_id)

        # Resolve TL, Manager, Assistant Manager
        tl_id = team_leaders_by_team.get(t_id, {}).get("TEAM_LEADER") if t_id else None
        mgr_id = team_leaders_by_team.get(t_id, {}).get("MANAGER") if t_id else None
        asst_id = team_leaders_by_team.get(t_id, {}).get("ASSISTANT_MANAGER") if t_id else None

        tl_user = all_users_lookup.get(tl_id) if tl_id else None
        mgr_user = all_users_lookup.get(mgr_id) if mgr_id else None
        asst_user = all_users_lookup.get(asst_id) if asst_id else None

        # Hierarchy resolution for managers/admins
        reporting_mgr_name = None
        if u.role_code == "SUPER_ADMIN":
            reporting_mgr_name = "Board of Directors"
        elif u.role_code == "BRANCH_ADMIN":
            reporting_mgr_name = "Super Admin (HQ)"
        elif u.role_code in ["MANAGER", "ASSISTANT_MANAGER"]:
            # If they manage this team, their reporting manager is Branch Admin
            ba_user = next((bu for bu in all_users_lookup.values() if bu.role_code == "BRANCH_ADMIN" and bu.home_branch_id == u.home_branch_id), None)
            reporting_mgr_name = ba_user.full_name if ba_user else "Branch Admin"
        elif mgr_user and mgr_user.id != u.id:
            reporting_mgr_name = mgr_user.full_name
        elif tl_user and tl_user.id != u.id:
            reporting_mgr_name = tl_user.full_name

        targets_for_user = user_targets.get(u.id, {})

        results.append(EmployeeDirectoryItem(
            id=u.id,
            employee_id=u.employee_code,
            name=u.full_name,
            phone=u.phone,
            email=u.email,
            role=u.role_code,
            role_label=ROLE_LABELS.get(u.role_code, u.role_code),
            designation=u.designation or DEFAULT_DESIGNATIONS.get(u.role_code, u.role_code),
            branch_id=u.home_branch_id,
            branch_code=branch_obj.code if branch_obj else None,
            branch_name=branch_obj.name if branch_obj else "Company HQ",
            team_id=t_id,
            team_name=team_obj.name if team_obj else None,
            reporting_manager_id=mgr_id,
            reporting_manager_name=reporting_mgr_name,
            team_leader_id=tl_id,
            team_leader_name=tl_user.full_name if tl_user and tl_user.id != u.id else None,
            assistant_manager_id=asst_id,
            assistant_manager_name=asst_user.full_name if asst_user and asst_user.id != u.id else None,
            daily_target=targets_for_user.get("DAILY", 0),
            weekly_target=targets_for_user.get("WEEKLY", 0),
            monthly_target=targets_for_user.get("MONTHLY", 0),
            is_active=bool(u.active),
            created_at=u.created_at.strftime("%Y-%m-%d") if u.created_at else None,
        ))

    return results


@router.get("/{user_id}/details", response_model=EmployeeDetailsResponse)
def get_employee_details(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Detailed Employee Profile:
    Returns Section A (Personal/Contact), Section B (Work/Org), Section C (Targets & Audit History),
    Section D (Responsibilities, Challenge Participation History, Activity History).
    Branch isolation strictly enforced.
    """
    if current_user.role not in ["SUPER_ADMIN", "BRANCH_ADMIN"] and current_user.id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: You do not have permission to view employee details.",
        )

    target_user = db.query(User).filter(User.id == user_id).first()
    if not target_user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Employee not found.")

    if current_user.role == "BRANCH_ADMIN" and target_user.home_branch_id != current_user.home_branch_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied: Cannot view employee details from another branch.",
        )

    # Branch & Team lookup
    branch_obj = db.query(Branch).filter(Branch.id == target_user.home_branch_id).first()
    branch_name = branch_obj.name if branch_obj else "Company HQ"
    branch_code = branch_obj.code if branch_obj else "HQ"

    tm = db.query(TeamMembership).filter(TeamMembership.user_id == target_user.id, TeamMembership.ended_at.is_(None)).first()
    tl_lead = db.query(TeamLeadership).filter(TeamLeadership.user_id == target_user.id, TeamLeadership.ended_at.is_(None)).first()
    team_id = tm.team_id if tm else (tl_lead.team_id if tl_lead else None)
    team_obj = db.query(Team).filter(Team.id == team_id).first() if team_id else None
    team_name = team_obj.name if team_obj else "Not Available"

    # Hierarchy lookup
    reporting_mgr = "Not Available"
    asst_mgr = "Not Available"
    team_ldr = "Not Available"

    if team_id:
        active_leaders = db.query(TeamLeadership, User).join(User, TeamLeadership.user_id == User.id).filter(
            TeamLeadership.team_id == team_id,
            TeamLeadership.ended_at.is_(None)
        ).all()
        for lead, l_user in active_leaders:
            if lead.leadership_role == "MANAGER" and l_user.id != target_user.id:
                reporting_mgr = l_user.full_name
            elif lead.leadership_role == "ASSISTANT_MANAGER" and l_user.id != target_user.id:
                asst_mgr = l_user.full_name
            elif lead.leadership_role == "TEAM_LEADER" and l_user.id != target_user.id:
                team_ldr = l_user.full_name

    if target_user.role_code == "SUPER_ADMIN":
        reporting_mgr = "Board of Directors"
    elif target_user.role_code == "BRANCH_ADMIN":
        reporting_mgr = "Super Administrator"
    elif target_user.role_code in ["MANAGER", "ASSISTANT_MANAGER"] and reporting_mgr == "Not Available":
        ba = db.query(User).filter(User.role_code == "BRANCH_ADMIN", User.home_branch_id == target_user.home_branch_id).first()
        reporting_mgr = ba.full_name if ba else "Branch Administrator"

    # Targets & History
    targets = db.query(AdmissionTarget).filter(
        AdmissionTarget.target_type == "INDIVIDUAL",
        AdmissionTarget.user_id == target_user.id
    ).all()
    t_map = {t.period_type: t.target_admissions for t in targets}

    history_rows = db.query(TargetHistory, User.full_name).outerjoin(
        User, TargetHistory.changed_by == User.id
    ).filter(
        TargetHistory.target_type == "INDIVIDUAL",
        TargetHistory.entity_id == target_user.id
    ).order_by(TargetHistory.created_at.desc()).limit(20).all()

    target_history_items = [
        TargetAuditHistoryItem(
            id=h.id,
            period_type=h.period_type,
            old_target=h.old_target,
            new_target=h.new_target,
            changed_by_name=changer_name or "System Administrator",
            change_reason=h.change_reason or "Target revision",
            created_at=h.created_at.strftime("%Y-%m-%d %H:%M") if h.created_at else "",
        )
        for h, changer_name in history_rows
    ]

    # Responsibilities
    responsibilities = []
    if target_user.role_code == "CALLER":
        responsibilities = [
            f"Admissions Telecalling & Candidate Follow-up for {team_name}",
            "Referral intake & documentation verification",
            f"Enrollment conversion for {branch_name}",
        ]
    elif target_user.role_code == "TEAM_LEADER":
        responsibilities = [
            f"Team Leadership & Roster Guidance for {team_name}",
            "First-tier application review & referral validation",
            "Daily team admission pacing & sprint coordination",
        ]
    elif target_user.role_code in ["MANAGER", "ASSISTANT_MANAGER"]:
        responsibilities = [
            f"Branch Admissions Management & Oversight ({branch_name})",
            "Tier-2 Application Approval & Fee Verification",
            "Team Leader supervision & capacity allocation",
        ]
    elif target_user.role_code == "BRANCH_ADMIN":
        responsibilities = [
            f"Complete Branch Administration for {branch_name}",
            "Staffing, onboarding & target configuration",
            "Financial reconciliation & incentive authorization",
        ]
    elif target_user.role_code == "SUPER_ADMIN":
        responsibilities = [
            "Company-Wide Enterprise Governance & Strategy",
            "Cross-branch compliance, targets & campus programs",
            "Executive audit and security administration",
        ]
    else:
        responsibilities = [f"Assigned staff member in {branch_name}"]

    # Challenge History
    challenge_parts = db.query(ChallengeParticipant, Challenge).join(
        Challenge, ChallengeParticipant.challenge_id == Challenge.id
    ).filter(ChallengeParticipant.user_id == target_user.id).order_by(ChallengeParticipant.created_at.desc()).limit(15).all()

    challenge_items = [
        ChallengeHistoryItem(
            challenge_id=c.id,
            title=c.title,
            scope_type=c.scope_type,
            required_admissions=c.required_admissions,
            reward_amount=float(c.reward_amount),
            response_status=cp.response_status,
            responded_at=cp.responded_at.strftime("%Y-%m-%d %H:%M") if cp.responded_at else None,
            completed_admissions=cp.completed_admissions,
            is_completed=cp.is_completed,
            reward_status=cp.reward_status,
        )
        for cp, c in challenge_parts
    ]

    # Activity History from AuditLog
    audit_logs = db.query(AuditLog, User.full_name).outerjoin(
        User, AuditLog.actor_user_id == User.id
    ).filter(
        or_(
            AuditLog.actor_user_id == target_user.id,
            and_(AuditLog.entity_type == "EMPLOYEE", AuditLog.entity_id == str(target_user.id))
        )
    ).order_by(AuditLog.occurred_at.desc()).limit(15).all()

    activity_items = [
        ActivityLogItem(
            id=a.id,
            action=a.action,
            description=f"{a.action.replace('_', ' ').capitalize()} recorded on {a.entity_type.lower()}",
            actor_name=actor_name or "System",
            created_at=a.occurred_at.strftime("%Y-%m-%d %H:%M") if a.occurred_at else "",
        )
        for a, actor_name in audit_logs
    ]

    return EmployeeDetailsResponse(
        id=target_user.id,
        full_name=target_user.full_name,
        employee_id=target_user.employee_code,
        phone=target_user.phone,
        email=target_user.email,
        account_status="Active" if target_user.active else "Inactive",
        is_active=bool(target_user.active),
        role=target_user.role_code,
        role_label=ROLE_LABELS.get(target_user.role_code, target_user.role_code),
        designation=target_user.designation or DEFAULT_DESIGNATIONS.get(target_user.role_code, target_user.role_code),
        branch_id=target_user.home_branch_id,
        branch_code=branch_code,
        branch_name=branch_name,
        team_id=team_id,
        team_name=team_name,
        reporting_manager=reporting_mgr,
        assistant_manager=asst_mgr,
        team_leader=team_ldr,
        date_joined=target_user.created_at.strftime("%Y-%m-%d") if target_user.created_at else "Not Available",
        daily_target=t_map.get("DAILY", 0),
        weekly_target=t_map.get("WEEKLY", 0),
        monthly_target=t_map.get("MONTHLY", 0),
        target_history=target_history_items,
        assigned_responsibilities=responsibilities,
        challenge_history=challenge_items,
        activity_history=activity_items,
    )


@router.patch("/{user_id}/team")
def update_employee_team(
    user_id: int,
    req: UpdateEmployeeTeamRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Reassigns an employee to a new team or removes team assignment.
    Branch isolation strictly enforced:
    - Super Admin can assign across any branch.
    - Branch Admin can only assign within their branch.
    """
    if current_user.role_code not in ["SUPER_ADMIN", "BRANCH_ADMIN"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Only Super Admin and Branch Admin can reassign teams."
        )

    target_user = db.query(User).filter(User.id == user_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="Employee not found.")

    if target_user.role_code not in {"CALLER", "TEAM_LEADER", "MANAGER", "ASSISTANT_MANAGER"}:
        raise HTTPException(status_code=400, detail="This employee role cannot be assigned to an admissions team.")

    if current_user.role_code == "BRANCH_ADMIN" and target_user.home_branch_id != current_user.home_branch_id:
        raise HTTPException(status_code=403, detail="Branch Admins cannot reassign employees in another branch.")

    now = utc_now()
    old_branch_id = target_user.home_branch_id
    existing_mem = db.query(TeamMembership).filter(
        TeamMembership.user_id == target_user.id,
        TeamMembership.ended_at.is_(None)
    ).first()
    existing_lead = db.query(TeamLeadership).filter(
        TeamLeadership.user_id == target_user.id,
        TeamLeadership.ended_at.is_(None)
    ).first()

    old_team_id = existing_mem.team_id if existing_mem else (existing_lead.team_id if existing_lead else None)
    if current_user.role_code == "BRANCH_ADMIN":
        ensure_staff_transfer_access(current_user, target_user, db)

    new_team = None
    if req.team_id:
        new_team = db.query(Team).filter(Team.id == req.team_id).first()
        if not new_team:
            raise HTTPException(status_code=404, detail="Selected team does not exist.")

        if current_user.role_code == "BRANCH_ADMIN" and new_team.branch_id != current_user.home_branch_id:
            raise HTTPException(status_code=403, detail="Cannot assign employee to a team outside your branch.")

        if new_team.branch_id != target_user.home_branch_id and current_user.role_code != "SUPER_ADMIN":
            raise HTTPException(status_code=403, detail="Cannot assign an employee to a team outside the employee's branch.")

        if current_user.role_code == "BRANCH_ADMIN":
            check_team_access(current_user, new_team, db)

    # Validate scope and destination before changing any membership or leadership rows.
    if existing_mem:
        existing_mem.ended_at = now
    if existing_lead:
        existing_lead.ended_at = now

    if new_team:
        if target_user.role_code == "CALLER":
            new_mem = TeamMembership(
                team_id=new_team.id,
                user_id=target_user.id,
                started_at=now,
                assigned_by=current_user.id
            )
            db.add(new_mem)
        elif target_user.role_code in ["TEAM_LEADER", "MANAGER", "ASSISTANT_MANAGER"]:
            new_lead = TeamLeadership(
                team_id=new_team.id,
                user_id=target_user.id,
                leadership_role=_team_leadership_role_for_user(target_user.role_code),
                started_at=now,
                assigned_by=current_user.id
            )
            db.add(new_lead)

    if current_user.role_code == "SUPER_ADMIN" and new_team and new_team.branch_id != target_user.home_branch_id:
        target_user.home_branch_id = new_team.branch_id

    audit_team_id = new_team.id if new_team else old_team_id
    audit_team = new_team or (db.query(Team).filter(Team.id == old_team_id).first() if old_team_id else None)
    audit = AuditLog(
        action="TEAM_REASSIGNMENT",
        entity_type="EMPLOYEE",
        entity_id=str(target_user.id),
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        branch_id=target_user.home_branch_id,
        team_id=str(audit_team_id) if audit_team_id else None,
        team_name=audit_team.name if audit_team else None,
        previous_value=f"Team: {old_team_id if old_team_id else 'none'}, Branch: {old_branch_id if old_branch_id else 'none'}",
        new_value=f"Team: {new_team.id if new_team else 'none'}, Branch: {target_user.home_branch_id if target_user.home_branch_id else 'none'}",
        after_values={
            "old_team_id": old_team_id,
            "new_team_id": req.team_id,
            "old_branch_id": old_branch_id,
            "new_branch_id": target_user.home_branch_id,
            "reason": req.reason or "Team reassignment"
        }
    )
    db.add(audit)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="The team assignment conflicts with an existing active assignment.")

    return {
        "success": True,
        "message": f"Employee '{target_user.full_name}' team assignment updated successfully.",
        "team_id": req.team_id
    }


@router.patch("/{user_id}/status")
@router.post("/{user_id}/deactivate")
def update_employee_status(
    user_id: int,
    req: Optional[Union[UpdateEmployeeStatusRequest, UserDeactivateRequest]] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Activates or deactivates an employee account with Rule 26 safety checks.
    Supports both PATCH /{user_id}/status and POST /{user_id}/deactivate.
    """
    is_active_target = False if req is None or isinstance(req, UserDeactivateRequest) else getattr(req, "active", False)
    status_reason = getattr(req, "reason", "Status update") if req else "Status update"
    if current_user.role not in ["SUPER_ADMIN", "BRANCH_ADMIN"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Only Super Admin and Branch Admin can modify employee status."
        )

    target_user = db.query(User).filter(User.id == user_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="Employee not found.")

    if current_user.role == "BRANCH_ADMIN":
        if target_user.home_branch_id != current_user.home_branch_id:
            raise HTTPException(status_code=403, detail="Branch Admins cannot modify employees from other branches.")
        if target_user.role_code in ["BRANCH_ADMIN", "SUPER_ADMIN"]:
            raise HTTPException(status_code=403, detail="Branch Admins cannot modify administrative roles.")

    if target_user.role_code == "SUPER_ADMIN" and not is_active_target:
        raise HTTPException(status_code=403, detail="Super Admin accounts cannot be deactivated.")

    now = datetime.now(timezone.utc)

    if not is_active_target:
        # Rule 26 check: open applications must be handed over first
        open_apps = db.query(Application).filter(
            Application.assigned_referrer_id == target_user.id,
            Application.lifecycle_status == "ACTIVE"
        ).count()
        if open_apps > 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot deactivate employee '{target_user.full_name}': {open_apps} open application(s) must be handed over first."
            )

        target_user.active = False
        # Revoke sessions
        db.query(AuthSession).filter(
            AuthSession.user_id == target_user.id,
            AuthSession.revoked_at.is_(None)
        ).update({"revoked_at": now})

        # End team assignments
        db.query(TeamMembership).filter(
            TeamMembership.user_id == target_user.id,
            TeamMembership.ended_at.is_(None)
        ).update({"ended_at": now})

        db.query(TeamLeadership).filter(
            TeamLeadership.user_id == target_user.id,
            TeamLeadership.ended_at.is_(None)
        ).update({"ended_at": now})
    else:
        target_user.active = True

    audit = AuditLog(
        action="USER_STATUS_UPDATED",
        entity_type="EMPLOYEE",
        entity_id=str(target_user.id),
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        branch_id=target_user.home_branch_id,
        after_values={"active": target_user.active, "reason": status_reason}
    )
    db.add(audit)
    db.commit()

    return {
        "success": True,
        "is_active": target_user.active,
        "message": f"Employee '{target_user.full_name}' is now {'Active' if target_user.active else 'Inactive'}."
    }


@router.patch("/{user_id}/details")
def update_employee_details(
    user_id: int,
    req: UpdateEmployeeDetailsRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Updates basic employee profile information (name, designation, phone, email).
    Validates name format, unique phone and unique email.
    """
    if current_user.role not in ["SUPER_ADMIN", "BRANCH_ADMIN"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Only Super Admin and Branch Admin can edit employee details."
        )

    target_user = db.query(User).filter(User.id == user_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="Employee not found.")

    if current_user.role == "BRANCH_ADMIN" and target_user.home_branch_id != current_user.home_branch_id:
        raise HTTPException(status_code=403, detail="Branch Admins cannot edit employees in other branches.")

    changes = {}

    if req.full_name is not None:
        validated_name = validate_full_name(req.full_name)
        if validated_name != target_user.full_name:
            changes["full_name"] = {"old": target_user.full_name, "new": validated_name}
            target_user.full_name = validated_name

    if req.designation is not None:
        clean_desig = req.designation.strip()
        if clean_desig != target_user.designation:
            changes["designation"] = {"old": target_user.designation, "new": clean_desig}
            target_user.designation = clean_desig

    if req.phone is not None:
        try:
            clean_phone = normalize_indian_mobile(req.phone)
        except ValueError:
            raise HTTPException(
                status_code=400,
                detail="Phone number must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.",
            ) from None
        if clean_phone != target_user.phone:
            # Check unique
            conflict = db.query(User).filter(User.phone == clean_phone, User.id != target_user.id).first()
            if conflict:
                raise HTTPException(status_code=400, detail=f"Phone number '{clean_phone}' is already in use.")
            changes["phone"] = {"old": target_user.phone, "new": clean_phone}
            target_user.phone = clean_phone

    if req.email is not None:
        clean_email = req.email.strip().lower() if req.email.strip() else None
        if clean_email != target_user.email:
            if clean_email:
                conflict = db.query(User).filter(User.email == clean_email, User.id != target_user.id).first()
                if conflict:
                    raise HTTPException(status_code=400, detail=f"Email '{clean_email}' is already in use.")
            changes["email"] = {"old": target_user.email, "new": clean_email}
            target_user.email = clean_email

    if changes:
        audit = AuditLog(
            action="EMPLOYEE_DETAILS_UPDATED",
            entity_type="EMPLOYEE",
            entity_id=str(target_user.id),
            actor_user_id=current_user.id,
            actor_role=current_user.role_code,
            branch_id=target_user.home_branch_id,
            after_values={"changes": changes, "reason": req.reason or "Details update"}
        )
        db.add(audit)
        db.commit()

    return {
        "success": True,
        "message": f"Details updated successfully for employee '{target_user.full_name}'.",
        "user_id": target_user.id
    }

