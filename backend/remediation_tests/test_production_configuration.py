import pytest

from backend.app.core.config import Settings


def valid_production_settings(**overrides):
    values = {
        "_env_file": None,
        "ENVIRONMENT": "production",
        "JWT_SECRET_KEY": "synthetic-jwt-secret-value-with-more-than-32-characters",
        "OTP_HASH_KEY": "synthetic-independent-otp-hash-key-with-32-plus-chars",
        "DATABASE_URL": "postgresql+psycopg2://database.example.invalid/erp",
        "OTP_DELIVERY": "twilio",
        "TWILIO_ACCOUNT_SID": "AC" + "a" * 32,
        "TWILIO_API_KEY_SID": "SK" + "b" * 32,
        "TWILIO_API_KEY_SECRET": "synthetic-provider-secret",
        "TWILIO_MESSAGING_SERVICE_SID": "MG" + "c" * 32,
        "TWILIO_OTP_TEMPLATE": "Your verification code is {code}",
        "CORS_ORIGINS": ["https://erp.example.invalid"],
    }
    values.update(overrides)
    return Settings(**values)


def test_valid_production_configuration_requires_explicit_provider_and_origins():
    settings = valid_production_settings()
    assert settings.is_production
    assert settings.cookie_secure is True
    assert settings.allow_dev_otp is False


@pytest.mark.parametrize(
    "overrides, message",
    [
        ({"DATABASE_URL": None}, "DATABASE_URL"),
        ({"DATABASE_URL": "sqlite:///production.db"}, "DATABASE_URL"),
        ({"OTP_DELIVERY": None}, "OTP_DELIVERY"),
        ({"OTP_HASH_KEY": None}, "OTP_HASH_KEY"),
        ({"OTP_HASH_KEY": "synthetic-jwt-secret-value-with-more-than-32-characters"}, "OTP_HASH_KEY"),
        ({"CORS_ORIGINS": ["http://erp.example.invalid"]}, "CORS_ORIGINS"),
        ({"CORS_ORIGINS": ["https://*.example.invalid"]}, "CORS_ORIGINS"),
        ({"CORS_ORIGINS": ["https://erp.example.invalid/"]}, "CORS_ORIGINS"),
        ({"CORS_ORIGINS": ["https://erp.example.invalid:443"]}, "CORS_ORIGINS"),
        ({"TWILIO_ACCOUNT_SID": "not-an-account-id"}, "Twilio OTP delivery"),
        ({"TWILIO_OTP_TEMPLATE": "No code placeholder"}, "one {code} placeholder"),
        ({"COOKIE_SAMESITE": "invalid"}, "COOKIE_SAMESITE"),
        ({"DEBUG": True}, "development settings"),
        ({"ENABLE_DEV_OTP_EXPOSURE": True}, "development settings"),
        ({"ENABLE_DEMO_SEED": True}, "development settings"),
    ],
)
def test_production_rejects_missing_or_unsafe_configuration(overrides, message):
    with pytest.raises(ValueError, match=message):
        valid_production_settings(**overrides)


def test_production_environment_does_not_load_a_development_env_file(tmp_path, monkeypatch):
    dotenv = tmp_path / ".env"
    dotenv.write_text("DEBUG=true\nENABLE_DEMO_SEED=true\n", encoding="utf-8")
    monkeypatch.setenv("ENVIRONMENT", "production")

    settings = Settings(
        _env_file=dotenv,
        JWT_SECRET_KEY="synthetic-jwt-secret-value-with-more-than-32-characters",
        OTP_HASH_KEY="synthetic-independent-otp-hash-key-with-32-plus-chars",
        DATABASE_URL="postgresql+psycopg2://database.example.invalid/erp",
        OTP_DELIVERY="twilio",
        TWILIO_ACCOUNT_SID="AC" + "a" * 32,
        TWILIO_API_KEY_SID="SK" + "b" * 32,
        TWILIO_API_KEY_SECRET="synthetic-provider-secret",
        TWILIO_MESSAGING_SERVICE_SID="MG" + "c" * 32,
        TWILIO_OTP_TEMPLATE="Your verification code is {code}",
        CORS_ORIGINS=["https://erp.example.invalid"],
    )

    assert settings.DEBUG is False
    assert settings.ENABLE_DEMO_SEED is False


def test_production_rejects_known_default_jwt_secret():
    with pytest.raises(ValueError, match="known default"):
        valid_production_settings(JWT_SECRET_KEY="secret")


def test_forwarded_headers_are_untrusted_without_an_explicit_proxy_allowlist():
    assert valid_production_settings().trusted_proxy_allowlist == ""


def test_trusted_proxy_allowlist_accepts_explicit_ip_and_cidr():
    settings = valid_production_settings(TRUSTED_PROXY_IPS=["127.0.0.1", "10.30.0.0/16"])
    assert settings.trusted_proxy_allowlist == "127.0.0.1,10.30.0.0/16"


@pytest.mark.parametrize("proxy", ["*", "not-an-ip", "10.0.0.0/99"])
def test_trusted_proxy_allowlist_rejects_wildcard_or_malformed_values(proxy):
    with pytest.raises(ValueError, match="TRUSTED_PROXY_IPS"):
        valid_production_settings(TRUSTED_PROXY_IPS=[proxy])
