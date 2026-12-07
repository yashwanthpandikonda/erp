import datetime
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import func, or_, false
from pydantic import BaseModel, Field

from backend.app.core.database import get_db
from backend.app.api.deps import get_current_user, RoleChecker
from backend.app.models.all_models import (
    User, Application, Team, Branch, Request, IncentiveLedger,
    AdmissionTarget, TargetHistory, TeamLeadership, TeamMembership, AdminTeamAccess,
    WorkflowStage, utc_now
)

router = APIRouter(prefix="/targets", tags=["Target Management"])


def configured_target_total(values) -> tuple[int, bool]:
    """Sum only explicitly configured targets; never invent a fallback target."""
    configured_values = [int(value) for value in values if value is not None]
    return sum(configured_values), bool(configured_values)


def target_scope_team_ids(db: Session, user: User) -> Optional[set[int]]:
    """Return the active teams visible for target operations; None means company-wide."""
    role = getattr(user, "role_code", None) or getattr(user, "role", None)
    if role == "SUPER_ADMIN":
        return None
    if role == "BRANCH_ADMIN":
        team_rows = db.query(AdminTeamAccess.team_id).join(
            Team, Team.id == AdminTeamAccess.team_id
        ).filter(
            AdminTeamAccess.admin_user_id == user.id,
            AdminTeamAccess.revoked_at.is_(None),
            Team.branch_id == user.home_branch_id,
            Team.active.is_(True),
        ).all()
    elif role in {"MANAGER", "ASSISTANT_MANAGER", "TEAM_LEADER"}:
        leadership_roles = [role] if role == "TEAM_LEADER" else ["MANAGER", "ASSISTANT_MANAGER"]
        team_rows = db.query(TeamLeadership.team_id).join(
            Team, Team.id == TeamLeadership.team_id
        ).filter(
            TeamLeadership.user_id == user.id,
            TeamLeadership.leadership_role.in_(leadership_roles),
            TeamLeadership.ended_at.is_(None),
            Team.active.is_(True),
        ).all()
    else:
        return set()
    return {row[0] for row in team_rows}


def target_user_is_in_scope(db: Session, current_user: User, target_user: User) -> bool:
    role = getattr(current_user, "role_code", None) or getattr(current_user, "role", None)
    if role == "CALLER":
        return target_user.id == current_user.id
    if role == "SUPER_ADMIN":
        return True
    if role not in {"BRANCH_ADMIN", "MANAGER", "ASSISTANT_MANAGER", "TEAM_LEADER"}:
        return False
    if target_user.id == current_user.id:
        return True
    team_ids = target_scope_team_ids(db, current_user)
    if not team_ids:
        return False
    membership = db.query(TeamMembership.id).filter(
        TeamMembership.user_id == target_user.id,
        TeamMembership.team_id.in_(team_ids),
        TeamMembership.ended_at.is_(None),
    ).first()
    if membership:
        return True
    leadership = db.query(TeamLeadership.id).filter(
        TeamLeadership.user_id == target_user.id,
        TeamLeadership.team_id.in_(team_ids),
        TeamLeadership.ended_at.is_(None),
    ).first()
    return bool(leadership)


def require_target_user_scope(db: Session, current_user: User, target_user: User) -> None:
    if not target_user_is_in_scope(db, current_user, target_user):
        raise HTTPException(status_code=403, detail="Access denied: target is outside your authorized scope.")

# Pydantic Schemas
class SetTeamTargetRequest(BaseModel):
    team_id: int
    period_type: str = Field(..., pattern="^(DAILY|WEEKLY|MONTHLY)$")
    target_admissions: int = Field(..., ge=0)
    change_reason: Optional[str] = "Target allocation update"

class SetIndividualTargetRequest(BaseModel):
    user_id: int
    period_type: str = Field(..., pattern="^(DAILY|WEEKLY|MONTHLY)$")
    target_admissions: int = Field(..., ge=0)
    change_reason: Optional[str] = "Target allocation update"

class TargetSummaryResponse(BaseModel):
    todays_earnings: dict
    admission_target: dict

class TargetHistoryItem(BaseModel):
    id: int
    target_type: str
    entity_id: int
    period_type: str
    old_target: Optional[int] = None
    new_target: int
    changed_by_name: str
    change_reason: Optional[str] = None
    created_at: str


@router.get("/summary", response_model=TargetSummaryResponse)
def get_target_and_earnings_summary(
    period_type: str = Query("MONTHLY", pattern="^(DAILY|WEEKLY|MONTHLY)$"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns prominent Card A (Today's Earning in INR for current IST day)
    and Card B (Admission Target progress) scoped to authenticated role.
    """
    # 1. Compute today's start in IST (UTC+05:30)
    ist_tz = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
    now_ist = datetime.datetime.now(ist_tz)
    start_of_today_ist = datetime.datetime(now_ist.year, now_ist.month, now_ist.day, 0, 0, 0, tzinfo=ist_tz)
    start_of_today_utc = start_of_today_ist.astimezone(datetime.timezone.utc)

    # Compute period start in IST
    if period_type == "DAILY":
        start_of_period_ist = start_of_today_ist
    elif period_type == "WEEKLY":
        # Monday as start of week
        start_of_period_ist = start_of_today_ist - datetime.timedelta(days=now_ist.weekday())
    else:  # MONTHLY
        start_of_period_ist = datetime.datetime(now_ist.year, now_ist.month, 1, 0, 0, 0, tzinfo=ist_tz)
    start_of_period_utc = start_of_period_ist.astimezone(datetime.timezone.utc)

    role = current_user.role_code
    supported_summary_roles = {
        "CALLER", "TEAM_LEADER", "MANAGER", "ASSISTANT_MANAGER", "BRANCH_ADMIN", "SUPER_ADMIN"
    }
    if role not in supported_summary_roles:
        raise HTTPException(status_code=403, detail="Access denied: target summary is not available for this role.")

    # Identify final stages
    final_stages = db.query(WorkflowStage).filter(
        or_(
            WorkflowStage.is_final_payment == True,
            WorkflowStage.name.ilike("%final%"),
            WorkflowStage.name.ilike("%enroll%"),
        )
    ).all()
    final_stage_ids = [s.id for s in final_stages]

    def is_final_admission(app: Application) -> bool:
        if app.review_status != "APPROVED" or app.is_cancelled or app.lifecycle_status == "CANCELLED":
            return False
        return (app.furthest_approved_stage_id in final_stage_ids) or (app.current_stage == "FINAL_ENROLLMENT")

    # Scope determination
    scoped_app_ids = []
    scoped_user_ids = []
    target_value = 0
    target_configured = False
    branch_id = current_user.branch_id

    if role == "CALLER":
        scoped_user_ids = [current_user.id]
        apps = db.query(Application).filter(
            or_(
                Application.assigned_referrer_id == current_user.id,
                Application.created_by_id == current_user.id
            )
        ).all()
        scoped_app_ids = [a.id for a in apps]

        # Target lookup
        t_record = db.query(AdmissionTarget).filter(
            AdmissionTarget.target_type == "INDIVIDUAL",
            AdmissionTarget.user_id == current_user.id,
            AdmissionTarget.period_type == period_type
        ).first()
        target_value, target_configured = configured_target_total(
            [t_record.target_admissions] if t_record else []
        )

    elif role == "TEAM_LEADER":
        tl_lead = db.query(TeamLeadership).filter(
            TeamLeadership.user_id == current_user.id,
            TeamLeadership.leadership_role == "TEAM_LEADER",
            TeamLeadership.ended_at.is_(None)
        ).first()
        team_id = tl_lead.team_id if tl_lead else None
        if team_id:
            apps = db.query(Application).filter(Application.team_id == team_id).all()
            scoped_app_ids = [a.id for a in apps]
            t_record = db.query(AdmissionTarget).filter(
                AdmissionTarget.target_type == "TEAM",
                AdmissionTarget.team_id == team_id,
                AdmissionTarget.period_type == period_type
            ).first()
            target_value, target_configured = configured_target_total(
                [t_record.target_admissions] if t_record else []
            )

    elif role in ["MANAGER", "ASSISTANT_MANAGER"]:
        managed_leads = db.query(TeamLeadership).filter(
            TeamLeadership.user_id == current_user.id,
            TeamLeadership.leadership_role.in_(["MANAGER", "ASSISTANT_MANAGER"]),
            TeamLeadership.ended_at.is_(None)
        ).all()
        managed_team_ids = [ml.team_id for ml in managed_leads]
        if managed_team_ids:
            apps = db.query(Application).filter(Application.team_id.in_(managed_team_ids)).all()
            scoped_app_ids = [a.id for a in apps]
            # Sum of targets of managed teams
            t_records = db.query(AdmissionTarget).filter(
                AdmissionTarget.target_type == "TEAM",
                AdmissionTarget.team_id.in_(managed_team_ids),
                AdmissionTarget.period_type == period_type
            ).all()
            target_value, target_configured = configured_target_total(
                tr.target_admissions for tr in t_records
            )
        else:
            target_value = 0

    elif role == "BRANCH_ADMIN":
        authorized_team_ids = target_scope_team_ids(db, current_user) or set()
        apps = db.query(Application).filter(Application.team_id.in_(authorized_team_ids)).all() if authorized_team_ids else []
        scoped_app_ids = [a.id for a in apps]
        t_records = db.query(AdmissionTarget).filter(
            AdmissionTarget.target_type == "TEAM",
            AdmissionTarget.team_id.in_(authorized_team_ids),
            AdmissionTarget.period_type == period_type
        ).all() if authorized_team_ids else []
        target_value, target_configured = configured_target_total(
            tr.target_admissions for tr in t_records
        )

    else:  # SUPER_ADMIN
        apps = db.query(Application).all()
        scoped_app_ids = [a.id for a in apps]
        branches = db.query(Branch).all()
        target_value, target_configured = configured_target_total(
            b.target_enrollments for b in branches
        )

    # 2. Today's Earnings calculation from approved IncentiveLedger
    today_earnings_query = db.query(
        func.coalesce(func.sum(IncentiveLedger.amount), 0.0),
        func.count(IncentiveLedger.id)
    ).filter(
        IncentiveLedger.status == "EARNED",
        IncentiveLedger.qualified_at >= start_of_today_utc
    )

    if role == "CALLER":
        today_earnings_query = today_earnings_query.filter(IncentiveLedger.owner_user_id == current_user.id)
    elif scoped_app_ids:
        today_earnings_query = today_earnings_query.filter(IncentiveLedger.application_id.in_(scoped_app_ids))
    elif role != "SUPER_ADMIN":
        today_earnings_query = today_earnings_query.filter(IncentiveLedger.id == -1)

    earnings_sum, qualifying_count = today_earnings_query.first() or (0.0, 0)

    # 3. Target completion calculation
    period_apps = db.query(Application).filter(
        Application.id.in_(scoped_app_ids) if scoped_app_ids else False,
        Application.created_at >= start_of_period_utc
    ).all() if scoped_app_ids else []

    completed_admissions = len([a for a in period_apps if is_final_admission(a)])
    remaining = max(0, target_value - completed_admissions)
    percentage = round((completed_admissions / target_value) * 100, 1) if target_configured and target_value > 0 else 0.0

    return TargetSummaryResponse(
        todays_earnings={
            "amount": float(earnings_sum),
            "currency": "INR",
            "qualifying_admissions": int(qualifying_count),
            "label": "Today's Earning",
        },
        admission_target={
            "target": target_value,
            "configured": target_configured,
            "completed": completed_admissions,
            "remaining": remaining,
            "percentage": percentage,
            "period_type": period_type,
            "label": f"{period_type.capitalize()} Admission Target",
        }
    )


@router.post("/team")
def set_team_target(
    req: SetTeamTargetRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN", "BRANCH_ADMIN"])),
):
    """Sets team admission target (Branch Admin scoped to branch, Super Admin company-wide)."""
    team = db.query(Team).filter(Team.id == req.team_id).first()
    if not team:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Team not found.")

    if current_user.role_code == "BRANCH_ADMIN" and team.id not in (target_scope_team_ids(db, current_user) or set()):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied: team is outside your authorized team scope."
        )

    existing = db.query(AdmissionTarget).filter(
        AdmissionTarget.target_type == "TEAM",
        AdmissionTarget.team_id == req.team_id,
        AdmissionTarget.period_type == req.period_type
    ).first()

    old_target = existing.target_admissions if existing else None

    if existing:
        existing.target_admissions = req.target_admissions
        existing.set_by = current_user.id
        existing.updated_at = utc_now()
        target_id = existing.id
    else:
        new_target = AdmissionTarget(
            target_type="TEAM",
            team_id=req.team_id,
            branch_id=team.branch_id,
            period_type=req.period_type,
            target_admissions=req.target_admissions,
            set_by=current_user.id,
            created_at=utc_now(),
            updated_at=utc_now(),
        )
        db.add(new_target)
        db.flush()
        target_id = new_target.id

    # Record target audit history
    history = TargetHistory(
        target_id=target_id,
        target_type="TEAM",
        entity_id=req.team_id,
        period_type=req.period_type,
        old_target=old_target,
        new_target=req.target_admissions,
        changed_by=current_user.id,
        change_reason=req.change_reason or "Target updated",
        created_at=utc_now(),
    )
    db.add(history)
    db.commit()

    return {
        "success": True,
        "team_id": req.team_id,
        "period_type": req.period_type,
        "target_admissions": req.target_admissions,
        "target_count": req.target_admissions,
        "message": f"Team target successfully set to {req.target_admissions} for {req.period_type} period."
    }


@router.post("/individual")
def set_individual_target(
    req: SetIndividualTargetRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN", "BRANCH_ADMIN", "MANAGER", "ASSISTANT_MANAGER"])),
):
    """Sets individual caller admission target."""
    target_user = db.query(User).filter(User.id == req.user_id).first()
    if not target_user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    require_target_user_scope(db, current_user, target_user)

    existing = db.query(AdmissionTarget).filter(
        AdmissionTarget.target_type == "INDIVIDUAL",
        AdmissionTarget.user_id == req.user_id,
        AdmissionTarget.period_type == req.period_type
    ).first()

    old_target = existing.target_admissions if existing else None

    if existing:
        existing.target_admissions = req.target_admissions
        existing.set_by = current_user.id
        existing.updated_at = utc_now()
        target_id = existing.id
    else:
        new_target = AdmissionTarget(
            target_type="INDIVIDUAL",
            user_id=req.user_id,
            branch_id=target_user.branch_id or current_user.branch_id,
            period_type=req.period_type,
            target_admissions=req.target_admissions,
            set_by=current_user.id,
            created_at=utc_now(),
            updated_at=utc_now(),
        )
        db.add(new_target)
        db.flush()
        target_id = new_target.id

    history = TargetHistory(
        target_id=target_id,
        target_type="INDIVIDUAL",
        entity_id=req.user_id,
        period_type=req.period_type,
        old_target=old_target,
        new_target=req.target_admissions,
        changed_by=current_user.id,
        change_reason=req.change_reason or "Individual target updated",
        created_at=utc_now(),
    )
    db.add(history)
    db.commit()

    return {
        "success": True,
        "user_id": req.user_id,
        "period_type": req.period_type,
        "target_admissions": req.target_admissions,
        "target_count": req.target_admissions,
        "message": f"Individual target set to {req.target_admissions} for {req.period_type} period."
    }


@router.get("/history", response_model=List[TargetHistoryItem])
def get_target_history(
    entity_id: Optional[int] = Query(None),
    target_type: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieves audit trail of target modifications."""
    role = current_user.role_code
    if role == "CAMPUS_COORDINATOR" or role not in {
        "SUPER_ADMIN", "BRANCH_ADMIN", "MANAGER", "ASSISTANT_MANAGER", "TEAM_LEADER", "CALLER"
    }:
        raise HTTPException(status_code=403, detail="Access denied: target history is not available for this role.")

    if target_type is not None and target_type not in {"TEAM", "INDIVIDUAL"}:
        raise HTTPException(status_code=400, detail="target_type must be TEAM or INDIVIDUAL.")

    query = db.query(TargetHistory, User.full_name).join(
        User, TargetHistory.changed_by == User.id
    )
    if entity_id is not None:
        query = query.filter(TargetHistory.entity_id == entity_id)
    if target_type:
        query = query.filter(TargetHistory.target_type == target_type)

    if role == "CALLER":
        query = query.filter(
            TargetHistory.target_type == "INDIVIDUAL",
            TargetHistory.entity_id == current_user.id,
        )
    elif role != "SUPER_ADMIN":
        team_ids = target_scope_team_ids(db, current_user) or set()
        member_ids = {
            row[0] for row in db.query(TeamMembership.user_id).filter(
                TeamMembership.team_id.in_(team_ids),
                TeamMembership.ended_at.is_(None),
            ).all()
        } if team_ids else set()
        leader_ids = {
            row[0] for row in db.query(TeamLeadership.user_id).filter(
                TeamLeadership.team_id.in_(team_ids),
                TeamLeadership.ended_at.is_(None),
            ).all()
        } if team_ids else set()
        visible_user_ids = member_ids | leader_ids
        visible_user_ids.add(current_user.id)
        predicates = []
        if team_ids:
            predicates.append(
                (TargetHistory.target_type == "TEAM") & TargetHistory.entity_id.in_(team_ids)
            )
        if visible_user_ids:
            predicates.append(
                (TargetHistory.target_type == "INDIVIDUAL") & TargetHistory.entity_id.in_(visible_user_ids)
            )
        query = query.filter(or_(*predicates) if predicates else false())

    rows = query.order_by(TargetHistory.created_at.desc()).limit(50).all()
    results = []
    for h, changer_name in rows:
        results.append(TargetHistoryItem(
            id=h.id,
            target_type=h.target_type,
            entity_id=h.entity_id,
            period_type=h.period_type,
            old_target=h.old_target,
            new_target=h.new_target,
            changed_by_name=changer_name or "System",
            change_reason=h.change_reason,
            created_at=h.created_at.isoformat() if h.created_at else "",
        ))
    return results


class BatchUpdateUserTargetsRequest(BaseModel):
    daily_target: Optional[int] = Field(None, ge=0)
    weekly_target: Optional[int] = Field(None, ge=0)
    monthly_target: Optional[int] = Field(None, ge=0)
    change_reason: Optional[str] = "Target revision"


class UserTargetsResponse(BaseModel):
    user_id: int
    user_name: str
    employee_code: str
    branch_id: Optional[int] = None
    daily_target: int = 0
    weekly_target: int = 0
    monthly_target: int = 0


@router.get("/user/{user_id}", response_model=UserTargetsResponse)
def get_user_admission_targets(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieves configured daily, weekly, and monthly admission targets for a specific user."""
    target_user = db.query(User).filter(User.id == user_id).first()
    if not target_user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    require_target_user_scope(db, current_user, target_user)

    targets = db.query(AdmissionTarget).filter(
        AdmissionTarget.target_type == "INDIVIDUAL",
        AdmissionTarget.user_id == user_id
    ).all()

    target_map = {t.period_type: t.target_admissions for t in targets}

    return UserTargetsResponse(
        user_id=target_user.id,
        user_name=target_user.full_name,
        employee_code=target_user.employee_code,
        branch_id=target_user.home_branch_id,
        daily_target=target_map.get("DAILY", 0),
        weekly_target=target_map.get("WEEKLY", 0),
        monthly_target=target_map.get("MONTHLY", 0),
    )


@router.put("/user/{user_id}", response_model=UserTargetsResponse)
def update_user_admission_targets(
    user_id: int,
    req: BatchUpdateUserTargetsRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN", "BRANCH_ADMIN"])),
):
    """
    Updates daily, weekly, and/or monthly admission targets for an employee.
    Maintains an immutable audit trail in target_history for modified targets only.
    """
    target_user = db.query(User).filter(User.id == user_id).first()
    if not target_user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    require_target_user_scope(db, current_user, target_user)

    target_updates = [
        ("DAILY", req.daily_target),
        ("WEEKLY", req.weekly_target),
        ("MONTHLY", req.monthly_target),
    ]

    now = utc_now()
    for period, target_val in target_updates:
        if target_val is not None:
            existing = db.query(AdmissionTarget).filter(
                AdmissionTarget.target_type == "INDIVIDUAL",
                AdmissionTarget.user_id == user_id,
                AdmissionTarget.period_type == period
            ).first()

            old_val = existing.target_admissions if existing else None

            # Only record modification if value actually changes or is newly created
            if existing:
                if existing.target_admissions == target_val:
                    continue
                existing.target_admissions = target_val
                existing.set_by = current_user.id
                existing.updated_at = now
                target_id = existing.id
            else:
                new_t = AdmissionTarget(
                    target_type="INDIVIDUAL",
                    user_id=user_id,
                    branch_id=target_user.home_branch_id or current_user.home_branch_id,
                    period_type=period,
                    target_admissions=target_val,
                    set_by=current_user.id,
                    created_at=now,
                    updated_at=now,
                )
                db.add(new_t)
                db.flush()
                target_id = new_t.id

            history = TargetHistory(
                target_id=target_id,
                target_type="INDIVIDUAL",
                entity_id=user_id,
                period_type=period,
                old_target=old_val,
                new_target=target_val,
                changed_by=current_user.id,
                change_reason=req.change_reason or "Target revision by admin",
                created_at=now,
            )
            db.add(history)

    db.commit()

    targets = db.query(AdmissionTarget).filter(
        AdmissionTarget.target_type == "INDIVIDUAL",
        AdmissionTarget.user_id == user_id
    ).all()
    target_map = {t.period_type: t.target_admissions for t in targets}

    return UserTargetsResponse(
        user_id=target_user.id,
        user_name=target_user.full_name,
        employee_code=target_user.employee_code,
        branch_id=target_user.home_branch_id,
        daily_target=target_map.get("DAILY", 0),
        weekly_target=target_map.get("WEEKLY", 0),
        monthly_target=target_map.get("MONTHLY", 0),
    )
