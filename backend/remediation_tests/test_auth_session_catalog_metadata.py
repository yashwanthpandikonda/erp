from sqlalchemy import Text, UniqueConstraint
from sqlalchemy.dialects import postgresql

from backend.app.models.all_models import AuthSession


def test_auth_session_metadata_matches_session_catalog_safeguards():
    table = AuthSession.__table__
    assert isinstance(table.c.refresh_token_hash.type, Text)
    assert table.c.last_used_at.nullable
    assert table.c.last_used_at.default is not None
    assert {fk.ondelete for fk in table.c.user_id.foreign_keys} == {"RESTRICT"}
    assert any(
        isinstance(constraint, UniqueConstraint)
        and list(constraint.columns.keys()) == ["refresh_token_hash"]
        for constraint in table.constraints
    )
    index = next(index for index in table.indexes if index.name == "ix_sessions_user")
    assert list(index.columns.keys()) == ["user_id"]
    predicate = index.dialect_options["postgresql"]["where"]
    assert str(predicate.compile(dialect=postgresql.dialect())) == "auth_sessions.revoked_at IS NULL"
