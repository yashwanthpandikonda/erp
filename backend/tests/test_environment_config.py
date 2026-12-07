import pytest
from backend.app.core.config import Settings

VALID_PROD_JWT = "a_secure_production_secret_key_at_least_32_chars_long_2026"


def test_environment_refuses_prod_alias():
    with pytest.raises(ValueError, match="ENVIRONMENT"):
        Settings(_env_file=None, ENVIRONMENT="prod")


def test_production_alias_whitespace_still_requires_production_settings():
    with pytest.raises(ValueError, match="Production refused to start"):
        Settings(_env_file=None, ENVIRONMENT="Production ")


def test_environment_refuses_empty():
    with pytest.raises(ValueError, match="ENVIRONMENT"):
        Settings(_env_file=None, ENVIRONMENT="")


def test_environment_refuses_unknown_modes():
    with pytest.raises(ValueError, match="ENVIRONMENT"):
        Settings(_env_file=None, ENVIRONMENT="staging")


def test_environment_valid_development():
    """Valid development environment allows dev features if enabled."""
    s1 = Settings(ENVIRONMENT="development", ENABLE_DEV_OTP_EXPOSURE=True)
    assert s1.normalized_environment == "development"
    assert s1.is_production is False
    assert s1.allow_dev_otp is True

    # Whitespace and uppercase variation
    s2 = Settings(ENVIRONMENT="  DEVELOPMENT  ", ENABLE_DEV_OTP_EXPOSURE=True)
    assert s2.normalized_environment == "development"
    assert s2.is_production is False
    assert s2.allow_dev_otp is True


def test_environment_valid_test():
    """Valid test environment allows dev_otp if enabled."""
    s = Settings(ENVIRONMENT="test", ENABLE_DEV_OTP_EXPOSURE=True)
    assert s.normalized_environment == "test"
    assert s.is_production is False
    assert s.allow_dev_otp is True


def test_production_rejects_explicit_mock_delivery():
    with pytest.raises(ValueError, match="Production refused to start"):
        Settings(_env_file=None, ENVIRONMENT="production", OTP_DELIVERY="mock")


def test_omitted_environment_is_refused(monkeypatch):
    monkeypatch.delenv("ENVIRONMENT", raising=False)
    with pytest.raises(ValueError, match="ENVIRONMENT"):
        Settings(_env_file=None)
