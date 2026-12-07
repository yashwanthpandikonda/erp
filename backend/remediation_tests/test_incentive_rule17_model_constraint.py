from sqlalchemy import CheckConstraint

from backend.app.models.all_models import IncentiveLedger


def test_incentive_ledger_metadata_declares_rule17_cap_constraint():
    constraints = {
        constraint.name: constraint
        for constraint in IncentiveLedger.__table__.constraints
        if isinstance(constraint, CheckConstraint)
    }
    constraint = constraints["ck_incentive_ledger_rule17_amount_matches_rate_cap"]
    expression = str(constraint.sqltext)
    assert "LEAST" in expression
    assert "branch_rate_amount" in expression
    assert "cap_amount" in expression
