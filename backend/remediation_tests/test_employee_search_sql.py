from datetime import datetime, timezone

from sqlalchemy.dialects import postgresql

from backend.app.api.v1.challenges import qualifying_challenge_application_filter
from backend.app.api.v1.dashboard import (
    branch_admin_team_scope_filter,
    inactive_caller_open_application_filter,
)
from backend.app.api.v1.users import employee_search_filter


def test_employee_search_uses_mapped_columns_and_casts_numeric_id():
    expression = employee_search_filter("  Ana  ")
    compiled = str(
        expression.compile(
            dialect=postgresql.dialect(),
            compile_kwargs={"literal_binds": True},
        )
    )

    assert "users.full_name ILIKE '%%Ana%%'" in compiled
    assert "users.phone ILIKE '%%Ana%%'" in compiled
    assert "users.employee_code ILIKE '%%Ana%%'" in compiled
    assert "users.email ILIKE '%%Ana%%'" in compiled
    assert "CAST(users.id AS VARCHAR) ILIKE '%%Ana%%'" in compiled


def test_inactive_caller_alert_filter_uses_mapped_application_columns():
    compiled = str(
        inactive_caller_open_application_filter(42).compile(
            dialect=postgresql.dialect(),
            compile_kwargs={"literal_binds": True},
        )
    )

    assert "applications.assigned_referrer_id = 42" in compiled
    assert "applications.lifecycle_status = 'ACTIVE'" in compiled
    assert "applications.review_status = 'APPROVED'" in compiled
    assert "workflow_stages.is_final_payment IS false" in compiled
    assert "applications.owner_user_id" not in compiled


def test_challenge_admission_filter_uses_approved_final_stage_id():
    compiled = str(
        qualifying_challenge_application_filter(
            42,
            datetime(2026, 11, 1, tzinfo=timezone.utc),
            datetime(2026, 11, 30, 23, 59, 59, tzinfo=timezone.utc),
            [17],
        ).compile(
            dialect=postgresql.dialect(),
            compile_kwargs={"literal_binds": True},
        )
    )

    assert "applications.assigned_referrer_id = 42" in compiled
    assert "applications.created_by_id = 42" in compiled
    assert "applications.lifecycle_status != 'CANCELLED'" in compiled
    assert "applications.furthest_approved_stage_id IN (17)" in compiled
    assert "current_stage" not in compiled


def test_branch_admin_dashboard_team_scope_fails_closed_without_grants():
    no_grants = str(branch_admin_team_scope_filter([]).compile(dialect=postgresql.dialect()))
    one_grant = str(
        branch_admin_team_scope_filter([27]).compile(
            dialect=postgresql.dialect(),
            compile_kwargs={"literal_binds": True},
        )
    )

    assert no_grants in {"false", "0 = 1"}
    assert "teams.id IN (27)" in one_grant
