import datetime
from typing import Dict, Any, List
from sqlalchemy.orm import Session
from sqlalchemy import func, or_

from backend.app.models.all_models import (
    User, Application, Branch, Team, IncentiveLedger,
    ScheduledReportsLog, WorkflowStage, utc_now
)

def get_ist_dates_for_report(report_type: str):
    """Computes period start and end dates in IST (Asia/Kolkata)."""
    ist_tz = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
    now_ist = datetime.datetime.now(ist_tz)
    today = now_ist.date()

    if report_type == "WEEKLY":
        # Previous complete week (Mon to Sun)
        days_since_monday = today.weekday()
        current_monday = today - datetime.timedelta(days=days_since_monday)
        prev_monday = current_monday - datetime.timedelta(days=7)
        prev_sunday = prev_monday + datetime.timedelta(days=6)
        return prev_monday, prev_sunday
    else:  # MONTHLY
        # Previous month
        first_of_this_month = datetime.date(today.year, today.month, 1)
        last_of_prev_month = first_of_this_month - datetime.timedelta(days=1)
        first_of_prev_month = datetime.date(last_of_prev_month.year, last_of_prev_month.month, 1)
        return first_of_prev_month, last_of_prev_month


def generate_management_report_data(
    db: Session,
    recipient_user: User,
    report_type: str,
    period_start: datetime.date,
    period_end: datetime.date
) -> Dict[str, Any]:
    """Generates strictly scoped management metrics for recipient."""
    ist_tz = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
    start_dt_utc = datetime.datetime.combine(period_start, datetime.time.min, tzinfo=ist_tz).astimezone(datetime.timezone.utc)
    end_dt_utc = datetime.datetime.combine(period_end, datetime.time.max, tzinfo=ist_tz).astimezone(datetime.timezone.utc)

    is_super_admin = (recipient_user.role == "SUPER_ADMIN")
    branch_id = recipient_user.branch_id if not is_super_admin else None

    # Identify final stages
    final_stages = db.query(WorkflowStage).filter(
        or_(
            WorkflowStage.is_final_payment == True,
            WorkflowStage.name.ilike("%final%"),
            WorkflowStage.name.ilike("%enroll%"),
        )
    ).all()
    final_stage_ids = [s.id for s in final_stages]

    def is_admission(app: Application) -> bool:
        if app.review_status != "APPROVED" or app.is_cancelled or app.lifecycle_status == "CANCELLED":
            return False
        return (app.furthest_approved_stage_id in final_stage_ids) or (app.current_stage == "FINAL_ENROLLMENT")

    app_query = db.query(Application).filter(
        Application.created_at >= start_dt_utc,
        Application.created_at <= end_dt_utc
    )
    if not is_super_admin:
        app_query = app_query.filter(Application.branch_id == branch_id)

    period_apps = app_query.all()
    total_apps = len(period_apps)
    admissions = [a for a in period_apps if is_admission(a)]
    total_admissions = len(admissions)
    cancelled = [a for a in period_apps if a.is_cancelled or a.lifecycle_status == "CANCELLED"]
    total_cancelled = len(cancelled)

    # Incentives earned
    earned_query = db.query(func.coalesce(func.sum(IncentiveLedger.amount), 0.0)).filter(
        IncentiveLedger.status == "EARNED",
        IncentiveLedger.qualified_at >= start_dt_utc,
        IncentiveLedger.qualified_at <= end_dt_utc
    )
    if not is_super_admin:
        branch_app_ids = [a.id for a in period_apps]
        if branch_app_ids:
            earned_query = earned_query.filter(IncentiveLedger.application_id.in_(branch_app_ids))
        else:
            earned_query = earned_query.filter(IncentiveLedger.id == -1)

    total_incentives = float(earned_query.scalar() or 0.0)

    # Branch-wise breakdown if Super Admin
    branch_breakdown = []
    if is_super_admin:
        branches = db.query(Branch).all()
        for b in branches:
            b_apps = [a for a in period_apps if a.branch_id == b.id]
            b_adms = [a for a in b_apps if is_admission(a)]
            branch_breakdown.append({
                "branch_code": b.code or str(b.id),
                "branch_name": b.name,
                "applications": len(b_apps),
                "admissions": len(b_adms),
                "conversion_rate": f"{round((len(b_adms) / max(1, len(b_apps))) * 100, 1)}%",
            })

    return {
        "report_type": report_type,
        "period_start": period_start.isoformat(),
        "period_end": period_end.isoformat(),
        "recipient_name": recipient_user.full_name,
        "recipient_role": recipient_user.role,
        "scope": "Company-wide" if is_super_admin else f"Branch {recipient_user.branch_id}",
        "total_applications": total_apps,
        "total_admissions": total_admissions,
        "total_cancelled": total_cancelled,
        "conversion_rate": f"{round((total_admissions / max(1, total_apps)) * 100, 1)}%",
        "total_incentives_inr": total_incentives,
        "branch_breakdown": branch_breakdown if is_super_admin else None,
    }


def execute_and_log_scheduled_report(
    db: Session,
    recipient_user: User,
    report_type: str,
    period_start: datetime.date,
    period_end: datetime.date
) -> ScheduledReportsLog:
    """Delivers report (or mocks email send) and safely logs into scheduled_reports_log with deduplication."""
    # Check deduplication
    existing = db.query(ScheduledReportsLog).filter(
        ScheduledReportsLog.report_type == report_type,
        ScheduledReportsLog.period_start == period_start,
        ScheduledReportsLog.period_end == period_end,
        ScheduledReportsLog.recipient_user_id == recipient_user.id
    ).first()

    if existing and existing.status == "SENT":
        return existing

    metrics = generate_management_report_data(
        db=db,
        recipient_user=recipient_user,
        report_type=report_type,
        period_start=period_start,
        period_end=period_end
    )

    if not existing:
        log_entry = ScheduledReportsLog(
            report_type=report_type,
            period_start=period_start,
            period_end=period_end,
            recipient_user_id=recipient_user.id,
            recipient_email=recipient_user.email or f"{recipient_user.phone}@callerserp.internal",
            branch_id=recipient_user.branch_id if recipient_user.role != "SUPER_ADMIN" else None,
            status="SENT",
            metrics_snapshot=metrics,
            created_at=utc_now(),
        )
        db.add(log_entry)
    else:
        existing.status = "SENT"
        existing.metrics_snapshot = metrics
        log_entry = existing

    db.commit()
    db.refresh(log_entry)
    return log_entry
