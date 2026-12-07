from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from backend.app.api.v1.campus import _require_assigned_branch_id
from backend.app.api.v1.users import _team_leadership_role_for_user


@pytest.mark.parametrize(
    ("home_branch_id", "branch_id", "expected"),
    [
        (17, None, 17),
        (None, "17", 17),
    ],
)
def test_campus_scope_uses_explicit_assigned_branch(home_branch_id, branch_id, expected):
    user = SimpleNamespace(home_branch_id=home_branch_id, branch_id=branch_id)
    assert _require_assigned_branch_id(user) == expected


@pytest.mark.parametrize(
    ("home_branch_id", "branch_id"),
    [
        (None, None),
        (None, "HYD"),
        (None, "unknown"),
        (0, None),
    ],
)
def test_campus_scope_fails_closed_without_numeric_branch_assignment(home_branch_id, branch_id):
    user = SimpleNamespace(home_branch_id=home_branch_id, branch_id=branch_id)
    with pytest.raises(HTTPException) as exc_info:
        _require_assigned_branch_id(user)
    assert exc_info.value.status_code == 403


def test_assistant_manager_uses_database_supported_manager_leadership_value():
    assert _team_leadership_role_for_user("ASSISTANT_MANAGER") == "MANAGER"
    assert _team_leadership_role_for_user("TEAM_LEADER") == "TEAM_LEADER"
