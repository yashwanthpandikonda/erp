import datetime
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field

from backend.app.core.database import get_db
from backend.app.api.deps import get_current_user, RoleChecker
from backend.app.models.all_models import User, ScheduledReportsLog, Branch
from backend.app.services.reports import (
    get_ist_dates_for_report,
    execute_and_log_scheduled_report,
    generate_management_report_data
)

router = APIRouter(prefix="/reports", tags=["Reports & Analytics"])

class TestGenerateReportRequest(BaseModel):
    report_type: str = Field("WEEKLY", pattern="^(WEEKLY|MONTHLY)$")
    custom_start: Optional[str] = None
    custom_end: Optional[str] = None

class ScheduledReportLogResponse(BaseModel):
    id: int
    report_type: str
    period_start: str
    period_end: str
    recipient_email: str
    status: str
    metrics_snapshot: Optional[dict] = None
    created_at: str


@router.post("/test-generate")
def test_generate_report(
    req: TestGenerateReportRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN", "BRANCH_ADMIN"])),
):
    """
    Triggers on-demand generation and logging of weekly or monthly management report.
    Super Admin receives company-wide report; Branch Admin receives branch report.
    """
    if req.custom_start and req.custom_end:
        start_date = datetime.date.fromisoformat(req.custom_start)
        end_date = datetime.date.fromisoformat(req.custom_end)
    else:
        start_date, end_date = get_ist_dates_for_report(req.report_type)

    log_entry = execute_and_log_scheduled_report(
        db=db,
        recipient_user=current_user,
        report_type=req.report_type,
        period_start=start_date,
        period_end=end_date
    )

    return {
        "success": True,
        "log_id": log_entry.id,
        "report_type": log_entry.report_type,
        "recipient": log_entry.recipient_email,
        "status": log_entry.status,
        "metrics": log_entry.metrics_snapshot,
        "message": f"{req.report_type} report successfully generated and recorded."
    }


@router.get("/scheduled-logs", response_model=List[ScheduledReportLogResponse])
def get_scheduled_report_logs(
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["SUPER_ADMIN", "BRANCH_ADMIN"])),
):
    """Retrieves delivery logs from scheduled_reports_log."""
    query = db.query(ScheduledReportsLog)
    if current_user.role != "SUPER_ADMIN":
        query = query.filter(ScheduledReportsLog.recipient_user_id == current_user.id)

    logs = query.order_by(ScheduledReportsLog.created_at.desc()).limit(20).all()
    results = []
    for l in logs:
        results.append(ScheduledReportLogResponse(
            id=l.id,
            report_type=l.report_type,
            period_start=l.period_start.isoformat(),
            period_end=l.period_end.isoformat(),
            recipient_email=l.recipient_email,
            status=l.status,
            metrics_snapshot=l.metrics_snapshot,
            created_at=l.created_at.isoformat() if l.created_at else "",
        ))
    return results
