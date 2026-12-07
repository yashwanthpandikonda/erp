from types import SimpleNamespace

from backend.app.api.v1.colleges import list_colleges


def test_list_colleges_serializes_existing_null_geography():
    college = SimpleNamespace(
        id=1, code="QA", name="QA College", location=None, state=None,
        active=True, approval_status="APPROVED", institution_type=None,
        popular_programs=None, estimated_annual_intake=None,
        submitted_by_id=None, submitted_branch_id=None, reviewed_by_id=None,
        reviewed_at=None, rejection_reason=None,
    )

    class Query:
        def filter(self, *conditions):
            return self

        def order_by(self, *columns):
            return self

        def all(self):
            return [college]

    result = list_colleges(
        include_pending=False, status_filter=None,
        db=SimpleNamespace(query=lambda model: Query()),
        current_user=SimpleNamespace(role="CALLER"),
    )
    assert len(result) == 1
    assert result[0].location is None
    assert result[0].state is None
