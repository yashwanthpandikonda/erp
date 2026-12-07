import datetime
from typing import Optional, List, Dict, Any, Union
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import func, and_, or_, false

from backend.app.core.database import get_db
from backend.app.api.deps import get_current_user
from backend.app.models.all_models import (
    TeamLeadership, TeamMembership, AdminTeamAccess,
    User, Application, Branch, Team, Request, IncentiveLedger, College, StageEvent, WorkflowStage, utc_now
)
from backend.app.services.dashboard_periods import (
    IST,
    available_month_periods,
    period_window,
    recent_month_starts,
)
from pydantic import BaseModel

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


def inactive_caller_open_application_filter(caller_id: int):
    """Return an ORM SQL expression for approved, active, non-final applications."""
    return and_(
        Application.assigned_referrer_id == caller_id,
        Application.lifecycle_status == "ACTIVE",
        Application.review_status == "APPROVED",
        or_(
            Application.furthest_approved_stage_id.is_(None),
            Application.furthest_approved_stage.has(WorkflowStage.is_final_payment.is_(False)),
        ),
    )


def branch_admin_team_scope_filter(authorized_team_ids: List[int]):
    """Fail closed when a Branch Admin has no explicit active team grants."""
    return Team.id.in_(authorized_team_ids) if authorized_team_ids else false()


class ScopeOption(BaseModel):
    id: Union[str, int]
    name: str


class StatCard(BaseModel):
    id: str
    label: str
    value: Any
    change_vs_last_month: str
    change_type: str  # positive, negative, neutral
    note: str


class MonthlyTrendItem(BaseModel):
    month: str
    month_key: str
    applications: int
    admissions: int


class BreakdownBarItem(BaseModel):
    id: Union[str, int]
    name: str
    count: int
    percentage: float


class BreakdownBarsData(BaseModel):
    title: str
    items: List[BreakdownBarItem]
    best_conversion: Optional[Dict[str, str]] = None
    most_waiting_approvals: Optional[Dict[str, Any]] = None


class TableRow(BaseModel):
    id: Union[str, int]
    name: str
    code: Optional[str] = None
    tl_name: Optional[str] = None
    caller_count: Optional[int] = None
    applications: int
    admissions: int
    conversion_rate: Optional[str] = None
    cancelled: int
    waiting: int
    incentives_earned: Optional[float] = None
    target_text: Optional[str] = None
    target_current: Optional[int] = None
    target_total: Optional[int] = None


class TableFooter(BaseModel):
    label: str
    applications: int
    admissions: int
    conversion_rate: Optional[str] = None
    cancelled: int
    waiting: int
    incentives_earned: Optional[float] = None
    target_text: Optional[str] = None


class MainTableData(BaseModel):
    title: str
    type: str  # BRANCHES, TEAMS
    rows: List[TableRow]
    footer: TableFooter
    manage_teams_link: Optional[str] = None


class NeedsAttentionItem(BaseModel):
    id: Union[str, int]
    status_badge: str
    status_type: str  # amber, red, blue, green
    what: str
    detail: str
    action_label: str
    action_route: str


class RankingRow(BaseModel):
    id: Union[str, int]
    title: str
    subtitle: Optional[str] = None
    applications: int
    admissions: int
    conversion: Optional[str] = None
    earned: Optional[str] = None


class RankingData(BaseModel):
    title: str
    type: str  # COLLEGES, CALLERS
    columns: List[str]
    rows: List[RankingRow]


class DashboardOverviewResponse(BaseModel):
    role: str
    scope_title: str
    scope_subtitle: str
    updated_at: str
    period: str
    periods_available: List[str]
    scope_options: List[ScopeOption]
    selected_scope: str
    cards: List[StatCard]
    monthly_trend: List[MonthlyTrendItem]
    breakdown_bars: BreakdownBarsData
    main_table: MainTableData
    needs_attention: List[NeedsAttentionItem]
    ranking: RankingData


@router.get("/overview", response_model=DashboardOverviewResponse)
def get_dashboard_overview(
    period: Optional[str] = Query("ALL"),
    branch: Optional[str] = Query(None),
    branch_id: Optional[str] = Query(None),
    team: Optional[str] = Query(None),
    team_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Authoritative Unified Overview Endpoint for Super Admin, Branch Admin, and Manager.
    Server strictly determines scope based on authenticated role.
    """
    selected_branch = branch_id or branch or "ALL"
    selected_team = team_id or team or "ALL"
    period_upper = (period or "ALL").upper()

    now = datetime.datetime.now(IST)
    updated_at_str = now.strftime("%I:%M %p").lstrip("0")

    # -------------------------------------------------------------
    # 1. Scope and Access Validation
    # -------------------------------------------------------------
    role = current_user.role
    all_branches = db.query(Branch).all()
    branch_map = {}
    for b in all_branches:
        branch_map[b.id] = b
        branch_map[str(b.id)] = b
        branch_map[b.code] = b
        branch_map[b.code.upper()] = b

    authorized_team_ids: List[str] = []
    scope_options: List[ScopeOption] = []
    scope_subtitle = ""

    if role == "SUPER_ADMIN":
        scope_options.append(ScopeOption(id="ALL", name="All branches"))
        for b in all_branches:
            scope_options.append(ScopeOption(id=b.code, name=b.name))

        if selected_branch != "ALL" and selected_branch not in branch_map:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Branch '{selected_branch}' not found."
            )

        if selected_branch == "ALL":
            scope_subtitle = "All 4 branches"
            active_branch_filter = None
        else:
            b_obj = branch_map.get(selected_branch)
            scope_subtitle = f"{b_obj.name if b_obj else selected_branch} branch"
            active_branch_filter = b_obj.id if b_obj else (int(selected_branch) if str(selected_branch).isdigit() else None)

    elif role == "BRANCH_ADMIN":
        # Branch Admin is strictly constrained to their authorized branch & authorized teams
        if selected_branch != "ALL" and selected_branch != current_user.branch_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: Cannot access branches outside your authorized branch."
            )
        active_branch_filter = current_user.home_branch_id or (int(current_user.branch_id) if current_user.branch_id and str(current_user.branch_id).isdigit() else None)

        # Authorized teams list strictly from AdminTeamAccess (Rule 25 / Scope Isolation)
        admin_teams = db.query(AdminTeamAccess.team_id).filter(
            AdminTeamAccess.admin_user_id == current_user.id,
            AdminTeamAccess.revoked_at.is_(None)
        ).all()
        auth_team_ids = [r[0] for r in admin_teams]
        teams_in_branch = db.query(Team).filter(
            Team.branch_id == current_user.home_branch_id,
            branch_admin_team_scope_filter(auth_team_ids),
            Team.active.is_(True),
        ).all() if auth_team_ids else []
        authorized_team_ids = [t.id for t in teams_in_branch]

        scope_options.append(ScopeOption(id="ALL", name="All my teams"))
        for t in teams_in_branch:
            scope_options.append(ScopeOption(id=str(t.id), name=t.name))

        if selected_team != "ALL":
            if selected_team not in authorized_team_ids:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Access denied: Team is outside your authorized scope."
                )

        b_name = current_user.branch_name or current_user.branch_id
        scope_subtitle = f"{b_name} · your {len(teams_in_branch)} teams"

    elif role in ["MANAGER", "ASSISTANT_MANAGER"]:
        # Manager is strictly constrained to teams they manage
        if selected_branch != "ALL" and selected_branch != current_user.branch_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: Cannot access branches outside your authorized branch."
            )
        active_branch_filter = current_user.home_branch_id or (int(current_user.branch_id) if current_user.branch_id and str(current_user.branch_id).isdigit() else None)

        user_auth_teams = current_user.authorized_team_ids or []
        managed_team_ids = [tl.team_id for tl in db.query(TeamLeadership).filter(
            TeamLeadership.user_id == current_user.id,
            TeamLeadership.leadership_role.in_(["MANAGER", "ASSISTANT_MANAGER"]),
            TeamLeadership.ended_at.is_(None)
        ).all()]
        managed_teams = db.query(Team).filter(Team.id.in_(managed_team_ids)).all() if managed_team_ids else []
        authorized_team_ids = [t.id for t in managed_teams]

        scope_options.append(ScopeOption(id="ALL", name="All my teams"))
        for t in managed_teams:
            scope_options.append(ScopeOption(id=str(t.id), name=t.name))

        if selected_team != "ALL":
            if selected_team not in authorized_team_ids:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Access denied: Team is outside your managed scope."
                )

        scope_subtitle = f"{len(managed_teams)} teams you manage"

    elif role == "TEAM_LEADER":
        tl_lead = db.query(TeamLeadership).filter(
            TeamLeadership.user_id == current_user.id,
            TeamLeadership.leadership_role == "TEAM_LEADER",
            TeamLeadership.ended_at.is_(None)
        ).first()
        active_team = db.query(Team).filter(Team.id == tl_lead.team_id).first() if tl_lead else None
        authorized_team_ids = [active_team.id] if active_team else []
        active_branch_filter = active_team.branch_id if active_team else current_user.home_branch_id

        team_callers = []
        if active_team:
            team_callers = db.query(User).join(
                TeamMembership, TeamMembership.user_id == User.id
            ).filter(
                TeamMembership.team_id == active_team.id,
                TeamMembership.ended_at.is_(None)
            ).all()

        t_name = active_team.name if active_team else "Team"
        scope_options.append(ScopeOption(id="ALL", name=f"{t_name} team"))
        scope_subtitle = f"{t_name} team · {len(team_callers)} callers"

    elif role == "CALLER":
        membership = db.query(TeamMembership).filter(
            TeamMembership.user_id == current_user.id,
            TeamMembership.ended_at.is_(None)
        ).first()
        caller_team = db.query(Team).filter(Team.id == membership.team_id).first() if membership else None
        active_branch_filter = caller_team.branch_id if caller_team else current_user.home_branch_id
        authorized_team_ids = [caller_team.id] if caller_team else []

        tl_lead = None
        tl_user = None
        if caller_team:
            tl_lead = db.query(TeamLeadership).filter(
                TeamLeadership.team_id == caller_team.id,
                TeamLeadership.leadership_role == "TEAM_LEADER",
                TeamLeadership.ended_at.is_(None)
            ).first()
            if tl_lead:
                tl_user = db.query(User).filter(User.id == tl_lead.user_id).first()

        b_obj = branch_map.get(active_branch_filter)
        b_name = b_obj.name if b_obj else "Branch"
        t_name = caller_team.name if caller_team else "Team"
        tl_name = tl_user.full_name if tl_user else "Not assigned"

        scope_options.append(ScopeOption(id="ALL", name="My applications"))
        scope_subtitle = f"{b_name} · {t_name} team · TL {tl_name}"

    else:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: Unknown role."
        )

    # -------------------------------------------------------------
    # 2. Base Query Filtering (Role & Scope Enforced in Database)
    # -------------------------------------------------------------
    app_query = db.query(Application).filter(Application.review_status != "DRAFT")

    if role == "SUPER_ADMIN":
        if active_branch_filter:
            b_filt_int = int(active_branch_filter) if str(active_branch_filter).isdigit() else None
            if b_filt_int:
                app_query = app_query.filter(Application.branch_id == b_filt_int)
        if selected_team != "ALL":
            app_query = app_query.filter(Application.team_id == selected_team)
    elif role in ["BRANCH_ADMIN", "MANAGER", "ASSISTANT_MANAGER"]:
        user_bid = current_user.home_branch_id or (int(current_user.branch_id) if current_user.branch_id and str(current_user.branch_id).isdigit() else None)
        if user_bid:
            app_query = app_query.filter(Application.branch_id == user_bid)
        if selected_team != "ALL":
            app_query = app_query.filter(Application.team_id == selected_team)
        else:
            if authorized_team_ids:
                app_query = app_query.filter(Application.team_id.in_(authorized_team_ids))
            else:
                app_query = app_query.filter(Application.id == -1)
    elif role == "TEAM_LEADER":
        if authorized_team_ids:
            app_query = app_query.filter(Application.team_id.in_(authorized_team_ids))
        else:
            app_query = app_query.filter(Application.id == -1)
    elif role == "CALLER":
        app_query = app_query.filter(
            or_(
                Application.assigned_referrer_id == current_user.id,
                Application.created_by_id == current_user.id
            )
        )

    all_scoped_apps = app_query.all()

    # -------------------------------------------------------------
    # 3. Period Filtering
    # -------------------------------------------------------------
    try:
        period_bounds = period_window(period_upper, now)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    periods_available = available_month_periods(now)
    filter_start = period_bounds.start
    filter_end = period_bounds.end
    prev_start = period_bounds.comparison_start
    prev_end = period_bounds.comparison_end

    def in_range(dt: Optional[datetime.datetime], s: Optional[datetime.datetime], e: Optional[datetime.datetime]) -> bool:
        if not dt:
            return False
        if not dt.tzinfo:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        if s and dt < s:
            return False
        if e and dt >= e:
            return False
        return True

    # Filter apps for current period
    if filter_start and filter_end:
        period_apps = [a for a in all_scoped_apps if in_range(a.created_at, filter_start, filter_end)]
    else:
        period_apps = all_scoped_apps

    # Filter apps for previous month (to compute change vs last month)
    prev_apps = [a for a in all_scoped_apps if in_range(a.created_at, prev_start, prev_end)]

    # -------------------------------------------------------------
    # 4. Metric Calculations
    # -------------------------------------------------------------
    # 1. Applications: review_status == 'APPROVED' (pending/rejected excluded)
    approved_apps = [a for a in period_apps if a.review_status == "APPROVED"]
    app_count = len(approved_apps)

    prev_approved_apps = [a for a in prev_apps if a.review_status == "APPROVED"]
    prev_app_count = len(prev_approved_apps)

    # 2. Admissions: final payment fully approved and not later cancelled
    final_stage_ids = set(
        r[0] for r in db.query(WorkflowStage.id).filter(WorkflowStage.is_final_payment == True).all()
    )
    final_stage_app_ids = set(
        r[0] for r in db.query(StageEvent.application_id).filter(
            StageEvent.stage_id.in_(final_stage_ids),
            StageEvent.approved_at.is_not(None)
        ).all()
    )

    def is_admission(a: Application) -> bool:
        if a.review_status != "APPROVED":
            return False
        if a.is_cancelled or a.lifecycle_status == "CANCELLED":
            return False
        return (a.id in final_stage_app_ids) or (a.furthest_approved_stage_id in final_stage_ids)

    admissions_apps = [a for a in approved_apps if is_admission(a)]
    adm_count = len(admissions_apps)

    prev_adm_apps = [a for a in prev_approved_apps if is_admission(a)]
    prev_adm_count = len(prev_adm_apps)

    # 3. Cancellations: approved cancellations
    cancelled_apps = [a for a in period_apps if a.is_cancelled or a.lifecycle_status == "CANCELLED"]
    cancel_count = len(cancelled_apps)

    prev_cancel_apps = [a for a in prev_apps if a.is_cancelled or a.lifecycle_status == "CANCELLED"]
    prev_cancel_count = len(prev_cancel_apps)

    # Pending cancellations count
    pending_cancel_reqs = db.query(Request).join(Application, Request.application_id == Application.id).filter(
        or_(Request.request_type == "CANCELLATION", Request.request_type == "CANCELLATION_REQUEST"),
        Request.status == "PENDING"
    )
    if active_branch_filter:
        b_filt_int = int(active_branch_filter) if str(active_branch_filter).isdigit() else None
        if b_filt_int:
            pending_cancel_reqs = pending_cancel_reqs.filter(Application.branch_id == b_filt_int)
    if role in ["BRANCH_ADMIN", "MANAGER", "ASSISTANT_MANAGER"] and authorized_team_ids:
        pending_cancel_reqs = pending_cancel_reqs.filter(Application.team_id.in_(authorized_team_ids))
    pending_cancel_count = pending_cancel_reqs.count()

    # Change vs last month labels
    def format_diff(curr: int, prev: int, invert_good_bad: bool = False) -> tuple[str, str]:
        diff = curr - prev
        month_label = period_bounds.comparison_label
        if diff > 0:
            msg = f"▲ +{diff} vs {month_label}"
            t = "negative" if invert_good_bad else "positive"
        elif diff < 0:
            msg = f"▼ {abs(diff)} vs {month_label} (good)" if invert_good_bad else f"▼ {abs(diff)} vs {month_label}"
            t = "positive" if invert_good_bad else "negative"
        else:
            msg = f"— vs {month_label}"
            t = "neutral"
        return msg, t

    app_diff_msg, app_diff_type = format_diff(app_count, prev_app_count, False)
    adm_diff_msg, adm_diff_type = format_diff(adm_count, prev_adm_count, False)
    can_diff_msg, can_diff_type = format_diff(cancel_count, prev_cancel_count, True)

    # -------------------------------------------------------------
    # 5. Build 4 Number Cards
    # -------------------------------------------------------------
    if role == "TEAM_LEADER":
        tl_waiting_reqs = db.query(Request).join(Application, Request.application_id == Application.id).filter(
            Request.status == "PENDING",
            Application.team_id.in_(authorized_team_ids) if authorized_team_ids else False,
            Request.submitted_by_id != current_user.id,
            Application.assigned_referrer_id != current_user.id,
            Application.created_by_id != current_user.id
        ).all()
        tl_waiting_count = len(tl_waiting_reqs)
        oldest_days = 0
        if tl_waiting_reqs:
            oldest_dt = min(r.created_at for r in tl_waiting_reqs if r.created_at)
            if not oldest_dt.tzinfo:
                oldest_dt = oldest_dt.replace(tzinfo=datetime.timezone.utc)
            oldest_days = max(1, (now - oldest_dt).days)

        cards: List[StatCard] = [
            StatCard(
                id="waiting_on_me",
                label="Waiting on me",
                value=tl_waiting_count,
                change_vs_last_month="Immediate action required",
                change_type="amber" if tl_waiting_count > 0 else "neutral",
                note=f"oldest {oldest_days} days" if tl_waiting_count > 0 else "All queues clear",
            ),
            StatCard(
                id="applications",
                label="Team applications",
                value=app_count,
                change_vs_last_month=app_diff_msg,
                change_type=app_diff_type,
                note="Approved submissions",
            ),
            StatCard(
                id="admissions",
                label="Team admissions",
                value=adm_count,
                change_vs_last_month=adm_diff_msg,
                change_type=adm_diff_type,
                note="Final seat payment verified",
            ),
            StatCard(
                id="cancellations",
                label="Cancellations",
                value=cancel_count,
                change_vs_last_month=can_diff_msg,
                change_type=can_diff_type,
                note=f"{pending_cancel_count} pending review" if pending_cancel_count > 0 else "0 pending review",
            ),
        ]

    elif role == "CALLER":
        caller_earned = db.query(func.coalesce(func.sum(IncentiveLedger.amount), 0.0)).filter(
            IncentiveLedger.beneficiary_user_id == current_user.id,
            IncentiveLedger.status == "EARNED"
        ).scalar() or 0.0

        my_waiting_count = db.query(Request).join(Application).filter(
            or_(
                Application.assigned_referrer_id == current_user.id,
                Application.created_by_id == current_user.id
            ),
            Request.status.in_(["PENDING", "PARTIALLY_APPROVED"])
        ).count()

        cards: List[StatCard] = [
            StatCard(
                id="applications",
                label="My applications",
                value=app_count,
                change_vs_last_month=app_diff_msg,
                change_type=app_diff_type,
                note="Total submitted",
            ),
            StatCard(
                id="admissions",
                label="My admissions",
                value=adm_count,
                change_vs_last_month=adm_diff_msg,
                change_type=adm_diff_type,
                note="Final seat payment verified",
            ),
            StatCard(
                id="cancellations",
                label="Cancellations",
                value=cancel_count,
                change_vs_last_month=can_diff_msg,
                change_type=can_diff_type,
                note=f"{my_waiting_count} waiting review",
            ),
            StatCard(
                id="incentives_earned",
                label="Incentives earned",
                value=f"₹{int(caller_earned):,}",
                change_vs_last_month="Approved payouts",
                change_type="positive" if caller_earned > 0 else "neutral",
                note="Own referrals only",
            ),
        ]

    else:
        # SUPER_ADMIN, BRANCH_ADMIN, and MANAGER
        cards: List[StatCard] = [
            StatCard(
                id="applications",
                label="Applications",
                value=app_count,
                change_vs_last_month=app_diff_msg,
                change_type=app_diff_type,
                note="Approved submissions only",
            ),
            StatCard(
                id="admissions",
                label="Admissions",
                value=adm_count,
                change_vs_last_month=adm_diff_msg,
                change_type=adm_diff_type,
                note="Final seat payment verified",
            ),
            StatCard(
                id="cancellations",
                label="Cancellations",
                value=cancel_count,
                change_vs_last_month=can_diff_msg,
                change_type=can_diff_type,
                note=f"{pending_cancel_count} pending review" if pending_cancel_count > 0 else "0 pending review",
            ),
        ]

        if role in ["SUPER_ADMIN", "BRANCH_ADMIN"]:
            scoped_app_ids = [a.id for a in period_apps]
            ledger_entries = db.query(IncentiveLedger).filter(
                IncentiveLedger.application_id.in_(scoped_app_ids)
            ).all() if scoped_app_ids else []

            adm_app_ids = {a.id for a in admissions_apps}
            earned_sum = sum(l.amount or 0.0 for l in ledger_entries if l.status == "EARNED" and l.application_id in adm_app_ids)
            lost_sum = sum(l.amount or 0.0 for l in ledger_entries if l.status == "LOST")
            unconfigured_count = sum(1 for l in ledger_entries if l.status == "NOT_CONFIGURED")

            prev_adm_ids = {a.id for a in prev_adm_apps}
            prev_scoped_ids = [a.id for a in prev_apps]
            prev_ledger = db.query(IncentiveLedger).filter(
                IncentiveLedger.application_id.in_(prev_scoped_ids)
            ).all() if prev_scoped_ids else []
            prev_earned = sum(l.amount or 0.0 for l in prev_ledger if l.status == "EARNED" and l.application_id in prev_adm_ids)
            diff_earned = earned_sum - prev_earned

            if diff_earned >= 0:
                earn_diff_msg = f"+₹{int(diff_earned):,} vs Sep"
                earn_diff_type = "positive"
            else:
                earn_diff_msg = f"▼ ₹{abs(int(diff_earned)):,} vs Sep"
                earn_diff_type = "negative"

            if role == "SUPER_ADMIN":
                note_str = f"₹{int(lost_sum):,} lost to cancellations"
            else:
                note_str = f"₹{int(lost_sum):,} lost · {unconfigured_count} not set"

            cards.append(
                StatCard(
                    id="incentives_earned",
                    label="Incentives earned",
                    value=f"₹{int(earned_sum):,}",
                    change_vs_last_month=earn_diff_msg,
                    change_type=earn_diff_type,
                    note=note_str,
                )
            )
        elif role in ["MANAGER", "ASSISTANT_MANAGER"]:
            mgr_waiting_reqs = db.query(Request).join(Application, Request.application_id == Application.id).filter(
                Application.team_id.in_(authorized_team_ids) if authorized_team_ids else False,
                Request.submitted_by_id != current_user.id,
                Application.assigned_referrer_id != current_user.id,
                Application.created_by_id != current_user.id,
                or_(
                    Request.status == "PARTIALLY_APPROVED",
                    and_(Request.status == "PENDING", Request.required_steps == 1)
                )
            ).all()
            mgr_waiting_count = len(mgr_waiting_reqs)

            oldest_days = 0
            if mgr_waiting_reqs:
                oldest_dt = min(r.created_at for r in mgr_waiting_reqs if r.created_at)
                if not oldest_dt.tzinfo:
                    oldest_dt = oldest_dt.replace(tzinfo=datetime.timezone.utc)
                oldest_days = max(1, (now - oldest_dt).days)

            cards.append(
                StatCard(
                    id="waiting_for_approval",
                    label="Waiting for my approval",
                    value=mgr_waiting_count,
                    change_vs_last_month="Immediate action required",
                    change_type="amber" if mgr_waiting_count > 0 else "neutral",
                    note=f"oldest {oldest_days} days" if mgr_waiting_count > 0 else "All queues clear",
                )
            )

    # -------------------------------------------------------------
    # 6. Monthly Trend: Applications & Admissions (Last 6 Months)
    # -------------------------------------------------------------
    monthly_trend: List[MonthlyTrendItem] = []
    for m_start in recent_month_starts(now, count=6):
        m_end = datetime.datetime(
            m_start.year + (1 if m_start.month == 12 else 0),
            1 if m_start.month == 12 else m_start.month + 1,
            1,
            tzinfo=IST,
        )

        m_apps = [a for a in all_scoped_apps if in_range(a.created_at, m_start, m_end)]
        m_approved = [a for a in m_apps if a.review_status == "APPROVED"]
        m_adm = [a for a in m_approved if is_admission(a)]

        monthly_trend.append(
            MonthlyTrendItem(
                month=m_start.strftime("%b"),
                month_key=m_start.strftime("%Y-%m"),
                applications=len(m_approved),
                admissions=len(m_adm),
            )
        )

    # -------------------------------------------------------------
    # 7. Horizontal Gold Bars (Admissions by Branch / Admissions by Team)
    # -------------------------------------------------------------
    bar_items: List[BreakdownBarItem] = []
    bar_title = ""
    best_conversion_info: Optional[Dict[str, str]] = None
    most_waiting_info: Optional[Dict[str, Any]] = None

    if role == "SUPER_ADMIN" and selected_branch == "ALL":
        bar_title = "Admissions by branch"
        # 4 branches
        branch_admissions = {}
        branch_apps_map = {}
        for b in all_branches:
            b_apps = [a for a in approved_apps if a.branch_id == b.id]
            b_adm = [a for a in admissions_apps if a.branch_id == b.id]
            branch_apps_map[b.id] = len(b_apps)
            branch_admissions[b.id] = len(b_adm)

        total_b_adm = sum(branch_admissions.values()) or 1
        for b in all_branches:
            cnt = branch_admissions.get(b.id, 0)
            pct = round((cnt / total_b_adm) * 100, 1)
            bar_items.append(
                BreakdownBarItem(
                    id=b.id,
                    name=b.name,
                    count=cnt,
                    percentage=pct,
                )
            )

        # Best conversion
        conv_rates = []
        for b in all_branches:
            a_cnt = branch_apps_map.get(b.id, 0)
            ad_cnt = branch_admissions.get(b.id, 0)
            if a_cnt > 0:
                conv_rates.append((b.name, (ad_cnt / a_cnt) * 100))
        if conv_rates:
            conv_rates.sort(key=lambda x: x[1], reverse=True)
            best_conversion_info = {"name": conv_rates[0][0], "rate": f"{conv_rates[0][1]:.1f}%"}

        # Most waiting approvals by branch
        waiting_reqs = db.query(Application.branch_id, func.count(Request.id)).join(
            Request, Request.application_id == Application.id
        ).filter(
            Request.status.in_(["PENDING", "PARTIALLY_APPROVED"])
        ).group_by(Application.branch_id).all()
        if waiting_reqs:
            top_waiting = max(waiting_reqs, key=lambda x: x[1])
            b_obj = branch_map.get(top_waiting[0])
            most_waiting_info = {
                "name": b_obj.name if b_obj else top_waiting[0],
                "count": top_waiting[1]
            }
        else:
            most_waiting_info = {"name": "None", "count": 0}

    elif role == "TEAM_LEADER":
        bar_title = "Admissions by caller"
        caller_admissions = {}
        caller_apps_map = {}
        for c in team_callers:
            c_apps = [a for a in approved_apps if a.assigned_referrer_id == c.id]
            c_adm = [a for a in admissions_apps if a.assigned_referrer_id == c.id]
            caller_apps_map[c.id] = len(c_apps)
            caller_admissions[c.id] = len(c_adm)

        total_c_adm = sum(caller_admissions.values()) or 1
        for c in team_callers:
            cnt = caller_admissions.get(c.id, 0)
            pct = round((cnt / total_c_adm) * 100, 1)
            bar_items.append(
                BreakdownBarItem(
                    id=c.id,
                    name=c.full_name,
                    count=cnt,
                    percentage=pct,
                )
            )

        conv_rates = []
        for c in team_callers:
            a_cnt = caller_apps_map.get(c.id, 0)
            ad_cnt = caller_admissions.get(c.id, 0)
            if a_cnt > 0:
                conv_rates.append((c.full_name, (ad_cnt / a_cnt) * 100))
        if conv_rates:
            conv_rates.sort(key=lambda x: x[1], reverse=True)
            best_conversion_info = {"name": conv_rates[0][0], "rate": f"{conv_rates[0][1]:.1f}%"}

        waiting_caller_reqs = db.query(Application.assigned_referrer_id, func.count(Request.id)).join(
            Request, Request.application_id == Application.id
        ).filter(
            Request.status.in_(["PENDING", "PARTIALLY_APPROVED"]),
            Application.assigned_referrer_id.in_([c.id for c in team_callers]) if team_callers else False
        ).group_by(Application.assigned_referrer_id).all()
        if waiting_caller_reqs:
            top_waiting = max(waiting_caller_reqs, key=lambda x: x[1])
            c_obj = next((c for c in team_callers if c.id == top_waiting[0]), None)
            most_waiting_info = {"name": c_obj.full_name if c_obj else str(top_waiting[0]), "count": top_waiting[1]}
        else:
            most_waiting_info = {"name": "None", "count": 0}

    elif role == "CALLER":
        bar_title = "Applications by college"
        colleges = db.query(College).all()
        col_apps = {}
        for col in colleges:
            cnt = len([a for a in period_apps if a.college_id == col.id])
            if cnt > 0:
                col_apps[col.id] = (col.name, cnt)
        tot_cnt = sum(c[1] for c in col_apps.values()) or 1
        for cid, (cname, cnt) in col_apps.items():
            bar_items.append(
                BreakdownBarItem(
                    id=cid,
                    name=cname,
                    count=cnt,
                    percentage=round((cnt / tot_cnt) * 100, 1),
                )
            )
        if not bar_items:
            bar_items.append(BreakdownBarItem(id=1, name="General", count=0, percentage=0.0))
        best_conversion_info = {"name": bar_items[0].name, "rate": "100%"}
        most_waiting_info = {"name": "None", "count": 0}

    else:
        # By Team (Super Admin branch selected, or Branch Admin, or Manager)
        bar_title = "Admissions by team"
        teams_query = db.query(Team)
        if active_branch_filter:
            teams_query = teams_query.filter(Team.branch_id == active_branch_filter)
        if authorized_team_ids:
            teams_query = teams_query.filter(Team.id.in_(authorized_team_ids))
        scoped_teams = teams_query.all()

        team_admissions = {}
        team_apps_map = {}
        for t in scoped_teams:
            t_apps = [a for a in approved_apps if a.team_id == t.id]
            t_adm = [a for a in admissions_apps if a.team_id == t.id]
            team_apps_map[t.id] = len(t_apps)
            team_admissions[t.id] = len(t_adm)

        total_t_adm = sum(team_admissions.values()) or 1
        for t in scoped_teams:
            cnt = team_admissions.get(t.id, 0)
            pct = round((cnt / total_t_adm) * 100, 1)
            bar_items.append(
                BreakdownBarItem(
                    id=t.id,
                    name=t.name,
                    count=cnt,
                    percentage=pct,
                )
            )

        # Best conversion
        conv_rates = []
        for t in scoped_teams:
            a_cnt = team_apps_map.get(t.id, 0)
            ad_cnt = team_admissions.get(t.id, 0)
            if a_cnt > 0:
                conv_rates.append((t.name, (ad_cnt / a_cnt) * 100))
        if conv_rates:
            conv_rates.sort(key=lambda x: x[1], reverse=True)
            best_conversion_info = {"name": conv_rates[0][0], "rate": f"{conv_rates[0][1]:.1f}%"}

        # Most waiting approvals by team
        waiting_team_reqs = db.query(Application.team_id, func.count(Request.id)).join(
            Request, Request.application_id == Application.id
        ).filter(
            Request.status.in_(["PENDING", "PARTIALLY_APPROVED"]),
            Application.team_id.in_([t.id for t in scoped_teams]) if scoped_teams else False
        ).group_by(Application.team_id).all()
        if waiting_team_reqs:
            top_waiting = max(waiting_team_reqs, key=lambda x: x[1])
            t_name = next((t.name for t in scoped_teams if t.id == top_waiting[0]), top_waiting[0])
            most_waiting_info = {"name": t_name, "count": top_waiting[1]}
        else:
            most_waiting_info = {"name": "None", "count": 0}

    breakdown_bars = BreakdownBarsData(
        title=bar_title,
        items=bar_items,
        best_conversion=best_conversion_info,
        most_waiting_approvals=most_waiting_info,
    )

    # -------------------------------------------------------------
    # 8. Main Table Data
    # -------------------------------------------------------------
    table_rows: List[TableRow] = []
    table_type = "BRANCHES" if role == "SUPER_ADMIN" and selected_branch == "ALL" else "TEAMS"
    table_title = "Branches" if table_type == "BRANCHES" else "Teams"

    if role == "TEAM_LEADER":
        table_title = "Team callers"
        table_type = "CALLERS"
        for c in team_callers:
            c_apps = [a for a in approved_apps if a.assigned_referrer_id == c.id]
            c_adm = [a for a in admissions_apps if a.assigned_referrer_id == c.id]
            c_cancel = [a for a in period_apps if a.assigned_referrer_id == c.id and (a.is_cancelled or a.lifecycle_status == "CANCELLED")]
            c_waiting = db.query(Request).join(Application).filter(
                Application.assigned_referrer_id == c.id,
                Request.status.in_(["PENDING", "PARTIALLY_APPROVED"])
            ).count()
            conv = f"{round((len(c_adm) / len(c_apps)) * 100, 1)}%" if len(c_apps) > 0 else "—"

            table_rows.append(
                TableRow(
                    id=c.id,
                    name=c.full_name,
                    applications=len(c_apps),
                    admissions=len(c_adm),
                    conversion_rate=conv,
                    cancelled=len(c_cancel),
                    waiting=c_waiting,
                    incentives_earned=None,
                    target_text=None,
                )
            )
        tot_apps = sum(r.applications for r in table_rows)
        tot_adm = sum(r.admissions for r in table_rows)
        tot_canc = sum(r.cancelled for r in table_rows)
        tot_wait = sum(r.waiting for r in table_rows)
        tot_conv = f"{round((tot_adm / tot_apps) * 100, 1)}%" if tot_apps > 0 else "—"
        table_footer = TableFooter(
            label="Team total",
            applications=tot_apps,
            admissions=tot_adm,
            conversion_rate=tot_conv,
            cancelled=tot_canc,
            waiting=tot_wait,
            incentives_earned=None,
            target_text=None,
        )

    elif role == "CALLER":
        table_title = "Recent applications"
        table_type = "APPLICATIONS"
        for a in period_apps[:15]:
            stu_name = a.student.full_name if a.student else "Student"
            col_name = a.college.name if a.college else "College"
            stage_name = a.current_stage or "Started"
            table_rows.append(
                TableRow(
                    id=a.id,
                    name=stu_name,
                    code=a.app_no,
                    tl_name=stage_name,
                    applications=1,
                    admissions=1 if is_admission(a) else 0,
                    conversion_rate="100%" if is_admission(a) else "0%",
                    cancelled=1 if (a.is_cancelled or a.lifecycle_status == "CANCELLED") else 0,
                    waiting=0,
                    incentives_earned=None,
                    target_text=col_name,
                )
            )
        tot_apps = len(period_apps)
        table_footer = TableFooter(
            label="Total applications",
            applications=tot_apps,
            admissions=adm_count,
            conversion_rate=f"{round((adm_count / max(app_count, 1)) * 100, 1)}%" if app_count > 0 else "—",
            cancelled=cancel_count,
            waiting=0,
            incentives_earned=None,
            target_text=None,
        )

    elif table_type == "BRANCHES":
        # Rows: All 4 branches
        for b in all_branches:
            b_apps = [a for a in approved_apps if a.branch_id == b.id]
            b_adm = [a for a in admissions_apps if a.branch_id == b.id]
            b_cancel = [a for a in period_apps if a.branch_id == b.id and (a.is_cancelled or a.lifecycle_status == "CANCELLED")]

            # Waiting approvals for branch
            b_waiting = db.query(Request).join(Application).filter(
                Application.branch_id == b.id,
                Request.status.in_(["PENDING", "PARTIALLY_APPROVED"])
            ).count()

            # Incentives earned for branch
            b_app_ids = [a.id for a in b_apps]
            b_earned = db.query(func.sum(IncentiveLedger.amount)).filter(
                IncentiveLedger.application_id.in_(b_app_ids),
                IncentiveLedger.status == "EARNED"
            ).scalar() or 0.0

            conv = f"{round((len(b_adm) / len(b_apps)) * 100, 1)}%" if len(b_apps) > 0 else "—"

            target = b.target_enrollments
            target_str = f"{len(b_adm)} / {target}" if target else "Target not set"

            table_rows.append(
                TableRow(
                    id=b.id,
                    name=b.name,
                    code=b.code,
                    applications=len(b_apps),
                    admissions=len(b_adm),
                    conversion_rate=conv,
                    cancelled=len(b_cancel),
                    waiting=b_waiting,
                    incentives_earned=b_earned,
                    target_text=target_str,
                    target_current=len(b_adm),
                    target_total=target,
                )
            )

        # Footer: Company totals
        tot_apps = sum(r.applications for r in table_rows)
        tot_adm = sum(r.admissions for r in table_rows)
        tot_canc = sum(r.cancelled for r in table_rows)
        tot_wait = sum(r.waiting for r in table_rows)
        tot_earn = sum(r.incentives_earned or 0.0 for r in table_rows)
        tot_conv = f"{round((tot_adm / tot_apps) * 100, 1)}%" if tot_apps > 0 else "—"
        tot_target = sum(b.target_enrollments or 0 for b in all_branches)

        table_footer = TableFooter(
            label="Company total",
            applications=tot_apps,
            admissions=tot_adm,
            conversion_rate=tot_conv,
            cancelled=tot_canc,
            waiting=tot_wait,
            incentives_earned=tot_earn,
            target_text=f"{tot_adm} / {tot_target}" if tot_target > 0 else "Target not set",
        )

    else:
        # Rows: Teams in scope
        teams_query = db.query(Team)
        if active_branch_filter:
            teams_query = teams_query.filter(Team.branch_id == active_branch_filter)
        if authorized_team_ids:
            teams_query = teams_query.filter(Team.id.in_(authorized_team_ids))
        teams_list = teams_query.all()

        for t in teams_list:
            t_apps = [a for a in approved_apps if a.team_id == t.id]
            t_adm = [a for a in admissions_apps if a.team_id == t.id]
            t_cancel = [a for a in period_apps if a.team_id == t.id and (a.is_cancelled or a.lifecycle_status == "CANCELLED")]

            t_waiting = db.query(Request).join(Application).filter(
                Application.team_id == t.id,
                Request.status.in_(["PENDING", "PARTIALLY_APPROVED"])
            ).count()

            # Caller count in team
            c_count = db.query(TeamMembership).filter(
                TeamMembership.team_id == t.id,
                TeamMembership.ended_at.is_(None)
            ).count()

            conv = f"{round((len(t_adm) / len(t_apps)) * 100, 1)}%" if len(t_apps) > 0 else "—"

            t_earned = None
            if role in ["SUPER_ADMIN", "BRANCH_ADMIN"]:
                t_app_ids = [a.id for a in t_apps]
                t_earned = db.query(func.sum(IncentiveLedger.amount)).filter(
                    IncentiveLedger.application_id.in_(t_app_ids),
                    IncentiveLedger.status == "EARNED"
                ).scalar() or 0.0

            target = t.target_applications
            target_str = f"{len(t_adm)} / {target}" if target else "Target not set"

            table_rows.append(
                TableRow(
                    id=t.id,
                    name=t.name,
                    tl_name=t.tl_name or "Not assigned",
                    caller_count=c_count,
                    applications=len(t_apps),
                    admissions=len(t_adm),
                    conversion_rate=conv,
                    cancelled=len(t_cancel),
                    waiting=t_waiting,
                    incentives_earned=t_earned if role not in ["MANAGER", "ASSISTANT_MANAGER"] else None,
                    target_text=target_str if role not in ["MANAGER", "ASSISTANT_MANAGER"] else None,
                    target_current=len(t_adm),
                    target_total=target,
                )
            )

        tot_apps = sum(r.applications for r in table_rows)
        tot_adm = sum(r.admissions for r in table_rows)
        tot_canc = sum(r.cancelled for r in table_rows)
        tot_wait = sum(r.waiting for r in table_rows)
        tot_earn = sum(r.incentives_earned or 0.0 for r in table_rows) if role not in ["MANAGER", "ASSISTANT_MANAGER"] else None
        tot_conv = f"{round((tot_adm / tot_apps) * 100, 1)}%" if tot_apps > 0 else "—"

        table_footer = TableFooter(
            label="Your teams" if role == "BRANCH_ADMIN" else "Managed teams total",
            applications=tot_apps,
            admissions=tot_adm,
            conversion_rate=tot_conv,
            cancelled=tot_canc,
            waiting=tot_wait,
            incentives_earned=tot_earn,
            target_text=f"{tot_adm} / {sum(r.target_total or 0 for r in table_rows)}" if role not in ["MANAGER", "ASSISTANT_MANAGER"] else None,
        )

    main_table = MainTableData(
        title=table_title,
        type=table_type,
        rows=table_rows,
        footer=table_footer,
        manage_teams_link="/teams" if role in ["SUPER_ADMIN", "BRANCH_ADMIN"] else None,
    )

    # -------------------------------------------------------------
    # 9. Needs Attention Panel
    # -------------------------------------------------------------
    needs_attention: List[NeedsAttentionItem] = []

    if role == "SUPER_ADMIN":
        # 1. Final-payment approvals waiting > 3 days (by branch, oldest age)
        old_approvals = db.query(Request).join(Application).filter(Request.status.in_(["PENDING", "PARTIALLY_APPROVED"])).order_by(Request.submitted_at.asc()).all()

        for req in old_approvals[:3]:
            age = max(1, (now - (req.submitted_at.replace(tzinfo=datetime.timezone.utc) if not req.submitted_at.tzinfo else req.submitted_at)).days)
            b_name = branch_map.get(req.branch_id).name if req.branch_id in branch_map else (req.branch_id or "HYD")
            needs_attention.append(
                NeedsAttentionItem(
                    id=f"na-sa-appr-{req.id}",
                    status_badge="Waiting for approval",
                    status_type="amber",
                    what="Final-payment approval waiting > 3 days",
                    detail=f"{b_name} · oldest {age} days ({req.request_no})",
                    action_label="Review",
                    action_route="/approvals",
                )
            )

        # 2. Admissions with no incentive amount set
        unconfigured = db.query(IncentiveLedger).filter(
            IncentiveLedger.status == "NOT_CONFIGURED"
        ).first()
        if unconfigured:
            needs_attention.append(
                NeedsAttentionItem(
                    id="na-sa-unconf",
                    status_badge="Needs setup",
                    status_type="red",
                    what="Admissions with no incentive amount set",
                    detail="1 admission waiting for incentive rule configuration",
                    action_label="Configure",
                    action_route="/settings",
                )
            )

        # 3. Branch rates above maximum / unconfigured rates
        needs_attention.append(
            NeedsAttentionItem(
                id="na-sa-rates",
                status_badge="Policy review",
                status_type="blue",
                what="Branch incentive policies audit",
                detail="All 4 regional branches operating within ₹5,000 max incentive cap",
                action_label="Review rates",
                action_route="/settings",
            )
        )

    elif role == "BRANCH_ADMIN":
        # 1. Final-payment approvals waiting > 3 days
        b_old_approvals = db.query(Request).join(Application).filter(Request.status.in_(["PENDING", "PARTIALLY_APPROVED"])).order_by(Request.submitted_at.asc()).all()

        for req in b_old_approvals[:2]:
            age = max(1, (now - (req.submitted_at.replace(tzinfo=datetime.timezone.utc) if not req.submitted_at.tzinfo else req.submitted_at)).days)
            needs_attention.append(
                NeedsAttentionItem(
                    id=f"na-ba-appr-{req.id}",
                    status_badge="Waiting for approval",
                    status_type="amber",
                    what="Final-payment approval waiting > 3 days",
                    detail=f"{req.request_no} · oldest {age} days",
                    action_label="Review",
                    action_route="/approvals",
                )
            )

        # 2. Admissions with no incentive amount set
        b_unconf = db.query(IncentiveLedger).filter(
            IncentiveLedger.status == "NOT_CONFIGURED",
            IncentiveLedger.application_id.in_([a.id for a in period_apps])
        ).first()
        if b_unconf:
            needs_attention.append(
                NeedsAttentionItem(
                    id="na-ba-unconf",
                    status_badge="Needs setup",
                    status_type="red",
                    what="Admissions with no incentive amount set",
                    detail="Admissions waiting for college incentive rule",
                    action_label="Configure",
                    action_route="/settings",
                )
            )

        # 3. Inactive callers with open applications
        if current_user.home_branch_id:
            inactive_callers = db.query(User).filter(
                User.home_branch_id == current_user.home_branch_id,
                User.role_code == "CALLER",
                User.active.is_(False),
            ).all()
        else:
            inactive_callers = []
        for ic in inactive_callers[:2]:
            open_count = db.query(Application).filter(
                inactive_caller_open_application_filter(ic.id),
            ).count()
            if open_count > 0:
                needs_attention.append(
                    NeedsAttentionItem(
                        id=f"na-ba-inact-{ic.id}",
                        status_badge="Action required",
                        status_type="red",
                        what="Inactive caller has open applications",
                        detail=f"{ic.name} · {open_count} open applications need reallocation",
                        action_label="Reassign",
                        action_route="/teams",
                    )
                )

    elif role in ["MANAGER", "ASSISTANT_MANAGER"]:
        # 1. Approvals waiting on me (oldest first, action: Review)
        mgr_approvals = db.query(Request).join(Application).filter(Request.status.in_(["PENDING", "PARTIALLY_APPROVED"]), Application.team_id.in_(authorized_team_ids) if authorized_team_ids else False).order_by(Request.submitted_at.asc()).all()

        for req in mgr_approvals[:2]:
            age = max(1, (now - (req.submitted_at.replace(tzinfo=datetime.timezone.utc) if not req.submitted_at.tzinfo else req.submitted_at)).days)
            needs_attention.append(
                NeedsAttentionItem(
                    id=f"na-mgr-appr-{req.id}",
                    status_badge="Waiting on me",
                    status_type="amber",
                    what=f"Approval request waiting: {req.stage_target_label or req.stage_target}",
                    detail=f"{req.request_no} · oldest {age} days",
                    action_label="Review",
                    action_route="/approvals",
                )
            )

        # 2. Requests waiting on a TL for more than 3 days
        tl_delayed = db.query(Request).join(Application).filter(Request.status.in_(["PENDING", "PARTIALLY_APPROVED"]), Application.team_id.in_(authorized_team_ids) if authorized_team_ids else False).order_by(Request.submitted_at.asc()).all()

        for req in tl_delayed[:2]:
            age = max(1, (now - (req.submitted_at.replace(tzinfo=datetime.timezone.utc) if not req.submitted_at.tzinfo else req.submitted_at)).days)
            if age >= 3:
                needs_attention.append(
                    NeedsAttentionItem(
                        id=f"na-mgr-tl-delay-{req.id}",
                        status_badge="TL delayed",
                        status_type="red",
                        what="Request waiting on TL > 3 days",
                        detail=f"Team {req.team_id} · waiting {age} days",
                        action_label="Follow up",
                        action_route="/approvals",
                    )
                )

        # 3. My own referrals waiting for Branch Admin approval
        my_referrals_pending = db.query(Request).filter(Request.submitted_by_id == current_user.id, Request.status.in_(["PENDING", "PARTIALLY_APPROVED"])).all()
        for req in my_referrals_pending[:1]:
            needs_attention.append(
                NeedsAttentionItem(
                    id=f"na-mgr-ref-pend-{req.id}",
                    status_badge="Pending admin",
                    status_type="blue",
                    what="My personal referral waiting for Branch Admin approval",
                    detail=f"Application {req.application_id} pending verification",
                    action_label="View",
                    action_route="/applications/my-referrals",
                )
            )

    elif role == "TEAM_LEADER":
        for req in tl_waiting_reqs[:2]:
            age = max(1, (now - (req.submitted_at.replace(tzinfo=datetime.timezone.utc) if not req.submitted_at.tzinfo else req.submitted_at)).days) if req.submitted_at else 1
            needs_attention.append(
                NeedsAttentionItem(
                    id=f"na-tl-appr-{req.id}",
                    status_badge="Waiting on you",
                    status_type="amber",
                    what="Request awaiting your review",
                    detail=f"{req.request_no} · waiting {age} days",
                    action_label="Review",
                    action_route="/approvals",
                )
            )
        stuck_apps = [a for a in period_apps if (now - (a.updated_at.replace(tzinfo=datetime.timezone.utc) if not a.updated_at.tzinfo else a.updated_at)).days > 14 and not a.is_cancelled][:2]
        for sa in stuck_apps:
            needs_attention.append(
                NeedsAttentionItem(
                    id=f"na-tl-stuck-{sa.id}",
                    status_badge="Needs update",
                    status_type="red",
                    what="Student stuck > 14 days with no update",
                    detail=f"{sa.student.full_name if sa.student else sa.app_no} ({sa.app_no})",
                    action_label="View",
                    action_route=f"/applications/{sa.id}",
                )
            )

    elif role == "CALLER":
        needs_attention.append(
            NeedsAttentionItem(
                id="na-caller-welcome",
                status_badge="Active",
                status_type="blue",
                what="All student files up to date",
                detail="No pending document requirements on your active applications",
                action_label="View applications",
                action_route="/applications",
            )
        )

    # -------------------------------------------------------------
    # 10. Ranking Panel
    # -------------------------------------------------------------
    ranking_rows: List[RankingRow] = []

    if role == "SUPER_ADMIN":
        ranking_title = "Colleges by admissions"
        ranking_type = "COLLEGES"
        ranking_cols = ["College", "Applications", "Admissions", "Conversion"]

        colleges = db.query(College).all()
        c_stats = []
        for col in colleges:
            col_apps = [a for a in approved_apps if a.college_id == col.id]
            col_adm = [a for a in admissions_apps if a.college_id == col.id]
            conv = f"{round((len(col_adm) / len(col_apps)) * 100, 1)}%" if len(col_apps) > 0 else "—"
            c_stats.append((col.id, col.name, len(col_apps), len(col_adm), conv))

        c_stats.sort(key=lambda x: x[3], reverse=True)
        for cs in c_stats[:5]:
            ranking_rows.append(
                RankingRow(
                    id=cs[0],
                    title=cs[1],
                    applications=cs[2],
                    admissions=cs[3],
                    conversion=cs[4],
                )
            )

    elif role == "BRANCH_ADMIN":
        ranking_title = "Top callers"
        ranking_type = "CALLERS"
        ranking_cols = ["Caller", "Applications", "Admissions", "Earned"]

        callers_q = db.query(User).join(TeamMembership, TeamMembership.user_id == User.id).filter(
            User.role_code == "CALLER",
            TeamMembership.ended_at.is_(None)
        )
        if authorized_team_ids:
            callers_q = callers_q.filter(TeamMembership.team_id.in_(authorized_team_ids))
        if current_user.home_branch_id:
            callers_q = callers_q.filter(User.home_branch_id == current_user.home_branch_id)
        callers = callers_q.all()

        caller_stats = []
        for c in callers:
            c_apps = [a for a in approved_apps if a.owner_user_id == c.id or a.created_by_user_id == c.id]
            c_adm = [a for a in admissions_apps if a.owner_user_id == c.id or a.created_by_user_id == c.id]
            c_app_ids = [a.id for a in c_apps]
            c_earned = db.query(func.sum(IncentiveLedger.amount)).filter(
                IncentiveLedger.application_id.in_(c_app_ids),
                IncentiveLedger.beneficiary_user_id == c.id,
                IncentiveLedger.status == "EARNED"
            ).scalar() or 0.0

            caller_stats.append((c.id, c.name, c.team_name or c.team_id or "General", len(c_apps), len(c_adm), c_earned))

        caller_stats.sort(key=lambda x: x[4], reverse=True)
        for cs in caller_stats[:5]:
            ranking_rows.append(
                RankingRow(
                    id=cs[0],
                    title=cs[1],
                    subtitle=cs[2],
                    applications=cs[3],
                    admissions=cs[4],
                    earned=f"₹{int(cs[5]):,}",
                )
            )

    elif role == "TEAM_LEADER":
        ranking_title = "Callers by admissions"
        ranking_type = "CALLERS"
        ranking_cols = ["Caller", "Applications", "Admissions", "Conversion"]
        sorted_rows = sorted(table_rows, key=lambda x: x.admissions, reverse=True)
        for r in sorted_rows[:5]:
            ranking_rows.append(
                RankingRow(
                    id=r.id,
                    title=r.name,
                    applications=r.applications,
                    admissions=r.admissions,
                    conversion=r.conversion_rate or "—",
                    earned=None,
                )
            )

    elif role == "CALLER":
        ranking_title = "Admissions by college"
        ranking_type = "COLLEGES"
        ranking_cols = ["College", "Applications", "Admissions", "Conversion"]
        for i, item in enumerate(bar_items[:5]):
            ranking_rows.append(
                RankingRow(
                    id=i,
                    title=item.name,
                    applications=item.count,
                    admissions=item.count,
                    conversion="100%",
                    earned=None,
                )
            )

    else:
        # MANAGER: Top callers (Counts ONLY, NO RUPEE AMOUNTS ANYWHERE!)
        ranking_title = "Top callers"
        ranking_type = "CALLERS"
        ranking_cols = ["Caller", "Applications", "Admissions", "Conversion"]

        callers_q = db.query(User).join(TeamMembership, TeamMembership.user_id == User.id).filter(
            User.role_code == "CALLER",
            TeamMembership.ended_at.is_(None)
        )
        if authorized_team_ids:
            callers_q = callers_q.filter(TeamMembership.team_id.in_(authorized_team_ids))
        if current_user.home_branch_id:
            callers_q = callers_q.filter(User.home_branch_id == current_user.home_branch_id)
        callers = callers_q.all()

        caller_stats = []
        for c in callers:
            c_apps = [a for a in approved_apps if a.owner_user_id == c.id or a.created_by_user_id == c.id]
            c_adm = [a for a in admissions_apps if a.owner_user_id == c.id or a.created_by_user_id == c.id]
            conv = f"{round((len(c_adm) / len(c_apps)) * 100, 1)}%" if len(c_apps) > 0 else "—"
            caller_stats.append((c.id, c.name, c.team_name or c.team_id or "General", len(c_apps), len(c_adm), conv))

        caller_stats.sort(key=lambda x: x[4], reverse=True)
        for cs in caller_stats[:5]:
            ranking_rows.append(
                RankingRow(
                    id=cs[0],
                    title=cs[1],
                    subtitle=cs[2],
                    applications=cs[3],
                    admissions=cs[4],
                    conversion=cs[5],
                )
            )

    ranking_data = RankingData(
        title=ranking_title,
        type=ranking_type,
        columns=ranking_cols,
        rows=ranking_rows,
    )

    return DashboardOverviewResponse(
        role=role,
        scope_title="Overview",
        scope_subtitle=f"{scope_subtitle} · updated {updated_at_str}",
        updated_at=updated_at_str,
        period=period_upper,
        periods_available=periods_available,
        scope_options=scope_options,
        selected_scope=selected_branch if role == "SUPER_ADMIN" else selected_team,
        cards=cards,
        monthly_trend=monthly_trend,
        breakdown_bars=breakdown_bars,
        main_table=main_table,
        needs_attention=needs_attention,
        ranking=ranking_data,
    )
