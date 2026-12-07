import pytest
from fastapi import HTTPException

from backend.app.api.v1.health import health_check, liveness_check


class ReadyDatabase:
    def execute(self, statement):
        return 1


class UnavailableDatabase:
    def execute(self, statement):
        raise RuntimeError("synthetic connection failure; password=must-not-leak")


def test_readiness_returns_database_ready_only_after_successful_query():
    response = health_check(ReadyDatabase())
    assert response["status"] == "ready"
    assert response["checks"] == {"database": "ok"}


def test_readiness_returns_sanitized_503_when_database_fails():
    with pytest.raises(HTTPException) as exc:
        health_check(UnavailableDatabase())
    assert exc.value.status_code == 503
    assert exc.value.detail == {"status": "not_ready", "dependency": "database"}
    assert "password" not in str(exc.value.detail)


def test_liveness_is_independent_of_database():
    assert liveness_check()["status"] == "alive"
