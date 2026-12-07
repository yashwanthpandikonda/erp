from typing import List, Optional
import uuid
from datetime import datetime, timezone
from fastapi import Depends, HTTPException, status, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from backend.app.core.database import get_db
from backend.app.core.security import decode_access_token
from backend.app.models.all_models import User, AuthSession
from backend.app.core.config import settings

security_bearer = HTTPBearer(auto_error=False)


def get_current_user_any_state(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_bearer),
    db: Session = Depends(get_db),
) -> User:
    """
    Dependency that extracts and validates the JWT access token.
    In production, Bearer header fallback is strictly disabled (cookie authentication required).
    CSRF protection is verified for cookie-authenticated mutating requests (POST, PUT, PATCH, DELETE).
    """
    token: Optional[str] = None
    token_source: Optional[str] = None

    # Bearer header fallback disabled in production
    if not settings.is_production and credentials and credentials.credentials:
        token = credentials.credentials
        token_source = "bearer"
    else:
        token = request.cookies.get("callers_access_token") or request.cookies.get("access_token")
        if token:
            token_source = "cookie"

    if token_source == "cookie" and request.method in ["POST", "PUT", "PATCH", "DELETE"]:
        if request.url.path not in ["/api/v1/auth/login", "/api/v1/auth/logout"]:
            csrf_header = request.headers.get("X-CSRF-Token")
            csrf_cookie = request.cookies.get("callers_csrf_token")
            if not csrf_header or not csrf_cookie or csrf_header != csrf_cookie:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="CSRF token validation failed: Missing or invalid X-CSRF-Token header."
                )

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(token)
    if not payload or "sub" not in payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    session_id = payload.get("sid")
    if settings.is_production and not session_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session is no longer valid. Please log in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    token_session = None
    if session_id:
        try:
            parsed_session_id = uuid.UUID(str(session_id))
        except (ValueError, TypeError, AttributeError):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired access token",
                headers={"WWW-Authenticate": "Bearer"},
            ) from None
        token_session = db.query(AuthSession).filter(AuthSession.id == parsed_session_id).first()
        if not token_session or token_session.revoked_at is not None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session is no longer active. Please log in again.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        session_expiry = token_session.absolute_expires_at or token_session.expires_at
        if session_expiry.tzinfo is None:
            session_expiry = session_expiry.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) >= session_expiry:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session is no longer active. Please log in again.",
                headers={"WWW-Authenticate": "Bearer"},
            )

    if "abs_exp" in payload:
        now_ts = datetime.now(timezone.utc).timestamp()
        if now_ts >= payload["abs_exp"]:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session expired: Maximum 4-hour session duration exceeded. Please log in again.",
                headers={"WWW-Authenticate": "Bearer"},
            )

    user_id = payload["sub"]
    # Handle both numeric PKs and string employee codes
    user = None
    if str(user_id).isdigit():
        user = db.query(User).filter(User.id == int(user_id), User.active == True).first()
    if not user:
        user = db.query(User).filter(User.employee_code == str(user_id), User.active == True).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authenticated user not found or deactivated",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if token_session and token_session.user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return user


def get_current_user(
    current_user: User = Depends(get_current_user_any_state),
) -> User:
    """
    Standard dependency for normal application endpoints.
    Enforces that users with mandatory password change requirement cannot access normal application routes
    until they complete the first-login password change.
    """
    if current_user.must_change_password:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Password change required on first login. Access to normal application endpoints is blocked until password is changed.",
            headers={"X-Password-Change-Required": "true"},
        )
    return current_user


class RoleChecker:
    """Dependency for enforcing permitted user roles."""
    def __init__(self, allowed_roles: List[str]):
        self.allowed_roles = allowed_roles

    def __call__(self, current_user: User = Depends(get_current_user)) -> User:
        allowed = list(self.allowed_roles)
        # Assistant Manager shares identical operational and approval permissions with Manager
        if "MANAGER" in allowed and "ASSISTANT_MANAGER" not in allowed:
            allowed.append("ASSISTANT_MANAGER")
        if current_user.role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Required roles: {', '.join(self.allowed_roles)}. Current role: {current_user.role}",
            )
        return current_user
