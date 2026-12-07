from datetime import datetime, timezone, timedelta, date
from zoneinfo import ZoneInfo
import re
from pydantic import BaseModel, Field
from decimal import Decimal
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from sqlalchemy import func, case, distinct, false, or_
from backend.app.core.database import get_db
from backend.app.models.all_models import (
    TeamMembership,
    IncentiveLedger,
    User,
    College,
    Application,
    Student,
    Team,
    Branch,
    AdminTeamAccess,
    TeamLeadership,
    BranchIncentiveRate,
    BranchCollege,
    utc_now,
    IncentiveCap,
    AuditLog,
    Notification,
)
from backend.app.schemas.all_schemas import (
    IncentiveSummaryResponse,
    IncentiveLedgerItemResponse,
    IncentiveMilestoneBreakdownResponse,
    IncentiveBranchKpiItem,
    IncentiveKpiCompanyTotal,
    IncentiveKpiSummaryResponse,
    IncentiveDrilldownApplicationItem,
    IncentiveCallerDrilldownItem,
    IncentiveTeamDrilldownItem,
    IncentiveBranchDrilldownResponse,
)
from backend.app.api.deps import get_current_user, RoleChecker

router = APIRouter(prefix="/incentives", tags=["Incentives"])
REPORTING_TZ = ZoneInfo("Asia/Kolkata")

PERSONAL_INCENTIVE_ROLES = {"CALLER", "TEAM_LEADER", "MANAGER", "ASSISTANT_MANAGER"}


def branch_admin_incentive_team_ids(db: Session, current_user: User) -> set[int]:
    """Return only active same-branch teams explicitly granted to this Branch Admin."""
    if not current_user.home_branch_id:
        return set()
    return {
        row[0] for row in db.query(AdminTeamAccess.team_id).join(
            Team, Team.id == AdminTeamAccess.team_id
        ).filter(
            AdminTeamAccess.admin_user_id == current_user.id,
            AdminTeamAccess.revoked_at.is_(None),
            Team.branch_id == current_user.home_branch_id,
            Team.active.is_(True),
        ).all()
    }


def branch_admin_incentive_owner_ids(db: Session, current_user: User) -> set[int]:
    """Return the Branch Admin and current members/leaders of their authorized teams."""
    team_ids = branch_admin_incentive_team_ids(db, current_user)
    owner_ids = {current_user.id}
    if team_ids:
        owner_ids.update(row[0] for row in db.query(TeamMembership.user_id).filter(
            TeamMembership.team_id.in_(team_ids), TeamMembership.ended_at.is_(None)
        ).all())
        owner_ids.update(row[0] for row in db.query(TeamLeadership.user_id).filter(
            TeamLeadership.team_id.in_(team_ids), TeamLeadership.ended_at.is_(None)
        ).all())
    return owner_ids


def apply_branch_admin_incentive_team_scope(query, db: Session, current_user: User, team_ids=None):
    """Fail-closed application scope for Branch Admin incentive aggregations."""
    if team_ids is None:
        team_ids = branch_admin_incentive_team_ids(db, current_user)
    return query.filter(Application.team_id.in_(team_ids) if team_ids else false())


def parse_date_range(
    period: Optional[str] = "ALL",
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    now: Optional[datetime] = None,
) -> tuple[Optional[datetime], Optional[datetime]]:
    """
    Parses period/date range filter based on final qualifying Manager approval timestamp.
    Supported periods: ALL, THIS_MONTH, LAST_MONTH, THIS_YEAR, CUSTOM
    """
    now_ist = now or datetime.now(REPORTING_TZ)
    if now_ist.tzinfo is None:
        now_ist = now_ist.replace(tzinfo=REPORTING_TZ)
    now_ist = now_ist.astimezone(REPORTING_TZ)
    if not period or period.upper() == "ALL":
        return None, None

    p = period.upper()
    if p == "THIS_MONTH":
        range_start = datetime(now_ist.year, now_ist.month, 1, tzinfo=REPORTING_TZ)
        next_month = datetime(now_ist.year + (now_ist.month == 12), (now_ist.month % 12) + 1, 1, tzinfo=REPORTING_TZ)
        return range_start.astimezone(timezone.utc), (next_month - timedelta(microseconds=1)).astimezone(timezone.utc)

    elif p == "LAST_MONTH":
        first_of_this_month = datetime(now_ist.year, now_ist.month, 1, tzinfo=REPORTING_TZ)
        if now_ist.month == 1:
            range_start = datetime(now_ist.year - 1, 12, 1, tzinfo=REPORTING_TZ)
        else:
            range_start = datetime(now_ist.year, now_ist.month - 1, 1, tzinfo=REPORTING_TZ)
        return range_start.astimezone(timezone.utc), (first_of_this_month - timedelta(microseconds=1)).astimezone(timezone.utc)

    elif p == "THIS_YEAR":
        range_start = datetime(now_ist.year, 1, 1, tzinfo=REPORTING_TZ)
        range_end = datetime(now_ist.year + 1, 1, 1, tzinfo=REPORTING_TZ) - timedelta(microseconds=1)
        return range_start.astimezone(timezone.utc), range_end.astimezone(timezone.utc)

    elif p == "CUSTOM":
        range_start = None
        range_end = None
        if start_date:
            try:
                if re.fullmatch(r"\d{4}-\d{2}-\d{2}", start_date):
                    dt = datetime.combine(date.fromisoformat(start_date), datetime.min.time(), tzinfo=REPORTING_TZ)
                else:
                    dt = datetime.fromisoformat(start_date.replace("Z", "+00:00"))
                    dt = dt if dt.tzinfo else dt.replace(tzinfo=REPORTING_TZ)
                range_start = dt.astimezone(timezone.utc)
            except Exception:
                raise HTTPException(status_code=400, detail="Invalid start_date format. Expected ISO-8601.")
        if end_date:
            try:
                if re.fullmatch(r"\d{4}-\d{2}-\d{2}", end_date):
                    dt = datetime.combine(date.fromisoformat(end_date), datetime.max.time(), tzinfo=REPORTING_TZ)
                else:
                    dt = datetime.fromisoformat(end_date.replace("Z", "+00:00"))
                    dt = dt if dt.tzinfo else dt.replace(tzinfo=REPORTING_TZ)
                range_end = dt.astimezone(timezone.utc)
            except Exception:
                raise HTTPException(status_code=400, detail="Invalid end_date format. Expected ISO-8601.")
        if range_start and range_end and range_start > range_end:
            raise HTTPException(status_code=400, detail="start_date must be on or before end_date.")
        return range_start, range_end

    else:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported period '{period}'. Supported values: ALL, THIS_MONTH, LAST_MONTH, THIS_YEAR, CUSTOM."
        )


def check_incentive_view_access(current_user: User, target_user_id: str, db: Session):
    """Enforces strict role hierarchy and branch/team scoping for incentive inspection."""
    role = current_user.role_code
    if role == "SUPER_ADMIN":
        return

    t_id = int(target_user_id) if str(target_user_id).isdigit() else target_user_id

    if role in PERSONAL_INCENTIVE_ROLES:
        if t_id != current_user.id:
            raise HTTPException(
                status_code=403,
                detail="Access denied: Only your own personal incentive balance may be viewed."
            )
        return

    if role == "BRANCH_ADMIN" and t_id == current_user.id:
        return

    if role != "BRANCH_ADMIN":
        raise HTTPException(status_code=403, detail="Access denied: incentive data is not available for this role.")

    target_user = db.query(User).filter(User.id == t_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="Target user not found.")

    if not current_user.home_branch_id or target_user.home_branch_id != current_user.home_branch_id:
        raise HTTPException(status_code=403, detail="Access denied: cannot view incentives outside your branch.")
    team_ids = branch_admin_incentive_team_ids(db, current_user)
    if not team_ids:
        raise HTTPException(status_code=403, detail="Access denied: no authorized team is configured for this Branch Admin.")
    member = db.query(TeamMembership.id).filter(
        TeamMembership.user_id == target_user.id,
        TeamMembership.team_id.in_(team_ids),
        TeamMembership.ended_at.is_(None),
    ).first()
    leader = db.query(TeamLeadership.id).filter(
        TeamLeadership.user_id == target_user.id,
        TeamLeadership.team_id.in_(team_ids),
        TeamLeadership.ended_at.is_(None),
    ).first()
    if not member and not leader:
        raise HTTPException(status_code=403, detail="Access denied: employee is outside your authorized team scope.")


@router.get("/summary", response_model=IncentiveSummaryResponse)
def get_incentive_summary(
    user_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Calculates the twelve reconciled financial metrics, enforcing Rule 10: zero-baseline and non-negative payable balance."""
    if current_user.role_code in PERSONAL_INCENTIVE_ROLES:
        if user_id and str(user_id) != str(current_user.id):
            raise HTTPException(
                status_code=403,
                detail="Access denied: Direct API requests cannot bypass the personal ownership filter."
            )
        target_user_id = current_user.id
    elif current_user.role_code in {"SUPER_ADMIN", "BRANCH_ADMIN"}:
        target_user_id = user_id or current_user.id
        if user_id:
            check_incentive_view_access(current_user, user_id, db)
    else:
        raise HTTPException(status_code=403, detail="Access denied: incentive summaries are not available for this role.")

    # 1. Opening baseline starts strictly at Rs.0.00
    # 2. Historical Gross Earned (All EARNED and LOST records)
    t_uid = int(target_user_id) if str(target_user_id).isdigit() else target_user_id
    hist_gross = db.query(func.coalesce(func.sum(IncentiveLedger.amount), 0.0)).filter(
        IncentiveLedger.owner_user_id == t_uid,
        IncentiveLedger.status.in_(["EARNED", "LOST"])
    ).scalar()

    # 3. Currently Eligible Earned (Only valid EARNED records)
    eligible_earned = db.query(func.coalesce(func.sum(IncentiveLedger.amount), 0.0)).filter(
        IncentiveLedger.owner_user_id == t_uid,
        IncentiveLedger.status == "EARNED"
    ).scalar()

    # 4. Approved Adjustments
    adj_sum = 0.0

    # 5. Net Payable Entitlement
    net_payable_entitlement = float(eligible_earned) + float(adj_sum)

    # 6. Disbursements & Reversals (Zero until live banking module attached)
    gross_disbursements = 0.0
    reversed_disbursements = 0.0
    net_cash_paid = gross_disbursements - reversed_disbursements

    # 7. Remaining Payable Amount (Strictly Clamped to Non-Negative >= 0 per Rule 10)
    remaining_payable = max(0.0, net_payable_entitlement - net_cash_paid)

    # 8. Deficit Calculation (Excess cash retained when cancellation occurs after payout)
    gross_deficit = max(0.0, net_cash_paid - net_payable_entitlement)
    remaining_debt = gross_deficit

    return IncentiveSummaryResponse(
        beneficiary_user_id=str(target_user_id),
        historical_gross_earned=float(hist_gross),
        currently_eligible_earned=float(eligible_earned),
        approved_credits_deductions=float(adj_sum),
        net_payable_entitlement=net_payable_entitlement,
        gross_successful_disbursements=gross_disbursements,
        reversed_disbursements=reversed_disbursements,
        net_cash_paid_and_retained=net_cash_paid,
        remaining_payable_amount=remaining_payable,
        gross_recoverable_deficit=gross_deficit,
        remaining_recoverable_debt=remaining_debt,
    )


@router.get("/ledger", response_model=List[IncentiveLedgerItemResponse])
def list_ledger_entries(
    user_id: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Returns immutable ledger records for audited inspection."""
    role = current_user.role_code
    if role in PERSONAL_INCENTIVE_ROLES:
        if user_id and str(user_id) != str(current_user.id):
            raise HTTPException(
                status_code=403,
                detail="Access denied: Direct API requests cannot bypass the personal ownership filter."
            )
        owner_ids = {current_user.id}
    elif role == "BRANCH_ADMIN":
        if user_id:
            check_incentive_view_access(current_user, user_id, db)
            owner_ids = {int(user_id) if str(user_id).isdigit() else user_id}
        else:
            owner_ids = branch_admin_incentive_owner_ids(db, current_user)
    elif role == "SUPER_ADMIN":
        target_user_id = user_id or current_user.id
        owner_ids = None if not user_id else {int(user_id) if str(user_id).isdigit() else user_id}
    else:
        raise HTTPException(status_code=403, detail="Access denied: incentive ledger is not available for this role.")

    query = db.query(IncentiveLedger)
    if owner_ids is not None:
        query = query.filter(IncentiveLedger.owner_user_id.in_(owner_ids) if owner_ids else false())

    if status:
        query = query.filter(IncentiveLedger.status == status)

    entries = query.order_by(IncentiveLedger.qualified_at.desc()).all()
    results: List[IncentiveLedgerItemResponse] = []
    for e in entries:
        app = db.query(Application).filter(Application.id == e.application_id).first()
        u = db.query(User).filter(User.id == e.owner_user_id).first()
        student = db.query(Student).filter(Student.id == app.student_id).first() if app else None
        col = db.query(College).filter(College.id == app.college_id).first() if app else None
        results.append(IncentiveLedgerItemResponse(
            id=str(e.id),
            application_id=str(e.application_id),
            app_no=app.app_no if app else f"APP-{e.application_id}",
            student_name=student.full_name if student else "Candidate",
            college_name=col.name if col else "Partner College",
            beneficiary_user_id=str(e.owner_user_id),
            beneficiary_name=u.full_name if u else "Unknown",
            college_id=str(app.college_id) if app else "1",
            milestone_stage="FINAL_ENROLLMENT",
            amount=float(e.amount) if e.amount is not None else None,
            status=e.status,
            notes=getattr(e, "notes", None),
            created_at=e.qualified_at,
            lost_at=e.lost_at,
        ))
    return results


@router.get("/breakdown", response_model=List[IncentiveMilestoneBreakdownResponse])
def get_incentive_breakdown(
    user_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Returns SQL-aggregated incentives earned by college and milestone, scoped strictly by personal ownership for TLs and Callers."""
    if current_user.role_code in PERSONAL_INCENTIVE_ROLES:
        if user_id and str(user_id) != str(current_user.id):
            raise HTTPException(
                status_code=403,
                detail="Access denied: Direct API requests cannot bypass the personal ownership filter."
            )
        target_user_id = current_user.id
    elif current_user.role_code in {"SUPER_ADMIN", "BRANCH_ADMIN"}:
        target_user_id = user_id or current_user.id
        if user_id:
            check_incentive_view_access(current_user, user_id, db)
    else:
        raise HTTPException(status_code=403, detail="Access denied: incentive breakdown is not available for this role.")

    # SQL aggregation grouping by college
    t_uid = int(target_user_id) if str(target_user_id).isdigit() else target_user_id
    results = db.query(
        Application.college_id,
        func.count(IncentiveLedger.id).label("qualifying_count"),
        func.coalesce(func.sum(IncentiveLedger.amount), 0.0).label("total_amount")
    ).join(
        Application,
        Application.id == IncentiveLedger.application_id,
    ).filter(
        IncentiveLedger.owner_user_id == t_uid,
        IncentiveLedger.status == "EARNED"
    ).group_by(
        Application.college_id
    ).all()

    breakdown = []
    for r in results:
        col = db.query(College).filter(College.id == r.college_id).first()
        col_name = col.name if col else r.college_id
        breakdown.append(IncentiveMilestoneBreakdownResponse(
            college_id=r.college_id,
            college_name=col_name,
            milestone_stage="FINAL_ENROLLMENT",
            qualifying_count=r.qualifying_count,
            total_amount=float(r.total_amount),
        ))
    return breakdown


@router.get("/kpi/summary", response_model=IncentiveKpiSummaryResponse)
def get_incentive_kpi_summary(
    branch_id: Optional[str] = Query(None),
    period: Optional[str] = Query("ALL"),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Returns high-performance SQL aggregated incentive totals.
    Super Admin sees company-wide totals across all 4 branches (or filtered branch).
    Branch Admin sees strictly their authorized branch metrics.
    TLs, Managers, and Callers receive 403 Forbidden.
    """
    if current_user.role not in ["SUPER_ADMIN", "BRANCH_ADMIN"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Only Super Admin and Branch Admins can access incentive KPI summaries."
        )

    def get_branch_rec(identifier):
        if not identifier or identifier == "ALL":
            return None
        if isinstance(identifier, int) or (isinstance(identifier, str) and str(identifier).isdigit()):
            return db.query(Branch).filter(Branch.id == int(identifier)).first()
        return db.query(Branch).filter(func.upper(Branch.code) == str(identifier).upper()).first()

    user_branch = get_branch_rec(current_user.home_branch_id or current_user.branch_id)

    if current_user.role == "BRANCH_ADMIN":
        if not user_branch:
            raise HTTPException(status_code=403, detail="Access denied: Branch Admin has no assigned branch.")
        if branch_id:
            req_b = get_branch_rec(branch_id)
            if not req_b or req_b.id != user_branch.id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Access denied: Branch Admin cannot access another branch's incentive summary."
                )
        effective_branch_id = user_branch.id if user_branch else None
    else:
        # Super Admin
        req_b = get_branch_rec(branch_id)
        if branch_id and branch_id != "ALL" and not req_b:
            raise HTTPException(status_code=404, detail=f"Branch '{branch_id}' not found.")
        effective_branch_id = req_b.id if req_b else None

    range_start, range_end = parse_date_range(period, start_date, end_date)

    # Base SQL aggregation query
    query = db.query(
        Application.branch_id,
        func.coalesce(func.sum(case((IncentiveLedger.status == "EARNED", IncentiveLedger.amount), else_=0.0)), 0.0).label("earned_amount"),
        func.count(distinct(case((IncentiveLedger.status == "EARNED", IncentiveLedger.application_id), else_=None))).label("qualifying_count"),
        func.coalesce(func.sum(case((IncentiveLedger.status == "LOST", IncentiveLedger.amount), else_=0.0)), 0.0).label("lost_amount"),
        func.count(distinct(case((IncentiveLedger.status == "LOST", IncentiveLedger.application_id), else_=None))).label("lost_count"),
        func.count(distinct(case((IncentiveLedger.status == "NOT_CONFIGURED", IncentiveLedger.application_id), else_=None))).label("unconfigured_count"),
    ).join(
        Application,
        IncentiveLedger.application_id == Application.id
    )

    if range_start:
        query = query.filter(IncentiveLedger.qualified_at >= range_start)
    if range_end:
        query = query.filter(IncentiveLedger.qualified_at <= range_end)

    if effective_branch_id:
        query = query.filter(Application.branch_id == effective_branch_id)

    if current_user.role_code == "BRANCH_ADMIN":
        query = apply_branch_admin_incentive_team_scope(query, db, current_user)

    query = query.group_by(Application.branch_id)
    rows = query.all()

    # Map aggregated results by branch_id
    all_branches = db.query(Branch).all()
    b_id_to_code = {b.id: b.code for b in all_branches}

    data_by_branch = {}
    for r in rows:
        b_code = b_id_to_code.get(r.branch_id, str(r.branch_id))
        data_by_branch[b_code] = {
            "earned_amount": float(r.earned_amount),
            "qualifying_count": int(r.qualifying_count),
            "lost_amount": float(r.lost_amount),
            "lost_count": int(r.lost_count),
            "unconfigured_count": int(r.unconfigured_count),
        }

    # Determine which branches to return. Branch Admins receive only their assigned branch;
    # Super Admin output follows the database branch rows, including valid configured branches.
    if current_user.role == "BRANCH_ADMIN":
        target_branches = [{"id": user_branch.code, "name": user_branch.name, "city": user_branch.city}]
    elif effective_branch_id:
        req_b = db.query(Branch).filter(Branch.id == effective_branch_id).first()
        target_branches = ([{"id": req_b.code, "name": req_b.name, "city": req_b.city}] if req_b else [])
    else:
        target_branches = [
            {"id": b.code, "name": b.name, "city": b.city}
            for b in db.query(Branch).order_by(Branch.code).all()
        ]

    branch_items = []
    comp_earned = 0.0
    comp_qualifying = 0
    comp_lost = 0.0
    comp_lost_count = 0
    comp_unconfigured = 0

    for b in target_branches:
        b_data = data_by_branch.get(b["id"], {
            "earned_amount": 0.0,
            "qualifying_count": 0,
            "lost_amount": 0.0,
            "lost_count": 0,
            "unconfigured_count": 0,
        })
        branch_items.append(IncentiveBranchKpiItem(
            branch_id=b["id"],
            branch_name=b["name"],
            city=b["city"],
            earned_amount=b_data["earned_amount"],
            qualifying_admissions_count=b_data["qualifying_count"],
            lost_amount=b_data["lost_amount"],
            lost_admissions_count=b_data["lost_count"],
            unconfigured_count=b_data["unconfigured_count"],
        ))
        comp_earned += b_data["earned_amount"]
        comp_qualifying += b_data["qualifying_count"]
        comp_lost += b_data["lost_amount"]
        comp_lost_count += b_data["lost_count"]
        comp_unconfigured += b_data["unconfigured_count"]

    return IncentiveKpiSummaryResponse(
        period=period.upper() if period else "ALL",
        start_date=range_start.isoformat() if range_start else None,
        end_date=range_end.isoformat() if range_end else None,
        company_total=IncentiveKpiCompanyTotal(
            earned_amount=comp_earned,
            qualifying_admissions_count=comp_qualifying,
            lost_amount=comp_lost,
            lost_admissions_count=comp_lost_count,
            unconfigured_count=comp_unconfigured,
        ),
        branches=branch_items,
    )


@router.get("/kpi/branch/{branch_id}", response_model=IncentiveBranchDrilldownResponse)
def get_incentive_branch_drilldown(
    branch_id: str,
    period: Optional[str] = Query("ALL"),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in ["SUPER_ADMIN", "BRANCH_ADMIN"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Only Super Admin and Branch Admins can access incentive drilldown."
        )

    def get_branch_rec(identifier):
        if not identifier or identifier == "ALL":
            return None
        if isinstance(identifier, int) or (isinstance(identifier, str) and str(identifier).isdigit()):
            return db.query(Branch).filter(Branch.id == int(identifier)).first()
        return db.query(Branch).filter(func.upper(Branch.code) == str(identifier).upper()).first()

    target_branch = get_branch_rec(branch_id)
    if not target_branch:
        raise HTTPException(status_code=404, detail=f"Branch '{branch_id}' not found.")

    user_branch = get_branch_rec(current_user.home_branch_id or current_user.branch_id)
    if current_user.role == "BRANCH_ADMIN":
        if not user_branch or user_branch.id != target_branch.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: Branch Admin cannot access another branch's incentive drilldown."
            )

    range_start, range_end = parse_date_range(period, start_date, end_date)

    if current_user.role_code == "BRANCH_ADMIN":
        authorized_team_ids = branch_admin_incentive_team_ids(db, current_user)
        branch_teams = db.query(Team).filter(
            Team.branch_id == target_branch.id,
            Team.id.in_(authorized_team_ids) if authorized_team_ids else false(),
        ).all()
        ledger_query = db.query(
            IncentiveLedger, Application
        ).join(
            Application,
            IncentiveLedger.application_id == Application.id
        ).filter(Application.branch_id == target_branch.id)
        ledger_query = apply_branch_admin_incentive_team_scope(ledger_query, db, current_user, authorized_team_ids)
    else:
        branch_teams = db.query(Team).filter(Team.branch_id == target_branch.id).all()
        ledger_query = db.query(
            IncentiveLedger, Application
        ).join(
            Application,
            IncentiveLedger.application_id == Application.id
        ).filter(
            Application.branch_id == target_branch.id
        )

    if range_start:
        ledger_query = ledger_query.filter(IncentiveLedger.qualified_at >= range_start)
    if range_end:
        ledger_query = ledger_query.filter(IncentiveLedger.qualified_at <= range_end)

    results = ledger_query.order_by(IncentiveLedger.qualified_at.desc()).all()

    teams_data: dict[str, dict] = {}
    for t in branch_teams:
        t_id_str = str(t.id)
        teams_data[t_id_str] = {
            "team_id": t_id_str,
            "team_name": t.name,
            "branch_id": target_branch.code,
            "manager_name": getattr(t, "manager_name", None),
            "tl_name": getattr(t, "tl_name", None),
            "earned_amount": 0.0,
            "qualifying_admissions_count": 0,
            "lost_amount": 0.0,
            "unconfigured_count": 0,
            "callers": {},
        }

    branch_earned = 0.0
    branch_qualifying = 0
    branch_lost = 0.0
    branch_unconfigured = 0

    for ledger, app in results:
        t_id_str = str(app.team_id) if app.team_id else "UNASSIGNED_TEAM"
        if t_id_str not in teams_data:
            teams_data[t_id_str] = {
                "team_id": t_id_str,
                "team_name": getattr(app, "team_name", "Direct / Unassigned Team"),
                "branch_id": target_branch.code,
                "manager_name": None,
                "tl_name": None,
                "earned_amount": 0.0,
                "qualifying_admissions_count": 0,
                "lost_amount": 0.0,
                "unconfigured_count": 0,
                "callers": {},
            }

        caller_id_str = str(ledger.owner_user_id)
        caller_user = db.query(User).filter(User.id == ledger.owner_user_id).first()
        caller_name = caller_user.full_name if caller_user else "Caller"

        if caller_id_str not in teams_data[t_id_str]["callers"]:
            teams_data[t_id_str]["callers"][caller_id_str] = {
                "caller_id": caller_id_str,
                "caller_name": caller_name,
                "team_id": t_id_str,
                "team_name": teams_data[t_id_str]["team_name"],
                "branch_id": target_branch.code,
                "earned_amount": 0.0,
                "qualifying_admissions_count": 0,
                "lost_amount": 0.0,
                "unconfigured_count": 0,
                "applications": [],
            }

        mgr_name = None
        if hasattr(app, "stage_history") and app.stage_history:
            for h in reversed(app.stage_history):
                if h.get("stage") == "FINAL_ENROLLMENT" and h.get("decisionStatus") == "APPROVED":
                    mgr_name = h.get("decidedByUserName")
                    break

        app_item = IncentiveDrilldownApplicationItem(
            application_id=str(app.id),
            student_name=app.student.full_name if app.student else getattr(app, "student_name", "Student"),
            student_phone=app.student.phone if app.student else getattr(app, "student_phone", ""),
            student_city=app.student.city if app.student else getattr(app, "student_city", ""),
            college_id=str(app.college_id),
            college_name=app.college.name if app.college else getattr(app, "college_name", "College"),
            course_name=app.course_of_interest or getattr(app, "course_name", "Degree Course"),
            branch_id=target_branch.code,
            branch_name=target_branch.name,
            team_id=t_id_str,
            team_name=teams_data[t_id_str]["team_name"],
            caller_id=caller_id_str,
            caller_name=caller_name,
            milestone_stage="FINAL_ENROLLMENT",
            amount=float(ledger.amount) if ledger.amount is not None else 0.0,
            status=ledger.status,
            approval_date=ledger.qualified_at.isoformat() if ledger.qualified_at else None,
            approved_by_manager_name=mgr_name,
            lost_at=ledger.lost_at.isoformat() if ledger.lost_at else None,
            notes=getattr(ledger, "notes", None),
        )

        teams_data[t_id_str]["callers"][caller_id_str]["applications"].append(app_item)

        if ledger.status == "EARNED":
            amt = float(ledger.amount or 0.0)
            teams_data[t_id_str]["earned_amount"] += amt
            teams_data[t_id_str]["qualifying_admissions_count"] += 1
            teams_data[t_id_str]["callers"][caller_id_str]["earned_amount"] += amt
            teams_data[t_id_str]["callers"][caller_id_str]["qualifying_admissions_count"] += 1
            branch_earned += amt
            branch_qualifying += 1
        elif ledger.status == "LOST":
            amt = float(ledger.amount or 0.0)
            teams_data[t_id_str]["lost_amount"] += amt
            teams_data[t_id_str]["callers"][caller_id_str]["lost_amount"] += amt
            branch_lost += amt
        elif ledger.status == "NOT_CONFIGURED":
            teams_data[t_id_str]["unconfigured_count"] += 1
            teams_data[t_id_str]["callers"][caller_id_str]["unconfigured_count"] += 1
            branch_unconfigured += 1

    team_items = []
    for t_id_str, t_dict in teams_data.items():
        caller_items = []
        for c_id_str, c_dict in t_dict["callers"].items():
            caller_items.append(IncentiveCallerDrilldownItem(
                caller_id=c_dict["caller_id"],
                caller_name=c_dict["caller_name"],
                team_id=c_dict["team_id"],
                team_name=c_dict["team_name"],
                branch_id=c_dict["branch_id"],
                earned_amount=c_dict["earned_amount"],
                qualifying_admissions_count=c_dict["qualifying_admissions_count"],
                lost_amount=c_dict["lost_amount"],
                unconfigured_count=c_dict["unconfigured_count"],
                applications=c_dict["applications"],
            ))
        team_items.append(IncentiveTeamDrilldownItem(
            team_id=t_dict["team_id"],
            team_name=t_dict["team_name"],
            branch_id=t_dict["branch_id"],
            manager_name=t_dict["manager_name"],
            tl_name=t_dict["tl_name"],
            earned_amount=t_dict["earned_amount"],
            qualifying_admissions_count=t_dict["qualifying_admissions_count"],
            lost_amount=t_dict["lost_amount"],
            unconfigured_count=t_dict["unconfigured_count"],
            callers=caller_items,
        ))

    return IncentiveBranchDrilldownResponse(
        branch_id=target_branch.code,
        branch_name=target_branch.name,
        city=target_branch.city,
        earned_amount=branch_earned,
        qualifying_admissions_count=branch_qualifying,
        lost_amount=branch_lost,
        unconfigured_count=branch_unconfigured,
        teams=team_items,
    )


@router.post("/ledger/{id}/resolve")
def resolve_unconfigured_incentive(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Preserve the immutable NOT_CONFIGURED ledger entry.

    Governance rule O8 requires any later settlement to be recorded as a separate,
    audited incentive adjustment. That workflow is not implemented yet, so this
    endpoint fails closed rather than mutating the financial ledger.
    """
    if current_user.role_code not in ["BRANCH_ADMIN", "SUPER_ADMIN"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Only authorized Branch Admin or Super Admin can resolve unconfigured rates."
        )

    ledger = db.query(IncentiveLedger).filter(IncentiveLedger.id == id).first()
    if not ledger:
        raise HTTPException(status_code=404, detail="Ledger entry not found.")

    if ledger.status != "NOT_CONFIGURED":
        raise HTTPException(status_code=400, detail="Only NOT_CONFIGURED ledger entries can be resolved.")

    app = db.query(Application).filter(Application.id == ledger.application_id).first()
    if not app:
        raise HTTPException(status_code=404, detail="Associated application not found.")

    if current_user.role_code == "BRANCH_ADMIN":
        if app.branch_id != current_user.home_branch_id:
            raise HTTPException(status_code=403, detail="Access denied: Cannot resolve incentives for another branch.")
        access = db.query(AdminTeamAccess).filter(
            AdminTeamAccess.admin_user_id == current_user.id,
            AdminTeamAccess.team_id == app.team_id,
            AdminTeamAccess.revoked_at.is_(None)
        ).first()
        if not access:
            raise HTTPException(status_code=403, detail="Access denied: Branch Admin does not have access to this team.")

    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail=(
            "This NOT_CONFIGURED ledger entry is immutable. A separate audited "
            "incentive adjustment workflow is required and is not available."
        ),
    )


@router.get("/export")
def export_incentives(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Rule 30: Only Super Admin can export data."""
    if current_user.role_code != "SUPER_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Only Super Admin is authorized to export data."
        )

    entries = db.query(IncentiveLedger).all()
    return {
        "export_date": datetime.now(timezone.utc).isoformat(),
        "exported_by": current_user.employee_code,
        "total_records": len(entries),
        "data": [
            {
                "id": e.id,
                "application_id": e.application_id,
                "owner_user_id": e.owner_user_id,
                "amount": float(e.amount or 0.0),
                "status": e.status,
            }
            for e in entries
        ]
    }


class SetCapRequest(BaseModel):
    college_id: int
    max_amount: Decimal
    effective_from: Optional[date] = None
    effective_to: Optional[date] = None


@router.post("/caps")
def set_or_lower_incentive_cap(
    req: SetCapRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    if current_user.role_code != "SUPER_ADMIN":
        raise HTTPException(status_code=403, detail="Only Super Admin can configure incentive caps.")

    today = req.effective_from or date.today()

    # Owner Decision O7: a cap cannot be lowered across active or future rates.
    # Check before changing cap rows so the caller receives a useful conflict
    # response while the database trigger remains the final integrity guard.
    overlapping_rates = db.query(BranchIncentiveRate).filter(
        BranchIncentiveRate.college_id == req.college_id,
        BranchIncentiveRate.amount > req.max_amount,
        BranchIncentiveRate.effective_from < req.effective_to if req.effective_to else True,
        or_(
            BranchIncentiveRate.effective_to.is_(None),
            BranchIncentiveRate.effective_to > today,
        ),
    ).all()
    if overlapping_rates:
        raise HTTPException(
            status_code=409,
            detail={
                "message": "Conflicting branch rates must be revised before this cap can be set.",
                "conflicting_rates": [
                    {
                        "rate_id": rate.id,
                        "branch_id": rate.branch_id,
                        "amount": float(rate.amount),
                        "effective_from": rate.effective_from.isoformat(),
                        "effective_to": rate.effective_to.isoformat() if rate.effective_to else None,
                    }
                    for rate in overlapping_rates
                ],
            },
        )

    existing_same_day = db.query(IncentiveCap).filter(
        IncentiveCap.college_id == req.college_id,
        IncentiveCap.effective_from == today
    ).first()
    if existing_same_day:
        existing_same_day.max_amount = req.max_amount
        new_cap = existing_same_day
    else:
        prev_caps = db.query(IncentiveCap).filter(
            IncentiveCap.college_id == req.college_id,
            or_(IncentiveCap.effective_to.is_(None), IncentiveCap.effective_to >= today)
        ).all()
        for pc in prev_caps:
            if pc.effective_from < today:
                pc.effective_to = today
            else:
                db.delete(pc)
        db.flush()

        new_cap = IncentiveCap(
            college_id=req.college_id,
            max_amount=req.max_amount,
            effective_from=today,
            effective_to=req.effective_to,
            set_by=current_user.id
        )
        db.add(new_cap)
    db.flush()

    db.add(AuditLog(
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        action="SET_INCENTIVE_CAP",
        entity_type="INCENTIVE_CAP",
        entity_id=str(new_cap.id),
        after_values={"college_id": req.college_id, "max_amount": float(req.max_amount)}
    ))

    db.commit()
    db.refresh(new_cap)
    return {
        "id": new_cap.id,
        "college_id": new_cap.college_id,
        "max_amount": float(new_cap.max_amount),
        "notified_rates_count": 0
    }

class RateConfiguration(BaseModel):
    model_config = {"extra": "forbid"}
    branch_id: int = Field(gt=0)
    college_id: int = Field(gt=0)
    amount: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    effective_from: date
    effective_to: date | None = None
    supersedes_id: int | None = Field(default=None, gt=0)


@router.post("/branch-rates", status_code=201)
def configure_branch_rate(
    req: RateConfiguration, db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN"])),
):
    today = utc_now().astimezone(REPORTING_TZ).date()
    if req.effective_from < today or (req.effective_to and req.effective_to <= req.effective_from):
        raise HTTPException(status_code=422, detail="Choose a non-retroactive, nonempty effective interval.")
    allocation = db.query(BranchCollege).filter_by(branch_id=req.branch_id, college_id=req.college_id).with_for_update().first()
    if not allocation or not allocation.active:
        raise HTTPException(status_code=409, detail="College must be allocated to the selected branch.")
    previous_end = None
    try:
        if req.supersedes_id is not None:
            previous = db.query(BranchIncentiveRate).filter_by(
                id=req.supersedes_id, branch_id=req.branch_id, college_id=req.college_id
            ).with_for_update().first()
            if not previous:
                raise HTTPException(status_code=404, detail="Prior rate not found for this allocation.")
            if (req.effective_from <= max(today, previous.effective_from) or
                previous.effective_to is not None and req.effective_from > previous.effective_to):
                raise HTTPException(status_code=422, detail="A replacement must begin at a future boundary within the prior interval.")
            previous_end = previous.effective_to
            previous.effective_to = req.effective_from
            db.flush()
        rate = BranchIncentiveRate(
            branch_id=req.branch_id, college_id=req.college_id, amount=req.amount,
            effective_from=req.effective_from, effective_to=req.effective_to,
            configured_by=current_user.id,
        )
        db.add(rate)
        db.flush()
        result = {
            "id": rate.id, "branch_id": rate.branch_id, "college_id": rate.college_id,
            "amount": str(rate.amount), "effective_from": rate.effective_from.isoformat(),
            "effective_to": rate.effective_to.isoformat() if rate.effective_to else None,
        }
        db.add(AuditLog(
            actor_user_id=current_user.id, actor_role=current_user.role_code, branch_id=req.branch_id,
            entity_type="BRANCH_INCENTIVE_RATE", entity_id=str(rate.id), action="BRANCH_RATE_CONFIGURED",
            before_values={"prior_rate_id": req.supersedes_id,
                           "prior_effective_to": previous_end.isoformat() if previous_end else None},
            after_values=result,
        ))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Rate conflicts with an existing interval or the approved cap.") from None
    return result

@router.get("/branch-rates")
def list_branch_rates(
    college_id: int = Query(gt=0), db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN"])),
):
    allocations = db.query(BranchCollege, Branch).join(Branch, Branch.id == BranchCollege.branch_id).filter(
        BranchCollege.college_id == college_id, BranchCollege.active.is_(True)
    ).order_by(Branch.name).all()
    rates = db.query(BranchIncentiveRate).filter_by(college_id=college_id).order_by(
        BranchIncentiveRate.effective_from.desc(), BranchIncentiveRate.id.desc()
    ).all()
    return {
        "branches": [{"id": branch.id, "name": branch.name} for _, branch in allocations],
        "rates": [{
            "id": rate.id, "branch_id": rate.branch_id, "amount": str(rate.amount),
            "effective_from": rate.effective_from.isoformat(),
            "effective_to": rate.effective_to.isoformat() if rate.effective_to else None,
        } for rate in rates],
    }
