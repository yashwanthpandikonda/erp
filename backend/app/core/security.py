from datetime import datetime, timedelta, timezone
from typing import Optional, Any, Union
import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError, InvalidHashError
from backend.app.core.config import settings

ph = PasswordHasher()


def hash_password(password: str) -> str:
    """Hashes a plaintext password using Argon2id."""
    return ph.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifies a plaintext password against an Argon2id hash."""
    try:
        return ph.verify(hashed_password, plain_password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def create_access_token(subject: Union[str, Any], extra_claims: Optional[dict] = None, expires_delta: Optional[timedelta] = None) -> str:
    """Creates a signed JWT access token."""
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)

    import uuid
    to_encode = {
        "sub": str(subject),
        "jti": str(uuid.uuid4()),
        "exp": expire,
        "iat": datetime.now(timezone.utc),
    }
    if extra_claims:
        to_encode.update(extra_claims)

    encoded_jwt = jwt.encode(to_encode, settings.jwt_secret, algorithm=settings.JWT_ALGORITHM)
    return encoded_jwt


def decode_access_token(token: str) -> Optional[dict]:
    """Decodes and validates a JWT token."""
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.JWT_ALGORITHM])
        return payload
    except (jwt.PyJWTError, Exception):
        return None


REFRESH_TOKEN_EXPIRE_DAYS = 7


def create_refresh_token() -> str:
    """Generates a cryptographically secure random refresh token."""
    import secrets
    return secrets.token_urlsafe(48)


def hash_refresh_token(token: str) -> str:
    """Computes SHA-256 hex digest of refresh token for database persistence."""
    import hashlib
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


SPECIAL_CHARACTERS = "!@#$%^&*()-_=+[]{}|;:,.<>?"


def validate_password_policy(password: str) -> None:
    """
    Validates that a password satisfies the project's security policy:
    - Between 8 and 128 characters in length
    - At least 1 uppercase letter
    - At least 1 lowercase letter
    - At least 1 numeric digit
    - At least 1 special character
    """
    if not password:
        raise ValueError("Password cannot be empty.")
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if len(password) > 128:
        raise ValueError("Password cannot exceed 128 characters.")
    if not any(c.isupper() for c in password):
        raise ValueError("Password must contain at least one uppercase letter (A-Z).")
    if not any(c.islower() for c in password):
        raise ValueError("Password must contain at least one lowercase letter (a-z).")
    if not any(c.isdigit() for c in password):
        raise ValueError("Password must contain at least one numeric digit (0-9).")
    if not any(c in SPECIAL_CHARACTERS for c in password):
        raise ValueError(f"Password must contain at least one special character ({SPECIAL_CHARACTERS[:8]}...).")


def generate_temporary_password(length: int = 14) -> str:
    """
    Generates a cryptographically secure random temporary password using Python's secrets module.
    Sufficient entropy (14+ characters) meeting the password policy.
    Never derived from predictable employee information.
    """
    import secrets
    import string

    if length < 10:
        length = 14

    upper = string.ascii_uppercase
    lower = string.ascii_lowercase
    digits = string.digits
    special = "!@#$%&*+-_="

    # Ensure at least 2 of each character category
    guaranteed = [
        secrets.choice(upper),
        secrets.choice(upper),
        secrets.choice(lower),
        secrets.choice(lower),
        secrets.choice(digits),
        secrets.choice(digits),
        secrets.choice(special),
        secrets.choice(special),
    ]

    all_chars = upper + lower + digits + special
    remaining_length = length - len(guaranteed)
    remaining = [secrets.choice(all_chars) for _ in range(remaining_length)]

    combined = guaranteed + remaining
    # Cryptographic shuffle
    rng = secrets.SystemRandom()
    rng.shuffle(combined)
    password = "".join(combined)

    # Double check compliance
    validate_password_policy(password)
    return password


