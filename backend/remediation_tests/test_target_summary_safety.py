from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from backend.app.api.v1.targets import (
    configured_target_total,
    get_target_and_earnings_summary,
)


@pytest.mark.parametrize(
    "role",
    ["CAMPUS_COORDINATOR", "UNKNOWN_ROLE", "", None],
)
def test_target_summary_denies_roles_without_an_explicit_scope(role):
    user = SimpleNamespace(role_code=role, role=role)
    with pytest.raises(HTTPException) as exc:
        get_target_and_earnings_summary(db=None, current_user=user)
    assert exc.value.status_code == 403


def test_unconfigured_target_has_no_invented_fallback():
    assert configured_target_total([]) == (0, False)


def test_configured_zero_target_is_distinguished_from_missing_target():
    assert configured_target_total([0]) == (0, True)


def test_target_aggregation_sums_only_explicit_values():
    assert configured_target_total([12, None, 8]) == (20, True)
