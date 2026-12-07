from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from backend.app.api.v1.incentives import resolve_unconfigured_incentive
from backend.app.models.all_models import AdminTeamAccess, Application, IncentiveLedger


class FirstQuery:
    def __init__(self, result):
        self.result = result

    def filter(self, *criteria):
        return self

    def first(self):
        return self.result


class QueryQueue:
    def __init__(self, expected):
        self.expected = list(expected)
        self.added = []
        self.commits = 0

    def query(self, model):
        expected_model, result = self.expected.pop(0)
        assert model is expected_model
        return FirstQuery(result)

    def add(self, item):
        self.added.append(item)

    def commit(self):
        self.commits += 1


@pytest.mark.parametrize("role", ["BRANCH_ADMIN", "SUPER_ADMIN"])
def test_unconfigured_resolution_fails_closed_without_financial_writes(role):
    ledger = SimpleNamespace(id=41, application_id=82, status="NOT_CONFIGURED", amount=None)
    application = SimpleNamespace(branch_id=3, team_id=7, college_id=11)
    expected_queries = [
        (IncentiveLedger, ledger),
        (Application, application),
    ]
    if role == "BRANCH_ADMIN":
        expected_queries.append((AdminTeamAccess, SimpleNamespace(id=9)))
    db = QueryQueue(expected_queries)
    current_user = SimpleNamespace(
        id=14,
        role_code=role,
        home_branch_id=3,
    )

    with pytest.raises(HTTPException) as exc:
        resolve_unconfigured_incentive(41, db, current_user)

    assert exc.value.status_code == 409
    assert "separate audited incentive adjustment" in exc.value.detail
    assert ledger.status == "NOT_CONFIGURED"
    assert ledger.amount is None
    assert db.added == []
    assert db.commits == 0
    assert db.expected == []


def test_unconfigured_resolution_denies_other_roles_before_database_access():
    db = QueryQueue([])
    current_user = SimpleNamespace(id=22, role_code="MANAGER", home_branch_id=3)

    with pytest.raises(HTTPException) as exc:
        resolve_unconfigured_incentive(41, db, current_user)

    assert exc.value.status_code == 403
    assert db.expected == []


@pytest.mark.parametrize(
    "application, access, expected_status",
    [
        (SimpleNamespace(branch_id=4, team_id=7, college_id=11), None, 403),
        (SimpleNamespace(branch_id=3, team_id=7, college_id=11), None, 403),
    ],
)
def test_branch_admin_scope_is_checked_before_reporting_adjustment_unavailable(
    application, access, expected_status
):
    ledger = SimpleNamespace(id=41, application_id=82, status="NOT_CONFIGURED", amount=None)
    db = QueryQueue([
        (IncentiveLedger, ledger),
        (Application, application),
        (AdminTeamAccess, access),
    ])
    current_user = SimpleNamespace(id=14, role_code="BRANCH_ADMIN", home_branch_id=3)

    with pytest.raises(HTTPException) as exc:
        resolve_unconfigured_incentive(41, db, current_user)

    assert exc.value.status_code == expected_status
    assert ledger.status == "NOT_CONFIGURED"
    assert ledger.amount is None
    assert db.added == []
    assert db.commits == 0
