from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from sqlalchemy.dialects import postgresql

from backend.app.api.v1.incentives import (
    apply_branch_admin_incentive_team_scope,
    branch_admin_incentive_owner_ids,
    branch_admin_incentive_team_ids,
    check_incentive_view_access,
    get_incentive_breakdown,
    get_incentive_kpi_summary,
    get_incentive_summary,
    get_incentive_branch_drilldown,
    list_ledger_entries,
)
from backend.app.models.all_models import (
    IncentiveLedger,
)


class QueryStub:
    def __init__(self, rows=()):
        self.rows = list(rows)
        self.filters = []
        self.joins = []

    def join(self, *args, **kwargs):
        self.joins.append((args, kwargs))
        return self

    def filter(self, *criteria):
        self.filters.extend(criteria)
        return self

    def all(self):
        return self.rows

    def first(self):
        return self.rows[0] if self.rows else None

    def order_by(self, *args):
        return self

    def group_by(self, *args):
        return self


class QueuedDb:
    def __init__(self, *queries):
        self.queries = list(queries)

    def query(self, *entities):
        assert self.queries, f"Unexpected query for {entities}"
        return self.queries.pop(0)


def user(role, user_id=10, branch_id=3):
    return SimpleNamespace(
        id=user_id,
        role=role,
        role_code=role,
        home_branch_id=branch_id,
        branch_id=branch_id,
    )


@pytest.mark.parametrize("role", ["CALLER", "TEAM_LEADER", "MANAGER", "ASSISTANT_MANAGER"])
def test_personal_incentive_access_rejects_other_users(role):
    with pytest.raises(HTTPException) as exc:
        check_incentive_view_access(user(role), "999", db=None)
    assert exc.value.status_code == 403


@pytest.mark.parametrize("role", ["CAMPUS_COORDINATOR", "UNKNOWN_ROLE", "", None])
def test_unscoped_roles_are_denied_across_incentive_read_routes(role):
    current = user(role)
    endpoints = [
        lambda: get_incentive_summary(db=None, current_user=current),
        lambda: list_ledger_entries(db=None, current_user=current),
        lambda: get_incentive_breakdown(db=None, current_user=current),
        lambda: get_incentive_kpi_summary(db=None, current_user=current),
        lambda: get_incentive_branch_drilldown("HYD", db=None, current_user=current),
    ]
    for endpoint in endpoints:
        with pytest.raises(HTTPException) as exc:
            endpoint()
        assert exc.value.status_code == 403


def test_branch_admin_team_scope_uses_only_own_active_same_branch_grants():
    query = QueryStub([(21,), (22,)])
    db = QueuedDb(query)
    current = user("BRANCH_ADMIN")
    assert branch_admin_incentive_team_ids(db, current) == {21, 22}
    assert not db.queries
    assert query.joins
    compiled = " ".join(str(expr.compile(dialect=postgresql.dialect())) for expr in query.filters)
    assert "admin_user_id" in compiled and "revoked_at IS NULL" in compiled
    assert "branch_id" in compiled and "active IS true" in compiled


def test_branch_admin_owner_scope_includes_self_and_current_team_people_only():
    db = QueuedDb(
        QueryStub([(21,)]),
        QueryStub([(31,), (32,)]),
        QueryStub([(41,)]),
    )
    assert branch_admin_incentive_owner_ids(db, user("BRANCH_ADMIN")) == {10, 31, 32, 41}
    assert not db.queries


def test_branch_admin_without_granted_teams_is_limited_to_self():
    db = QueuedDb(QueryStub([]))
    assert branch_admin_incentive_owner_ids(db, user("BRANCH_ADMIN")) == {10}
    assert not db.queries


def test_personal_ledger_query_is_filtered_to_authenticated_owner():
    ledger_query = QueryStub([])
    db = QueuedDb(ledger_query)
    assert list_ledger_entries(user_id=None, status=None, db=db, current_user=user("CALLER")) == []
    compiled = ledger_query.filters[0].compile(dialect=postgresql.dialect())
    assert "owner_user_id IN" in str(compiled)
    assert list(compiled.params.values()) == [[10]]


def test_branch_admin_aggregation_fails_closed_without_team_grants():
    db = QueuedDb(QueryStub([]))
    aggregation = QueryStub()
    apply_branch_admin_incentive_team_scope(aggregation, db, user("BRANCH_ADMIN"))
    predicate = str(aggregation.filters[-1].compile(dialect=postgresql.dialect()))
    assert "false" in predicate.lower()


def test_branch_admin_aggregation_includes_only_explicit_team_ids():
    db = QueuedDb(QueryStub([(21,), (22,)]))
    aggregation = QueryStub()
    apply_branch_admin_incentive_team_scope(aggregation, db, user("BRANCH_ADMIN"))
    compiled = aggregation.filters[-1].compile(dialect=postgresql.dialect())
    assert "team_id IN" in str(compiled)
    assert list(compiled.params.values()) == [[21, 22]]


def test_super_admin_personal_inspection_short_circuits_access_check():
    check_incentive_view_access(user("SUPER_ADMIN"), "999", db=None)


def test_incentive_breakdown_uses_final_enrollment_milestone():
    aggregate = QueryStub([SimpleNamespace(college_id="C-1", qualifying_count=2, total_amount=3000)])
    db = QueuedDb(aggregate, QueryStub([]))
    result = get_incentive_breakdown(user_id=None, db=db, current_user=user("CALLER"))
    assert len(result) == 1
    assert result[0].milestone_stage == "FINAL_ENROLLMENT"
    assert result[0].qualifying_count == 2

