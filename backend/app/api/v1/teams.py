from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from backend.app.core.database import get_db
from backend.app.models.all_models import Team, User, AuditLog, TeamLeadership, TeamMembership, AdminTeamAccess, Branch
from backend.app.schemas.all_schemas import (
    TeamDetailResponse,
    TeamManagementResponse,
    TeamMemberInfo,
    EligibleLeaderInfo,
    EligibleLeadersResponse,
    TeamSummaryMetrics,
    CreateTeamRequest,
    UpdateTeamRequest,
    AssignLeaderRequest,
    PromoteCallerRequest,
    ManageCallersRequest,
    AuditLogResponse,
)
from backend.app.api.deps import get_current_user

router = APIRouter(prefix="/teams", tags=["Team Management"])

def resolve_branch(db: Session, branch_val) -> Optional[Branch]:
    if not branch_val:
        return None
    if isinstance(branch_val, int) or (isinstance(branch_val, str) and str(branch_val).isdigit()):
        return db.query(Branch).filter(Branch.id == int(branch_val)).first()
    val_str = str(branch_val).upper().strip()
    return db.query(Branch).filter(
        (Branch.code == val_str) | (func.lower(Branch.name) == val_str.lower())
    ).first()


def find_user(db: Session, user_val) -> Optional[User]:
    if not user_val:
        return None
    if isinstance(user_val, int) or (isinstance(user_val, str) and str(user_val).isdigit()):
        u = db.query(User).filter(User.id == int(user_val)).first()
        if u:
            return u
    val_str = str(user_val).strip()
    u = db.query(User).filter(
        (User.employee_code == val_str) |
        (User.phone == val_str) |
        (User.full_name == val_str)
    ).first()
    if u:
        return u
    return None


def find_team(db: Session, team_val) -> Optional[Team]:
    if not team_val:
        return None
    if isinstance(team_val, int) or (isinstance(team_val, str) and str(team_val).isdigit()):
        t = db.query(Team).filter(Team.id == int(team_val)).first()
        if t:
            return t
    val_str = str(team_val).strip()
    return db.query(Team).filter(Team.name == val_str).first()


def get_authorized_branch_obj(user: User, requested_branch_id: Optional[str], db: Session) -> Branch:
    """Enforces server-side branch isolation: Branch Admins cannot switch branches."""
    user_branch = user.branch or db.query(Branch).filter(Branch.id == user.home_branch_id).first()

    if user.role_code == "SUPER_ADMIN":
        if requested_branch_id == "ALL":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Select a specific branch for team management operations.",
            )
        if requested_branch_id:
            b = resolve_branch(db, requested_branch_id)
            if not b:
                raise HTTPException(status_code=404, detail="Branch not found.")
            return b
        if user_branch:
            return user_branch
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Select a branch to view team management data.",
        )

    # Non-super-admins strictly bounded to their own branch
    if not user_branch:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is not assigned to an active branch.",
        )
    if requested_branch_id:
        req_b = resolve_branch(db, requested_branch_id)
        if not req_b:
            raise HTTPException(status_code=404, detail="Branch not found.")
        if req_b.id != user_branch.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Cross-branch access violation: You are authorized only for branch '{user_branch.code}'.",
            )
    return user_branch


def require_team_admin(current_user: User) -> None:
    """Team hierarchy mutations are limited to Super Admins and Branch Admins."""
    if current_user.role_code not in {"SUPER_ADMIN", "BRANCH_ADMIN"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: only authorized administrators may manage teams and staff.",
        )


def branch_admin_audit_team_ids(db: Session, current_user: User, branch_id: int) -> list[int]:
    """Return active grants whose team is in the already-authorized branch."""
    return [row[0] for row in db.query(AdminTeamAccess.team_id).join(
        Team, Team.id == AdminTeamAccess.team_id
    ).filter(
        AdminTeamAccess.admin_user_id == current_user.id,
        AdminTeamAccess.revoked_at.is_(None),
        Team.branch_id == branch_id,
    ).all()]


def ensure_staff_transfer_access(current_user: User, employee: User, db: Session) -> None:
    """Prevent a Branch Admin from moving staff out of a team they do not administer."""
    if current_user.role_code == "SUPER_ADMIN":
        return
    active_team_ids = [row[0] for row in db.query(TeamMembership.team_id).filter(
        TeamMembership.user_id == employee.id,
        TeamMembership.ended_at.is_(None),
    ).all()]
    active_team_ids.extend(row[0] for row in db.query(TeamLeadership.team_id).filter(
        TeamLeadership.user_id == employee.id,
        TeamLeadership.ended_at.is_(None),
    ).all())
    if not active_team_ids:
        return
    authorized_team_ids = {row[0] for row in db.query(AdminTeamAccess.team_id).filter(
        AdminTeamAccess.admin_user_id == current_user.id,
        AdminTeamAccess.revoked_at.is_(None),
    ).all()}
    if any(team_id not in authorized_team_ids for team_id in active_team_ids):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: you cannot transfer staff from a team outside your authorized scope.",
        )


def branch_admin_can_view_leader(active_team_id: Optional[int], authorized_team_ids: set[int]) -> bool:
    """Allow assignment lookup for unassigned TLs and full records only in granted teams."""
    return active_team_id is None or active_team_id in authorized_team_ids


def check_team_access(current_user: User, team: Team, db: Session):
    """Enforces server-side branch and team scoping."""
    if current_user.role_code == "SUPER_ADMIN":
        return
    if current_user.role_code not in {"BRANCH_ADMIN", "MANAGER", "ASSISTANT_MANAGER", "TEAM_LEADER"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: this role cannot access team management records.",
        )
    user_branch = current_user.branch or db.query(Branch).filter(Branch.id == current_user.home_branch_id).first()
    if not user_branch or team.branch_id != user_branch.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-branch access violation: You cannot access teams from another branch.",
        )
    if current_user.role_code == "BRANCH_ADMIN":
        has_access = db.query(AdminTeamAccess.id).filter(
            AdminTeamAccess.admin_user_id == current_user.id,
            AdminTeamAccess.team_id == team.id,
            AdminTeamAccess.revoked_at.is_(None)
        ).first()
        if not has_access:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: Branch Admin not authorized for this team.",
            )
    elif current_user.role_code in ["MANAGER", "ASSISTANT_MANAGER"]:
        managed_team_ids = [tl.team_id for tl in db.query(TeamLeadership).filter(
            TeamLeadership.user_id == current_user.id,
            TeamLeadership.leadership_role.in_(["MANAGER", "ASSISTANT_MANAGER"]),
            TeamLeadership.ended_at.is_(None)
        ).all()]
        if team.id not in managed_team_ids:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: Manager not authorized for this team.",
            )
    elif current_user.role_code == "TEAM_LEADER":
        led_team = db.query(TeamLeadership).filter(
            TeamLeadership.user_id == current_user.id,
            TeamLeadership.leadership_role == "TEAM_LEADER",
            TeamLeadership.ended_at.is_(None)
        ).first()
        if not led_team or led_team.team_id != team.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: Team Leaders may only access their assigned team.",
            )


def get_active_team_for_tl(db: Session, tl_val, exclude_team_id: Optional[int] = None) -> Optional[Team]:
    """Finds any active team currently led by the given Team Leader across the entire organization using team_leadership."""
    tl_user = find_user(db, tl_val)
    if not tl_user:
        return None
    lead = db.query(TeamLeadership).filter(
        TeamLeadership.user_id == tl_user.id,
        TeamLeadership.leadership_role == "TEAM_LEADER",
        TeamLeadership.ended_at.is_(None)
    ).first()
    if lead:
        if exclude_team_id and lead.team_id == exclude_team_id:
            return None
        active_team = db.query(Team).filter(Team.id == lead.team_id, Team.active == True).first()
        if active_team:
            return active_team
    return None


def to_member_info(u: User, team: Optional[Team] = None) -> TeamMemberInfo:
    b_code = u.branch.code if u.branch else None
    b_name = u.branch.name if u.branch else None
    t_id = str(team.id) if team else (str(u.home_team_id) if u.home_team_id else u.team_id)
    t_name = team.name if team else u.team_name
    return TeamMemberInfo(
        id=str(u.id),
        name=u.full_name,
        phone=u.phone,
        email=u.email,
        role=u.role_code,
        designation=u.designation,
        active=u.active,
        isActive=u.active,
        teamId=t_id,
        teamName=t_name,
        branchId=b_code,
        branchName=b_name,
    )


def to_team_detail_response(db: Session, t: Team) -> TeamDetailResponse:
    if not t.branch:
        raise HTTPException(status_code=409, detail="Team has no valid branch assignment.")
    lead = db.query(TeamLeadership).filter(
        TeamLeadership.team_id == t.id,
        TeamLeadership.leadership_role == "TEAM_LEADER",
        TeamLeadership.ended_at.is_(None)
    ).first()
    tl_user = lead.user if lead else None

    memberships = db.query(TeamMembership).filter(
        TeamMembership.team_id == t.id,
        TeamMembership.ended_at.is_(None)
    ).all()
    member_user_ids = {m.user_id for m in memberships}

    team_callers = db.query(User).filter(
        (User.id.in_(member_user_ids) | (User.home_team_id == t.id)),
        User.role_code == "CALLER",
        User.active == True
    ).all()

    b_code = t.branch.code
    b_name = t.branch.name

    return TeamDetailResponse(
        id=str(t.id),
        name=t.name,
        description=t.description,
        branchId=b_code,
        branchName=b_name,
        managerId=t.manager_id,
        managerName=t.manager_name,
        tlId=str(tl_user.id) if tl_user else None,
        tlName=tl_user.full_name if tl_user else None,
        tlPhone=tl_user.phone if tl_user else None,
        collegeId=t.college_id,
        collegeName=t.college_name,
        callersCount=len(team_callers),
        callers=[to_member_info(c, t) for c in team_callers],
        status="ACTIVE" if t.active else "INACTIVE",
        active=t.active,
        targetApplications=t.target_applications,
        createdAt=t.created_at.isoformat() if t.created_at else None,
        updatedAt=t.updated_at.isoformat() if t.updated_at else None,
    )


@router.get("", response_model=TeamManagementResponse)
def get_team_management_data(
    branch_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieves real-time teams, callers, eligible leaders, and summary metrics for the authorized branch."""
    if current_user.role_code not in {"SUPER_ADMIN", "BRANCH_ADMIN", "MANAGER", "ASSISTANT_MANAGER", "TEAM_LEADER"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: this role cannot access team management records."
        )

    auth_branch = get_authorized_branch_obj(current_user, branch_id, db)

    if current_user.role_code == "SUPER_ADMIN":
        branch_teams = db.query(Team).filter(Team.branch_id == auth_branch.id).order_by(Team.id.asc()).all()
    elif current_user.role_code == "BRANCH_ADMIN":
        authorized_team_ids = [r[0] for r in db.query(AdminTeamAccess.team_id).filter(
            AdminTeamAccess.admin_user_id == current_user.id,
            AdminTeamAccess.revoked_at.is_(None)
        ).all()]
        branch_teams = db.query(Team).filter(
            Team.branch_id == auth_branch.id,
            Team.id.in_(authorized_team_ids) if authorized_team_ids else False,
            Team.active == True
        ).order_by(Team.id.asc()).all()
    elif current_user.role_code in ["MANAGER", "ASSISTANT_MANAGER"]:
        managed_team_ids = [tl.team_id for tl in db.query(TeamLeadership).filter(
            TeamLeadership.user_id == current_user.id,
            TeamLeadership.leadership_role.in_(["MANAGER", "ASSISTANT_MANAGER"]),
            TeamLeadership.ended_at.is_(None)
        ).all()]
        if managed_team_ids:
            branch_teams = db.query(Team).filter(Team.id.in_(managed_team_ids), Team.branch_id == auth_branch.id, Team.active == True).order_by(Team.id.asc()).all()
        else:
            branch_teams = []
    elif current_user.role_code == "TEAM_LEADER":
        led_team = db.query(TeamLeadership).filter(
            TeamLeadership.user_id == current_user.id,
            TeamLeadership.leadership_role == "TEAM_LEADER",
            TeamLeadership.ended_at.is_(None)
        ).first()
        if led_team:
            branch_teams = db.query(Team).filter(Team.id == led_team.team_id, Team.branch_id == auth_branch.id, Team.active == True).order_by(Team.id.asc()).all()
        else:
            branch_teams = []
    else:
        branch_teams = []

    active_team_ids = [t.id for t in branch_teams]
    active_memberships = db.query(TeamMembership).filter(
        TeamMembership.team_id.in_(active_team_ids),
        TeamMembership.ended_at.is_(None)
    ).all() if active_team_ids else []
    assigned_caller_ids = {m.user_id for m in active_memberships}

    if current_user.role_code in ["SUPER_ADMIN", "BRANCH_ADMIN"]:
        branch_users = db.query(User).filter(User.home_branch_id == auth_branch.id, User.active == True).all()
        if current_user.role_code == "BRANCH_ADMIN":
            # The Branch Admin may see assigned staff only for explicitly granted
            # teams. Same-branch callers with no active membership are included as
            # assignment candidates; all mutations still validate the destination
            # team's active grant.
            scoped_user_ids = set(assigned_caller_ids)
            active_membership_user_ids = {
                row[0]
                for row in db.query(TeamMembership.user_id).filter(
                    TeamMembership.ended_at.is_(None)
                ).all()
            }
            scoped_user_ids.update(
                u.id for u in branch_users
                if u.role_code == "CALLER" and u.id not in active_membership_user_ids
            )
            for team in branch_teams:
                leader = db.query(TeamLeadership.user_id).filter(
                    TeamLeadership.team_id == team.id,
                    TeamLeadership.leadership_role == "TEAM_LEADER",
                    TeamLeadership.ended_at.is_(None),
                ).first()
                if leader:
                    scoped_user_ids.add(leader[0])
            branch_users = [u for u in branch_users if u.id in scoped_user_ids]
        callers = [u for u in branch_users if u.role_code == "CALLER"]
        team_leaders = [u for u in branch_users if u.role_code == "TEAM_LEADER"]
        unassigned_callers = [u for u in branch_users if u.role_code == "CALLER" and u.id not in assigned_caller_ids]
    else:
        callers = db.query(User).filter(
            User.id.in_(assigned_caller_ids),
            User.role_code == "CALLER",
            User.active == True
        ).all() if active_team_ids else []
        team_leaders = []
        unassigned_callers = []

    team_responses = [to_team_detail_response(db, t) for t in branch_teams]

    summary = TeamSummaryMetrics(
        totalTeams=len(branch_teams),
        activeTeamLeaders=len([t for t in team_responses if t.tlId]),
        totalCallers=len(callers),
        unassignedCallers=len(unassigned_callers),
    )

    return TeamManagementResponse(
        branchId=auth_branch.code,
        branchName=auth_branch.name,
        summary=summary,
        teams=team_responses,
        unassignedCallers=[to_member_info(c) for c in unassigned_callers],
        eligibleTeamLeaders=[to_member_info(tl) for tl in team_leaders],
        conflicts=[],
    )


@router.get("/eligible-leaders", response_model=List[EligibleLeaderInfo])
def get_branch_eligible_leaders(
    branch_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Returns active Team Leaders in the authorized branch with organization-wide assignment status."""
    require_team_admin(current_user)
    auth_branch = get_authorized_branch_obj(current_user, branch_id, db)
    authorized_team_ids = set()
    if current_user.role_code == "BRANCH_ADMIN":
        authorized_team_ids = {row[0] for row in db.query(AdminTeamAccess.team_id).filter(
            AdminTeamAccess.admin_user_id == current_user.id,
            AdminTeamAccess.revoked_at.is_(None),
        ).all()}

    leaders = (
        db.query(User)
        .filter(
            User.home_branch_id == auth_branch.id,
            User.role_code == "TEAM_LEADER",
            User.active == True,
        )
        .order_by(User.full_name.asc())
        .all()
    )

    result: List[EligibleLeaderInfo] = []
    for tl in leaders:
        active_team = get_active_team_for_tl(db, tl.id)
        if current_user.role_code == "BRANCH_ADMIN" and not branch_admin_can_view_leader(
            active_team.id if active_team else None,
            authorized_team_ids,
        ):
            continue
        leads_other = active_team is not None

        result.append(
            EligibleLeaderInfo(
                id=str(tl.id),
                name=tl.full_name,
                phone=tl.phone if current_user.role_code != "BRANCH_ADMIN" or active_team else None,
                email=tl.email if current_user.role_code != "BRANCH_ADMIN" or active_team else None,
                role=tl.role_code,
                designation=tl.designation or "Team Leader",
                branch_id=auth_branch.code,
                branch_name=auth_branch.name,
                current_team_id=str(active_team.id) if active_team else None,
                current_team_name=active_team.name if active_team else None,
                is_eligible=not leads_other,
                is_current_leader=False,
                eligibility_status="ASSIGNED_OTHER_TEAM" if leads_other else "AVAILABLE",
                eligibility_message=(
                    f"Currently leads '{active_team.name}'. A Team Leader can lead only one active team at a time."
                    if leads_other
                    else "Available for assignment"
                ),
            )
        )
    return result


@router.get("/{id}/eligible-leaders", response_model=EligibleLeadersResponse)
def get_team_eligible_leaders(
    id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Loads eligible Team Leaders from backend for a specific target team, enforcing branch authorization and one-active-team policy."""
    require_team_admin(current_user)
    team = find_team(db, id)
    if not team:
        raise HTTPException(status_code=404, detail="Target team not found.")

    check_team_access(current_user, team, db)

    authorized_team_ids = set()
    if current_user.role_code == "BRANCH_ADMIN":
        authorized_team_ids = {row[0] for row in db.query(AdminTeamAccess.team_id).filter(
            AdminTeamAccess.admin_user_id == current_user.id,
            AdminTeamAccess.revoked_at.is_(None),
        ).all()}

    branch = team.branch or db.query(Branch).filter(Branch.id == team.branch_id).first()
    if not branch:
        raise HTTPException(status_code=409, detail="Team has no valid branch assignment.")

    leaders = (
        db.query(User)
        .filter(
            User.home_branch_id == team.branch_id,
            User.role_code == "TEAM_LEADER",
            User.active == True,
        )
        .order_by(User.full_name.asc())
        .all()
    )

    result_leaders: List[EligibleLeaderInfo] = []
    for tl in leaders:
        active_team = get_active_team_for_tl(db, tl.id)
        if current_user.role_code == "BRANCH_ADMIN" and not branch_admin_can_view_leader(
            active_team.id if active_team else None,
            authorized_team_ids,
        ):
            continue
        is_current_leader = bool(active_team and active_team.id == team.id)
        leads_other_team = bool(active_team and active_team.id != team.id)

        if is_current_leader:
            is_eligible = False
            status_code = "CURRENT_LEADER"
            msg = "Current Team Leader of this team"
        elif leads_other_team:
            is_eligible = False
            status_code = "ASSIGNED_OTHER_TEAM"
            msg = f"Currently leads '{active_team.name}'. A Team Leader can lead only one active team at a time."
        else:
            is_eligible = True
            status_code = "AVAILABLE"
            msg = "Available for assignment"

        result_leaders.append(
            EligibleLeaderInfo(
                id=str(tl.id),
                name=tl.full_name,
                phone=tl.phone if current_user.role_code != "BRANCH_ADMIN" or active_team else None,
                email=tl.email if current_user.role_code != "BRANCH_ADMIN" or active_team else None,
                role=tl.role_code,
                designation=tl.designation or "Team Leader",
                branch_id=branch.code,
                branch_name=branch.name,
                current_team_id=str(active_team.id) if active_team else None,
                current_team_name=active_team.name if active_team else None,
                is_eligible=is_eligible,
                is_current_leader=is_current_leader,
                eligibility_status=status_code,
                eligibility_message=msg,
            )
        )

    return EligibleLeadersResponse(
        team_id=str(team.id),
        team_name=team.name,
        branch_id=branch.code,
        branch_name=branch.name,
        leaders=result_leaders,
    )


@router.post("", response_model=TeamDetailResponse, status_code=status.HTTP_201_CREATED)
def create_team(
    req: CreateTeamRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Creates a new admissions team within the authorized branch, enforcing duplicate name and single TL prevention."""
    require_team_admin(current_user)
    auth_branch = get_authorized_branch_obj(current_user, req.branch_id, db)

    if len(set(req.initial_caller_ids or [])) != len(req.initial_caller_ids or []):
        raise HTTPException(status_code=400, detail="A caller may be assigned only once during team creation.")
    initial_callers = []
    for caller_id in req.initial_caller_ids or []:
        caller = find_user(db, caller_id)
        if not caller or caller.role_code != "CALLER" or not caller.active or caller.home_branch_id != auth_branch.id:
            raise HTTPException(status_code=400, detail="Initial team members must be active callers in the selected branch.")
        ensure_staff_transfer_access(current_user, caller, db)
        initial_callers.append(caller)

    name_clean = req.name.strip()
    if not name_clean:
        raise HTTPException(status_code=400, detail="Team name is required.")

    # Duplicate team name check within same branch
    dup = db.query(Team).filter(
        Team.branch_id == auth_branch.id,
        func.lower(Team.name) == name_clean.lower(),
    ).first()
    if dup:
        raise HTTPException(
            status_code=400,
            detail=f"A team named '{name_clean}' already exists in this branch.",
        )

    tl_user = None
    if req.tl_id:
        tl_user = find_user(db, req.tl_id)
        if not tl_user or tl_user.home_branch_id != auth_branch.id or tl_user.role_code != "TEAM_LEADER" or not tl_user.active:
            raise HTTPException(
                status_code=400,
                detail="Selected Team Leader not found or not eligible in this branch.",
            )

        existing_active = get_active_team_for_tl(db, tl_user.id)
        if existing_active:
            raise HTTPException(
                status_code=400,
                detail=f"This Team Leader is already assigned to {existing_active.name}.",
            )

    new_team = Team(
        branch_id=auth_branch.id,
        name=name_clean,
        active=True,
        created_by=current_user.id,
    )
    new_team.description = req.description.strip() if req.description else None
    db.add(new_team)
    db.flush()

    if current_user.role_code == "BRANCH_ADMIN":
        db.add(AdminTeamAccess(
            admin_user_id=current_user.id,
            team_id=new_team.id,
            granted_by=current_user.id,
            granted_at=datetime.now(timezone.utc),
        ))

    if tl_user:
        new_lead = TeamLeadership(
            team_id=new_team.id,
            user_id=tl_user.id,
            leadership_role="TEAM_LEADER",
            started_at=datetime.now(timezone.utc),
            assigned_by=current_user.id,
        )
        db.add(new_lead)
        tl_user.team_id = str(new_team.id)
        tl_user.team_name = new_team.name

    assigned_callers: List[User] = []
    for c in initial_callers:
        db.query(TeamMembership).filter(
            TeamMembership.user_id == c.id,
            TeamMembership.ended_at.is_(None),
        ).update({"ended_at": datetime.now(timezone.utc)}, synchronize_session=False)
        c.team_id = str(new_team.id)
        c.team_name = new_team.name
        assigned_callers.append(c)
        db.add(TeamMembership(
            team_id=new_team.id,
            user_id=c.id,
            started_at=datetime.now(timezone.utc),
            assigned_by=current_user.id,
        ))

    # Audit Log
    db.add(AuditLog(
        action="CREATE_TEAM",
        entity_type="TEAM",
        entity_id=str(new_team.id),
        branch_id=auth_branch.id,
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        previous_value=None,
        new_value=f"Created team '{new_team.name}' with leader '{tl_user.full_name if tl_user else 'Unassigned'}' and {len(assigned_callers)} initial callers",
        team_id=str(new_team.id),
        team_name=new_team.name,
        actor_name=current_user.full_name,
        reason="Branch Admin team creation",
    ))

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=400,
            detail="This Team Leader is already assigned to an active team."
        )

    db.refresh(new_team)
    return to_team_detail_response(db, new_team)


@router.put("/{id}", response_model=TeamDetailResponse)
def update_team(
    id: str,
    req: UpdateTeamRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Updates team metadata or deactivates/reactivates the team with conflict checks."""
    require_team_admin(current_user)
    team = find_team(db, id)
    if not team:
        raise HTTPException(status_code=404, detail="Team not found.")

    check_team_access(current_user, team, db)

    previous_desc = f"Name: {team.name}, Status: {'ACTIVE' if team.active else 'INACTIVE'}"

    if req.name is not None and req.name.strip():
        name_clean = req.name.strip()
        dup = db.query(Team).filter(
            Team.branch_id == team.branch_id,
            func.lower(Team.name) == name_clean.lower(),
            Team.id != team.id,
        ).first()
        if dup:
            raise HTTPException(status_code=400, detail=f"Another team named '{name_clean}' already exists.")
        team.name = name_clean

    if req.description is not None:
        team.description = req.description.strip()

    if req.is_active is not None:
        if req.is_active is False and team.active:
            # End active TeamLeadership assignments
            db.query(TeamLeadership).filter(
                TeamLeadership.team_id == team.id,
                TeamLeadership.ended_at.is_(None)
            ).update({"ended_at": datetime.now(timezone.utc)})
        team.active = req.is_active

    db.add(AuditLog(
        action="UPDATE_TEAM" if team.active else "DEACTIVATE_TEAM",
        entity_type="TEAM",
        entity_id=str(team.id),
        branch_id=team.branch_id,
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        team_id=str(team.id),
        team_name=team.name,
        previous_value=previous_desc,
        new_value=f"Name: {team.name}, Status: {'ACTIVE' if team.active else 'INACTIVE'}",
        reason="Branch Admin team update",
        actor_name=current_user.full_name,
    ))

    db.commit()
    db.refresh(team)
    return to_team_detail_response(db, team)


@router.post("/{id}/assign-leader")
def assign_team_leader(
    id: str,
    req: AssignLeaderRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Assigns or explicitly reassigns an existing Team Leader to a team, enforcing one active team per leader via team_leadership."""
    require_team_admin(current_user)
    team = find_team(db, id)
    if not team:
        raise HTTPException(status_code=404, detail="Target team not found.")

    check_team_access(current_user, team, db)

    tl_user = find_user(db, req.tl_id)
    if not tl_user:
        raise HTTPException(status_code=404, detail="Selected Team Leader not found.")

    if tl_user.home_branch_id != team.branch_id and current_user.role_code != "SUPER_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-branch access violation: Team Leader belongs to another branch.",
        )

    if not tl_user.active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot assign inactive employee '{tl_user.full_name}' as Team Leader.",
        )

    if tl_user.role_code != "TEAM_LEADER":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Selected employee '{tl_user.full_name}' does not have role 'TEAM_LEADER'.",
        )

    if not req.reason or not req.reason.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A reason for assignment is required for the audit trail.",
        )

    # Check if already active leader of this team
    existing_lead_this_team = db.query(TeamLeadership).filter(
        TeamLeadership.team_id == team.id,
        TeamLeadership.user_id == tl_user.id,
        TeamLeadership.ended_at.is_(None),
        TeamLeadership.leadership_role == "TEAM_LEADER"
    ).first()
    if existing_lead_this_team and team.active:
        return {
            "success": True,
            "message": f"'{tl_user.full_name}' is already the Team Leader of '{team.name}'.",
            "team_id": str(team.id),
            "tl_id": str(tl_user.id),
            "tl_name": tl_user.full_name,
        }

    # Check if this Team Leader is already assigned to another active team across the org
    existing_active = get_active_team_for_tl(db, tl_user.id, exclude_team_id=team.id)
    if existing_active:
        if current_user.role_code == "BRANCH_ADMIN":
            check_team_access(current_user, existing_active, db)
        if not req.confirm_reassignment:
            raise HTTPException(
                status_code=400,
                detail=f"This Team Leader is already assigned to {existing_active.name}.",
            )

        # Reassignment requested: check branch isolation
        if existing_active.branch_id != team.branch_id and current_user.role_code != "SUPER_ADMIN":
            raise HTTPException(
                status_code=403,
                detail="Cross-branch access violation: You cannot reassign a Team Leader from another branch.",
            )

        # End previous active leadership in team_leadership
        prev_active_leads = db.query(TeamLeadership).filter(
            TeamLeadership.user_id == tl_user.id,
            TeamLeadership.ended_at.is_(None),
            TeamLeadership.leadership_role == "TEAM_LEADER"
        ).all()
        for pal in prev_active_leads:
            pal.ended_at = datetime.now(timezone.utc)

        # CALLER REASSIGNMENT POLICY: Callers stay with their existing team!
        db.add(AuditLog(
            action="REASSIGN_LEADER",
            entity_type="TEAM",
            entity_id=str(existing_active.id),
            branch_id=existing_active.branch_id,
            actor_user_id=current_user.id,
            actor_role=current_user.role_code,
            team_id=str(existing_active.id),
            team_name=existing_active.name,
            employee_id=str(tl_user.id),
            employee_name=tl_user.full_name,
            previous_value=f"Led by '{tl_user.full_name}'",
            new_value=f"Left with no active Team Leader; leader reassigned to '{team.name}'. Callers remain with existing unit.",
            reason=req.reason,
            actor_name=current_user.full_name,
        ))
        db.flush()

    # End existing leader on target team if any
    target_existing_leads = db.query(TeamLeadership).filter(
        TeamLeadership.team_id == team.id,
        TeamLeadership.ended_at.is_(None),
        TeamLeadership.leadership_role == "TEAM_LEADER"
    ).all()
    for tel in target_existing_leads:
        tel.ended_at = datetime.now(timezone.utc)

    # Insert new TeamLeadership record
    new_lead = TeamLeadership(
        team_id=team.id,
        user_id=tl_user.id,
        leadership_role="TEAM_LEADER",
        started_at=datetime.now(timezone.utc),
        assigned_by=current_user.id,
    )
    db.add(new_lead)
    tl_user.team_id = str(team.id)
    tl_user.team_name = team.name

    # Audit log
    db.add(AuditLog(
        action="ASSIGN_LEADER",
        entity_type="TEAM",
        entity_id=str(team.id),
        branch_id=team.branch_id,
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        team_id=str(team.id),
        team_name=team.name,
        employee_id=str(tl_user.id),
        employee_name=tl_user.full_name,
        previous_value="Previous assignment",
        new_value=f"Assigned '{tl_user.full_name}' as Team Leader of '{team.name}'",
        reason=req.reason,
        actor_name=current_user.full_name,
    ))

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=400,
            detail="This Team Leader is already assigned to another active team."
        )

    return {
        "success": True,
        "message": f"Successfully assigned '{tl_user.full_name}' as Team Leader of '{team.name}'.",
        "team_id": str(team.id),
        "tl_id": str(tl_user.id),
        "tl_name": tl_user.full_name,
    }


@router.post("/promote-caller")
def promote_caller_to_team_leader(
    req: PromoteCallerRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Promotes an eligible active Telecaller to Team Leader with strict privilege escalation prevention."""
    require_team_admin(current_user)
    caller = find_user(db, req.caller_id)
    if not caller:
        raise HTTPException(status_code=404, detail="Employee not found.")

    if caller.id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Self-promotion forbidden: You cannot promote your own user account.",
        )

    user_branch = current_user.branch or db.query(Branch).filter(Branch.id == current_user.home_branch_id).first()
    if current_user.role_code != "SUPER_ADMIN" and (not user_branch or caller.home_branch_id != user_branch.id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-branch access violation",
        )

    if caller.role_code != "CALLER":
        raise HTTPException(
            status_code=400,
            detail=f"Only employees with role 'CALLER' can be promoted. Current role is '{caller.role_code}'.",
        )

    if not caller.active:
        raise HTTPException(status_code=400, detail="Cannot promote an inactive employee.")
    ensure_staff_transfer_access(current_user, caller, db)

    target_team = None
    if req.assign_team_id:
        target_team = find_team(db, req.assign_team_id)
        if not target_team or target_team.branch_id != caller.home_branch_id:
            raise HTTPException(status_code=400, detail="Target team not found in this branch.")
        check_team_access(current_user, target_team, db)
        active_team_leader = db.query(TeamLeadership).filter(
            TeamLeadership.team_id == target_team.id,
            TeamLeadership.leadership_role == "TEAM_LEADER",
            TeamLeadership.ended_at.is_(None),
        ).first()
        if active_team_leader and active_team_leader.user_id != caller.id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This team already has an active Team Leader.",
            )
    elif current_user.role_code == "BRANCH_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Select an authorized team for the new Team Leader.",
        )

    if target_team and get_active_team_for_tl(db, caller.id, exclude_team_id=target_team.id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This employee already leads an active team.",
        )

    # Preserve the caller's membership history while moving the employee into
    # the Team Leader role; an active caller membership must not survive promotion.
    db.query(TeamMembership).filter(
        TeamMembership.user_id == caller.id,
        TeamMembership.ended_at.is_(None),
    ).update({"ended_at": datetime.now(timezone.utc)}, synchronize_session=False)

    caller.role_code = "TEAM_LEADER"
    caller.designation = f"Team Leader - {target_team.name}" if target_team else "Team Leader (Admissions)"

    if target_team:
        caller.team_id = str(target_team.id)
        caller.team_name = target_team.name
        new_lead = TeamLeadership(
            team_id=target_team.id,
            user_id=caller.id,
            leadership_role="TEAM_LEADER",
            started_at=datetime.now(timezone.utc),
            assigned_by=current_user.id,
        )
        db.add(new_lead)

    db.add(AuditLog(
        action="PROMOTE_CALLER",
        entity_type="EMPLOYEE",
        entity_id=str(caller.id),
        branch_id=caller.home_branch_id,
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        employee_id=str(caller.id),
        employee_name=caller.full_name,
        team_id=str(target_team.id) if target_team else None,
        team_name=target_team.name if target_team else None,
        previous_value="Role: CALLER",
        new_value=f"Role: TEAM_LEADER, Designation: {caller.designation}",
        reason=req.reason.strip() if req.reason else "Promotion by Branch Admin",
        actor_name=current_user.full_name,
    ))

    db.commit()

    return {
        "success": True,
        "message": f"Successfully promoted '{caller.full_name}' to Team Leader.",
        "employee_id": str(caller.id),
        "new_role": "TEAM_LEADER",
        "designation": caller.designation,
        "assigned_team": target_team.name if target_team else None,
    }


@router.post("/{id}/manage-callers")
def manage_team_callers(
    id: str,
    req: ManageCallersRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Assigns, reassigns, or removes Telecallers from a team, enforcing single-team membership and recording audit entries."""
    require_team_admin(current_user)
    team = find_team(db, id)
    if not team:
        raise HTTPException(status_code=404, detail="Target team not found.")

    check_team_access(current_user, team, db)

    added_names = []
    removed_names = []
    reassigned_names = []

    # 1. Removals
    if req.caller_ids_to_remove:
        for cid in req.caller_ids_to_remove:
            c = find_user(db, cid)
            if not c or c.role_code != "CALLER" or c.home_branch_id != team.branch_id:
                db.rollback()
                raise HTTPException(status_code=400, detail="Only callers in this branch can be removed from a team.")
            ensure_staff_transfer_access(current_user, c, db)
            membership = db.query(TeamMembership).filter(
                TeamMembership.team_id == team.id,
                TeamMembership.user_id == c.id,
                TeamMembership.ended_at.is_(None),
            ).first()
            if not membership:
                db.rollback()
                raise HTTPException(status_code=400, detail="Caller is not an active member of this team.")
            if c:
                db.query(TeamMembership).filter(
                    TeamMembership.team_id == team.id,
                    TeamMembership.user_id == c.id,
                    TeamMembership.ended_at.is_(None)
                ).update({"ended_at": datetime.now(timezone.utc)})
                c.team_id = None
                c.team_name = None
                removed_names.append(c.full_name)
                db.add(AuditLog(
                    action="REMOVE_CALLER",
                    entity_type="EMPLOYEE",
                    entity_id=str(c.id),
                    branch_id=team.branch_id,
                    actor_user_id=current_user.id,
                    actor_role=current_user.role_code,
                    team_id=str(team.id),
                    team_name=team.name,
                    employee_id=str(c.id),
                    employee_name=c.full_name,
                    previous_value=f"Assigned to team '{team.name}'",
                    new_value="Unassigned",
                    reason=req.reason or "Removed from team",
                    actor_name=current_user.full_name,
                ))

    # 2. Additions
    if req.caller_ids_to_add:
        for cid in req.caller_ids_to_add:
            c = find_user(db, cid)
            if not c or c.role_code != "CALLER" or not c.active or c.home_branch_id != team.branch_id:
                db.rollback()
                raise HTTPException(status_code=400, detail="Only active callers in this branch can be assigned to a team.")
            ensure_staff_transfer_access(current_user, c, db)
            if c:
                prev_team_name = c.team_name or "Unassigned"
                is_reassign = c.team_id is not None and str(c.team_id) != str(team.id)

                db.query(TeamMembership).filter(
                    TeamMembership.user_id == c.id,
                    TeamMembership.ended_at.is_(None)
                ).update({"ended_at": datetime.now(timezone.utc)})

                db.add(TeamMembership(
                    team_id=team.id,
                    user_id=c.id,
                    started_at=datetime.now(timezone.utc),
                    assigned_by=current_user.id,
                ))
                c.team_id = str(team.id)
                c.team_name = team.name

                if is_reassign:
                    reassigned_names.append(c.full_name)
                else:
                    added_names.append(c.full_name)

                db.add(AuditLog(
                    action="REASSIGN_CALLER" if is_reassign else "ASSIGN_CALLERS",
                    entity_type="EMPLOYEE",
                    entity_id=str(c.id),
                    branch_id=team.branch_id,
                    actor_user_id=current_user.id,
                    actor_role=current_user.role_code,
                    team_id=str(team.id),
                    team_name=team.name,
                    employee_id=str(c.id),
                    employee_name=c.full_name,
                    previous_value=f"Team: '{prev_team_name}'",
                    new_value=f"Team: '{team.name}'",
                    reason=req.reason or ("Reassigned team" if is_reassign else "Assigned to team"),
                    actor_name=current_user.full_name,
                ))

    db.commit()
    return {
        "success": True,
        "message": f"Updated team membership for '{team.name}'. Added: {len(added_names)}, Reassigned: {len(reassigned_names)}, Removed: {len(removed_names)}.",
        "added_callers": added_names,
        "reassigned_callers": reassigned_names,
        "removed_callers": removed_names,
    }


@router.get("/audit-logs", response_model=List[AuditLogResponse])
def get_team_audit_logs(
    branch_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieves immutable audit trail of team management actions for the authorized branch."""
    require_team_admin(current_user)
    auth_branch = get_authorized_branch_obj(current_user, branch_id, db)

    query = db.query(AuditLog).filter(AuditLog.branch_id == auth_branch.id)
    if current_user.role_code == "BRANCH_ADMIN":
        authorized_team_ids = branch_admin_audit_team_ids(db, current_user, auth_branch.id)
        if not authorized_team_ids:
            return []
        authorized_team_ids = [str(team_id) for team_id in authorized_team_ids]
        # `team_id` is a compatibility property backed by after_values JSONB,
        # not a mapped SQL column. Filter the persisted JSONB value directly.
        query = query.filter(AuditLog.after_values["team_id"].astext.in_(authorized_team_ids))
    logs = query.order_by(AuditLog.occurred_at.desc()).limit(100).all()

    return [
        AuditLogResponse(
            id=str(log.id),
            action=log.action,
            entity_type=log.entity_type,
            entity_id=str(log.entity_id),
            team_id=log.team_id,
            team_name=log.team_name,
            employee_id=log.employee_id,
            employee_name=log.employee_name,
            previous_value=log.previous_value,
            new_value=log.new_value,
            reason=log.reason,
            actor_name=log.actor_name,
            actor_role=log.actor_role,
            created_at=log.created_at.isoformat() if log.created_at else None,
        )
        for log in logs
    ]
