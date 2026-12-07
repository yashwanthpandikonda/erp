from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from backend.app.api.v1.teams import to_member_info, to_team_detail_response
from backend.app.models.all_models import User


def make_user(**kwargs):
    values = {
        "employee_code": "QA-BRANCH-001",
        "full_name": "Synthetic Branch Test",
        "phone": "9000000001",
        "password_hash": "unit-test-only",
        "role_code": "CALLER",
    }
    values.update(kwargs)
    return User(**values)


@pytest.mark.parametrize("value", ["HYD", "BZA", "KKD", "TPT", "UNKNOWN"])
def test_branch_code_cannot_silently_map_to_numeric_branch_id(value):
    with pytest.raises(ValueError, match="numeric database ID"):
        make_user(branch_id=value)


def test_numeric_branch_id_compatibility_value_is_preserved():
    assert make_user(branch_id="27").home_branch_id == 27


def test_unassigned_member_is_not_falsely_reported_as_hyderabad():
    member = SimpleNamespace(
        id=4,
        branch=None,
        home_team_id=None,
        team_id=None,
        team_name=None,
        full_name="Synthetic Unassigned",
        phone=None,
        email=None,
        role_code="CALLER",
        designation=None,
        active=True,
    )
    result = to_member_info(member)
    assert result.branchId is None
    assert result.branchName is None


def test_team_without_valid_branch_is_rejected_instead_of_fabricated():
    with pytest.raises(HTTPException) as exc:
        to_team_detail_response(db=None, t=SimpleNamespace(branch=None))
    assert exc.value.status_code == 409
