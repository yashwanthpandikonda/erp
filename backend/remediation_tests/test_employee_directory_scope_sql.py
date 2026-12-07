from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from sqlalchemy.dialects import postgresql

from backend.app.api.v1.users import get_employee_directory, latest_users_in_team_scope


class EmptyDatabase:
    def query(self, *args, **kwargs):
        raise AssertionError("directory access must be rejected before querying")


@pytest.mark.parametrize("role", ["MANAGER", "ASSISTANT_MANAGER", "TEAM_LEADER", "CALLER", "CAMPUS_COORDINATOR", "UNKNOWN"])
def test_employee_directory_denies_roles_outside_the_management_contract(role):
    with pytest.raises(HTTPException) as exc:
        get_employee_directory(
            branch_id=None,
            role=None,
            team_id=None,
            status=None,
            search=None,
            db=EmptyDatabase(),
            current_user=SimpleNamespace(role_code=role, role=role),
        )
    assert exc.value.status_code == 403


def test_branch_admin_scope_query_uses_latest_membership_and_leadership_and_excludes_conflicting_latest_scope():
    query = latest_users_in_team_scope(db=None, branch_id=4, team_ids={27, 28})
    sql = str(query.compile(dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}))
    assert "team_memberships" in sql
    assert "team_leadership" in sql
    assert "max(" in sql.lower()
    assert "EXCEPT" in sql.upper()
    assert "home_branch_id" in sql


def test_branch_admin_scope_query_with_no_grants_is_empty():
    query = latest_users_in_team_scope(db=None, branch_id=4, team_ids=set())
    sql = str(query.compile(dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}))
    assert "WHERE false" in sql
