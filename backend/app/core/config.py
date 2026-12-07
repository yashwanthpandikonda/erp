import json
import os
import re
from pathlib import Path
from typing import List, Union, Set
from urllib.parse import urlsplit
import hmac
import ipaddress
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import SecretStr, field_validator, model_validator
from sqlalchemy.engine import make_url

KNOWN_DEFAULT_SECRETS: Set[str] = {
    "callers_erp_enterprise_secret_key_2026_dreams_degrees",
    "callers_erp_local_dev_secret_key_change_in_production_2026",
    "secret",
    "secretkey",
    "changeme",
    "your-secret-key",
    "your-jwt-secret-key",
    "placeholder",
    "development_secret_key",
}


class Settings(BaseSettings):
    def __init__(self, **values):
        requested_environment = values.get("ENVIRONMENT") or os.environ.get("ENVIRONMENT", "")
        if str(requested_environment).strip().lower() == "production":
            # Production must be configured through the process environment or
            # explicit constructor values, never implicitly from a developer .env.
            values["_env_file"] = None
        super().__init__(**values)

    model_config = SettingsConfigDict(
        env_file=str(Path(__file__).resolve().parents[3] / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        hide_input_in_errors=True
    )

    DATABASE_URL: str = ""
    ENVIRONMENT: str
    DEBUG: bool = False

    JWT_SECRET_KEY: str = ""
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    HOST: str = "127.0.0.1"
    PORT: int = 8000
    CORS_ORIGINS: Union[List[str], str] = [
        "http://localhost:5173", "http://127.0.0.1:5173",
        "http://localhost:4173", "http://127.0.0.1:4173",
        "http://localhost:3000"
    ]
    TRUSTED_PROXY_IPS: List[str] = []

    ENABLE_DEV_OTP_EXPOSURE: bool = False
    ENABLE_DEMO_SEED: bool = False
    OTP_DELIVERY: str | None = None
    OTP_HASH_KEY: SecretStr | None = None
    TWILIO_ACCOUNT_SID: str | None = None
    TWILIO_API_KEY_SID: str | None = None
    TWILIO_API_KEY_SECRET: SecretStr | None = None
    TWILIO_MESSAGING_SERVICE_SID: str | None = None
    TWILIO_OTP_TEMPLATE: str | None = None

    @field_validator("ENVIRONMENT")
    @classmethod
    def validate_environment(cls, value: str) -> str:
        mode = value.strip().lower()
        if mode not in {"development", "test", "production"}:
            raise ValueError("ENVIRONMENT must explicitly be development, test, or production.")
        return mode

    @field_validator("COOKIE_SAMESITE")
    @classmethod
    def validate_cookie_samesite(cls, value: str) -> str:
        mode = value.strip().lower()
        if mode not in {"lax", "strict", "none"}:
            raise ValueError("COOKIE_SAMESITE must be lax, strict, or none.")
        return mode

    # Cookie settings
    COOKIE_SECURE: bool = False  # Set to True in production (HTTPS)
    COOKIE_SAMESITE: str = "lax"
    COOKIE_DOMAIN: Union[str, None] = None

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, str):
            try:
                return json.loads(v)
            except Exception:
                return [i.strip() for i in v.split(",") if i.strip()]
        return v

    @model_validator(mode="after")
    def validate_production_configuration(self) -> "Settings":
        for proxy_network in self.TRUSTED_PROXY_IPS:
            try:
                ipaddress.ip_network(proxy_network, strict=False)
            except ValueError as exc:
                raise ValueError("TRUSTED_PROXY_IPS must contain valid IP addresses or CIDR networks.") from exc
        if self.OTP_DELIVERY == "twilio":
            for sid, prefix in (
                (self.TWILIO_ACCOUNT_SID, "AC"),
                (self.TWILIO_API_KEY_SID, "SK"),
                (self.TWILIO_MESSAGING_SERVICE_SID, "MG"),
            ):
                if not sid or not re.fullmatch(prefix + r"[0-9a-fA-F]{32}", sid):
                    raise ValueError("Twilio OTP delivery requires valid account, key and messaging service IDs.")
            if not self.TWILIO_API_KEY_SECRET or not self.TWILIO_API_KEY_SECRET.get_secret_value().strip():
                raise ValueError("Twilio OTP delivery requires its API key secret.")
            if (self.TWILIO_OTP_TEMPLATE or "").count("{code}") != 1:
                raise ValueError("Twilio OTP delivery requires a template containing one {code} placeholder.")
        elif self.OTP_DELIVERY not in {None, "mock"}:
            raise ValueError("Unsupported OTP delivery mode.")
        if self.is_production:
            secret = (self.JWT_SECRET_KEY or "").strip()
            if not secret:
                raise ValueError("Production refused to start: JWT_SECRET_KEY is missing or empty.")
            if secret.lower() in {item.lower() for item in KNOWN_DEFAULT_SECRETS}:
                raise ValueError("Production refused to start: JWT_SECRET_KEY cannot use a known default secret.")
            if len(secret) < 32:
                raise ValueError("Production refused to start: JWT_SECRET_KEY must be at least 32 characters long.")
            if self.DEBUG or self.ENABLE_DEV_OTP_EXPOSURE or self.ENABLE_DEMO_SEED:
                raise ValueError("Production refused to start: development settings are enabled.")
            try:
                database_url = make_url(self.DATABASE_URL) if "DATABASE_URL" in self.model_fields_set else None
            except Exception:
                database_url = None
            if (
                database_url is None
                or database_url.get_backend_name() != "postgresql"
                or not database_url.host
                or not database_url.database
            ):
                raise ValueError("Production refused to start: DATABASE_URL must explicitly configure PostgreSQL.")
            if self.OTP_DELIVERY != "twilio":
                raise ValueError("Production refused to start: OTP_DELIVERY must be twilio.")
            otp_key = self.OTP_HASH_KEY.get_secret_value().strip() if self.OTP_HASH_KEY else ""
            if len(otp_key) < 32 or hmac.compare_digest(otp_key, secret):
                raise ValueError("Production refused to start: configure an independent OTP_HASH_KEY.")
            if "CORS_ORIGINS" not in self.model_fields_set or not self.CORS_ORIGINS:
                raise ValueError("Production refused to start: configure trusted HTTPS CORS origins.")
            for origin in self.CORS_ORIGINS:
                parsed_origin = urlsplit(origin)
                if (
                    parsed_origin.scheme != "https"
                    or not parsed_origin.hostname
                    or parsed_origin.username
                    or parsed_origin.password
                    or parsed_origin.path
                    or parsed_origin.query
                    or parsed_origin.fragment
                    or "*" in parsed_origin.hostname
                    or (parsed_origin.port == 443)
                ):
                    raise ValueError("Production refused to start: CORS_ORIGINS must contain only trusted HTTPS origins.")
        return self

    @property
    def normalized_environment(self) -> str:
        return self.ENVIRONMENT

    @property
    def is_production(self) -> bool:
        return self.normalized_environment == "production"

    @property
    def is_test(self) -> bool:
        return self.normalized_environment == "test"

    @property
    def allow_dev_otp(self) -> bool:
        """Only exposes dev_otp if explicitly configured in development/test environment, strictly failing closed in production or ambiguous environments."""
        if self.is_production:
            return False
        if self.normalized_environment not in {"development", "test"}:
            return False
        return bool(self.ENABLE_DEV_OTP_EXPOSURE)

    @property
    def cookie_secure(self) -> bool:
        return self.COOKIE_SECURE or self.is_production

    @property
    def trusted_proxy_allowlist(self) -> str:
        return ",".join(self.TRUSTED_PROXY_IPS)

    @property
    def jwt_secret(self) -> str:
        if self.is_production:
            secret = (self.JWT_SECRET_KEY or "").strip()
            if not secret or secret in KNOWN_DEFAULT_SECRETS or len(secret) < 32:
                raise ValueError("Production refused to start: invalid JWT_SECRET_KEY configuration.")
            return secret
        return (self.JWT_SECRET_KEY or "").strip() or "dev_local_fallback_jwt_secret_min32chars_2026"


settings = Settings()
