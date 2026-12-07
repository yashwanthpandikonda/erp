from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from sqlalchemy.dialects import postgresql
from backend.app.api.v1.teams import (
    assign_team_leader,
    branch_admin_audit_team_ids,
    branch_admin_can_view_leader,
    check_team_access,
    create_team,
    ensure_staff_transfer_access,
    get_branch_eligible_leaders,
    get_team_audit_logs,
    get_team_eligible_leaders,
    get_team_management_data,
    manage_team_callers,
    promote_caller_to_team_leader,
    require_team_admin,
    update_team,
)
from backend.app.api.v1.users import update_employee_team


@pytest.mark.parametrize("role", ["SUPER_ADMIN", "BRANCH_ADMIN"])
def test_team_admin_guard_allows_documented_administrator_roles(role):
    require_team_admin(SimpleNamespace(role_code=role))


@pytest.mark.parametrize(
    "role",
    [
        "MANAGER",
        "ASSISTANT_MANAGER",
        "TEAM_LEADER",
        "CALLER",
        "CAMPUS_COORDINATOR",
        "UNKNOWN_ROLE",
        None,
    ],
)
def test_team_admin_guard_denies_non_administrator_and_unknown_roles(role):
    with pytest.raises(HTTPException) as exc:
        require_team_admin(SimpleNamespace(role_code=role))

    assert exc.value.status_code == 403


class QueryStub:
    def __init__(self, result):
        self.result = result
        self.filters = []
        self.joins = []

    def filter(self, *args, **kwargs):
        self.filters.extend(args)
        return self

    def join(self, *args, **kwargs):
        self.joins.append((args, kwargs))
        return self

    def first(self):
        return self.result

    def all(self):
        return self.result or []


class SessionStub:
    def __init__(self, result=None, results=None):
        self.results = results if results is not None else [result]

    def query(self, *args, **kwargs):
        self.last_query = QueryStub(self.results.pop(0))
        return self.last_query


def test_branch_admin_needs_explicit_active_team_grant():
    branch = SimpleNamespace(id=4)
    admin = SimpleNamespace(role_code="BRANCH_ADMIN", id=11, branch=branch, home_branch_id=4)
    team = SimpleNamespace(id=27, branch_id=4)

    with pytest.raises(HTTPException) as exc:
        check_team_access(admin, team, SessionStub())

    assert exc.value.status_code == 403


def test_branch_admin_can_access_explicitly_granted_team():
    branch = SimpleNamespace(id=4)
    admin = SimpleNamespace(role_code="BRANCH_ADMIN", id=11, branch=branch, home_branch_id=4)
    team = SimpleNamespace(id=27, branch_id=4)

    check_team_access(admin, team, SessionStub(result=SimpleNamespace(id=91)))


@pytest.mark.parametrize(
    "leader_team_id,authorized_team_ids,expected",
    [(None, set(), True), (27, {27}, True), (88, {27}, False)],
)
def test_branch_admin_leader_lookup_respects_team_scope(leader_team_id, authorized_team_ids, expected):
    assert branch_admin_can_view_leader(leader_team_id, authorized_team_ids) is expected


def test_branch_admin_cannot_access_cross_branch_team_even_with_grant():
    admin = SimpleNamespace(
        role_code="BRANCH_ADMIN",
        id=11,
        branch=SimpleNamespace(id=4),
        home_branch_id=4,
    )
    team = SimpleNamespace(id=27, branch_id=8)

    with pytest.raises(HTTPException) as exc:
        check_team_access(admin, team, SessionStub(result=SimpleNamespace(id=91)))

    assert exc.value.status_code == 403


def test_branch_admin_audit_grants_are_joined_to_the_authorized_branch():
    admin = SimpleNamespace(id=11)
    db = SessionStub(result=[(27,)])
    assert branch_admin_audit_team_ids(db, admin, branch_id=4) == [27]
    assert db.last_query.joins
    compiled = [expression.compile(dialect=postgresql.dialect()) for expression in db.last_query.filters]
    assert any("admin_user_id" in str(expression) and 11 in expression.params.values() for expression in compiled)
    assert any("revoked_at IS NULL" in str(expression) for expression in compiled)
    assert any("branch_id" in str(expression) and 4 in expression.params.values() for expression in compiled)


def test_branch_admin_cannot_transfer_staff_from_ungranted_team():
    admin = SimpleNamespace(role_code="BRANCH_ADMIN", id=11)
    employee = SimpleNamespace(id=55)
    db = SessionStub(results=[[(88,)], [], [(27,)]])

    with pytest.raises(HTTPException) as exc:
        ensure_staff_transfer_access(admin, employee, db)

    assert exc.value.status_code == 403


def test_branch_admin_can_transfer_staff_from_a_granted_team():
    admin = SimpleNamespace(role_code="BRANCH_ADMIN", id=11)
    employee = SimpleNamespace(id=55)
    db = SessionStub(results=[[(27,)], [], [(27,)]])

    ensure_staff_transfer_access(admin, employee, db)


def test_branch_admin_cannot_transfer_leader_out_of_ungranted_team():
    admin = SimpleNamespace(role_code="BRANCH_ADMIN", id=11)
    employee = SimpleNamespace(id=55)
    db = SessionStub(results=[[], [(88,)], [(27,)]])

    with pytest.raises(HTTPException) as exc:
        ensure_staff_transfer_access(admin, employee, db)

    assert exc.value.status_code == 403


@pytest.mark.parametrize(
    "role,handler,args",
    [
        ("CALLER", get_team_management_data, {"branch_id": None, "db": None}),
        ("CAMPUS_COORDINATOR", get_team_management_data, {"branch_id": None, "db": None}),
        ("UNKNOWN_ROLE", get_team_management_data, {"branch_id": None, "db": None}),
        ("MANAGER", get_branch_eligible_leaders, {"branch_id": None, "db": None}),
        ("ASSISTANT_MANAGER", get_branch_eligible_leaders, {"branch_id": None, "db": None}),
        ("TEAM_LEADER", get_branch_eligible_leaders, {"branch_id": None, "db": None}),
        ("CALLER", get_branch_eligible_leaders, {"branch_id": None, "db": None}),
        ("CAMPUS_COORDINATOR", get_branch_eligible_leaders, {"branch_id": None, "db": None}),
        ("CALLER", get_team_eligible_leaders, {"id": "1", "db": None}),
        ("MANAGER", get_team_eligible_leaders, {"id": "1", "db": None}),
        ("CALLER", create_team, {"req": SimpleNamespace(name="Synthetic team"), "db": None}),
        ("MANAGER", update_team, {"id": "1", "req": None, "db": None}),
        ("TEAM_LEADER", assign_team_leader, {"id": "1", "req": None, "db": None}),
        ("CALLER", promote_caller_to_team_leader, {"req": None, "db": None}),
        ("MANAGER", update_employee_team, {"user_id": 1, "req": None, "db": None}),
        ("CAMPUS_COORDINATOR", manage_team_callers, {"id": "1", "req": None, "db": None}),
        ("ASSISTANT_MANAGER", get_team_audit_logs, {"branch_id": None, "db": None}),
        ("CALLER", get_team_audit_logs, {"branch_id": None, "db": None}),
    ],
)
def test_team_handlers_deny_roles_without_the_required_permission(role, handler, args):
    args["current_user"] = SimpleNamespace(role_code=role)
    with pytest.raises(HTTPException) as exc:
        handler(**args)
    assert exc.value.status_code == 403
