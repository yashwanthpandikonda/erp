from types import SimpleNamespace

from backend.app import main


def test_root_advertises_docs_only_outside_production(monkeypatch):
    monkeypatch.setattr(main, "settings", SimpleNamespace(is_production=False))
    response = main.root()
    assert response["docs"] == "/docs"


def test_root_does_not_advertise_disabled_production_docs(monkeypatch):
    monkeypatch.setattr(main, "settings", SimpleNamespace(is_production=True))
    response = main.root()
    assert "docs" not in response
    assert response["health"] == "/health"
    assert response["api_v1"] == "/api/v1"