"""Regression for QA-SEED-001: synthetic final payment follows the real approval chain."""

from sqlalchemy import select

from backend.app.models.all_models import (
    Application,
    IncentiveLedger,
    Request,
    RequestDecision,
    StageEvent,
)


def test_seeded_final_payment_has_valid_approval_provenance(db_session):
    application = db_session.execute(
        select(Application).where(Application.app_no == "APP-2026-MADAN-01")
    ).scalar_one()
    event = db_session.execute(
        select(StageEvent).where(StageEvent.application_id == application.id)
    ).scalar_one()
    request = db_session.get(Request, event.request_id)
    ledger = db_session.execute(
        select(IncentiveLedger).where(IncentiveLedger.application_id == application.id)
    ).scalar_one()
    decisions = db_session.execute(
        select(RequestDecision).where(RequestDecision.request_id == request.id).order_by(RequestDecision.step_no)
    ).scalars().all()

    assert event.event_type == "APPROVED"
    assert request.status == "APPROVED"
    assert request.request_type == "STAGE_UPDATE"
    assert request.required_steps == 2
    assert [decision.step_no for decision in decisions] == [1, 2]
    assert [decision.acting_capacity for decision in decisions] == ["TEAM_LEADER", "MANAGER"]
    assert ledger.qualifying_request_id == request.id
    assert ledger.owner_user_id == application.assigned_referrer_id