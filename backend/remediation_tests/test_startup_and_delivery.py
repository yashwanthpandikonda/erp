import asyncio
from unittest.mock import MagicMock

import httpx
import pytest
from pydantic import ValidationError

from backend.app import main
from backend.app.core.config import Settings
from backend.app.services import otp_delivery


def production_options():
    from secrets import token_urlsafe

    return dict(
        ENVIRONMENT="production",
        DATABASE_URL="postgresql://test@127.0.0.1:5433/erp_remediation_mock",
        JWT_SECRET_KEY=token_urlsafe(),
        OTP_HASH_KEY=token_urlsafe(),
        OTP_DELIVERY="twilio",
        TWILIO_ACCOUNT_SID="AC" + "0" * 32,
        TWILIO_API_KEY_SID="SK" + "0" * 32,
        TWILIO_API_KEY_SECRET=token_urlsafe(),
        TWILIO_MESSAGING_SERVICE_SID="MG" + "0" * 32,
        TWILIO_OTP_TEMPLATE="Synthetic login code: {code}",
        CORS_ORIGINS=["https://erp.example.invalid"],
    )


@pytest.mark.parametrize("mode", ["", "prod", "staging"])
def test_invalid_environment_refused(mode):
    with pytest.raises(ValidationError, match="ENVIRONMENT"):
        Settings(_env_file=None, ENVIRONMENT=mode)


def test_missing_environment_refused(monkeypatch):
    monkeypatch.delenv("ENVIRONMENT", raising=False)
    with pytest.raises(ValidationError, match="ENVIRONMENT"):
        Settings(_env_file=None)


@pytest.mark.parametrize("mode", [" Development ", "test"])
def test_explicit_nonproduction_modes(mode):
    settings = Settings(_env_file=None, ENVIRONMENT=mode)
    assert settings.normalized_environment == mode.strip().lower()


@pytest.mark.parametrize("flag", ["ENABLE_DEMO_SEED", "ENABLE_DEV_OTP_EXPOSURE", "DEBUG"])
def test_production_rejects_development_flags(flag):
    with pytest.raises(ValidationError, match="development settings"):
        Settings(_env_file=None, **production_options(), **{flag: True})


def test_production_rejects_mock_delivery():
    options = production_options()
    options["OTP_DELIVERY"] = "mock"
    with pytest.raises(ValidationError, match="OTP_DELIVERY"):
        Settings(_env_file=None, **options)


@pytest.mark.parametrize("migration_ready", [True, False])
def test_production_lifespan_checks_migrations_without_seeding(monkeypatch, migration_ready):
    monkeypatch.setattr(main, "settings", Settings(_env_file=None, **production_options()))
    activations = MagicMock()
    migration_check = MagicMock(side_effect=None if migration_ready else RuntimeError("migration required"))
    monkeypatch.setattr(main, "verify_migrations", migration_check)
    monkeypatch.setattr(main, "seed_database", activations.seed)
    monkeypatch.setattr(main, "SessionLocal", activations.session)

    async def lifespan():
        async with main.lifespan(main.app):
            activations.started()

    if migration_ready:
        asyncio.run(lifespan())
        activations.started.assert_called_once()
    else:
        with pytest.raises(RuntimeError, match="migration required"):
            asyncio.run(lifespan())
        activations.started.assert_not_called()
    migration_check.assert_called_once()
    activations.seed.assert_not_called()
    activations.session.assert_not_called()


@pytest.mark.parametrize("result", ["accepted", "rejected", "failed-status", "timeout", "unavailable", "malformed"])
def test_sms_submission_outcomes(monkeypatch, caplog, capsys, result):
    from secrets import randbelow

    options = production_options()
    monkeypatch.setattr(otp_delivery, "settings", Settings(_env_file=None, **options))
    code = f"{randbelow(900000) + 100000}"
    phone = "6000000000"
    posted = []

    def mock_provider(request):
        posted.append(request)
        assert request.method == "POST"
        assert request.url.host == "api.twilio.com"
        if result == "timeout":
            raise httpx.ReadTimeout("synthetic failure")
        if result == "unavailable":
            raise httpx.ConnectError("synthetic failure")
        if result == "malformed":
            return httpx.Response(201, text="unexpected response")
        if result == "rejected":
            return httpx.Response(400)
        return httpx.Response(201, json={"sid": "synthetic", "status": "accepted" if result == "accepted" else "failed"})

    http_client = httpx.Client
    monkeypatch.setattr(otp_delivery.httpx, "Client", lambda **kwargs: http_client(transport=httpx.MockTransport(mock_provider)))
    if result == "accepted":
        assert "accepted" in otp_delivery.deliver_otp(phone, code)
    else:
        with pytest.raises(otp_delivery.OtpDeliveryError, match="unavailable"):
            otp_delivery.deliver_otp(phone, code)
    assert len(posted) == 1
    output = capsys.readouterr()
    assert all(value not in caplog.text + output.out + output.err for value in (phone, code, options["TWILIO_API_KEY_SECRET"]))

