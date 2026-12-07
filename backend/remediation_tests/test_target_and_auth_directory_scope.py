from collections import deque
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from backend.app.api.v1.auth import list_users
from backend.app.api.v1.targets import (
    get_target_history,
    get_user_admission_targets,
    require_target_user_scope,
    target_user_is_in_scope,
)


class QueryStub:
    def __init__(self, results):
        self.results = results

    def join(self, *args, **kwargs):
        return self

    def filter(self, *args, **kwargs):
        return self

    def all(self):
        value = self.results.popleft()
        return value

    def first(self):
        value = self.results.popleft()
        return value


class SessionStub:
    def __init__(self, *results):
        self.results = deque(results)

    def query(self, *args, **kwargs):
        return QueryStub(self.results)


class SingleUserDatabase:
    def __init__(self, target_user):
        self.target_user = target_user

    def query(self, *args, **kwargs):
        return SingleUserQuery(self.target_user)


class SingleUserQuery:
    def __init__(self, target_user):
        self.target_user = target_user

    def filter(self, *args, **kwargs):
        return self

    def first(self):
        return self.target_user


@pytest.mark.parametrize("role", ["CALLER", "CAMPUS_COORDINATOR", "UNKNOWN_ROLE"])
def test_auth_users_directory_denies_roles_without_directory_scope(role):
    user = SimpleNamespace(role_code=role)
    with pytest.raises(HTTPException) as exc:
        list_users(db=None, current_user=user)
    assert exc.value.status_code == 403


def test_caller_can_read_only_own_target_scope():
    caller = SimpleNamespace(id=12, role_code="CALLER")
    assert target_user_is_in_scope(None, caller, SimpleNamespace(id=12))
    assert not target_user_is_in_scope(None, caller, SimpleNamespace(id=13))


def test_targets_user_endpoint_denies_caller_idor():
    caller = SimpleNamespace(id=12, role_code="CALLER")
    target = SimpleNamespace(id=13)
    with pytest.raises(HTTPException) as exc:
        get_user_admission_targets(13, SingleUserDatabase(target), caller)
    assert exc.value.status_code == 403


def test_target_history_endpoint_denies_campus_coordinator():
    campus = SimpleNamespace(id=20, role_code="CAMPUS_COORDINATOR")
    with pytest.raises(HTTPException) as exc:
        get_target_history(db=None, current_user=campus)
    assert exc.value.status_code == 403


def test_campus_coordinator_cannot_read_target_scope_even_for_self():
    campus = SimpleNamespace(id=20, role_code="CAMPUS_COORDINATOR")
    assert not target_user_is_in_scope(None, campus, SimpleNamespace(id=20))


def test_super_admin_target_scope_is_company_wide():
    admin = SimpleNamespace(id=1, role_code="SUPER_ADMIN")
    assert target_user_is_in_scope(None, admin, SimpleNamespace(id=987))


def test_branch_admin_without_team_grants_cannot_view_target_user():
    admin = SimpleNamespace(id=2, role_code="BRANCH_ADMIN", home_branch_id=4)
    target = SimpleNamespace(id=14)
    with pytest.raises(HTTPException) as exc:
        require_target_user_scope(SessionStub([]), admin, target)
    assert exc.value.status_code == 403


def test_branch_admin_can_view_target_user_in_explicitly_granted_team():
    admin = SimpleNamespace(id=2, role_code="BRANCH_ADMIN", home_branch_id=4)
    target = SimpleNamespace(id=14)
    db = SessionStub([(27,)], [SimpleNamespace(id=1)])
    require_target_user_scope(db, admin, target)


def test_manager_scope_requires_active_assigned_team_relationship():
    manager = SimpleNamespace(id=3, role_code="MANAGER")
    target = SimpleNamespace(id=15)
    db = SessionStub([(27,)], [], [SimpleNamespace(id=1)])
    require_target_user_scope(db, manager, target)


def test_unassigned_manager_cannot_view_another_users_target():
    manager = SimpleNamespace(id=3, role_code="MANAGER")
    target = SimpleNamespace(id=15)
    with pytest.raises(HTTPException) as exc:
        require_target_user_scope(SessionStub([]), manager, target)
    assert exc.value.status_code == 403
