import uuid
import ipaddress
import secrets
import hashlib
import hmac
from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status, Request, Response
from sqlalchemy import func, text
from sqlalchemy.orm import Session
from backend.app.core.database import get_db
from backend.app.core.config import settings
from backend.app.core.security import (
    verify_password,
    hash_password,
    validate_password_policy,
    create_access_token,
    create_refresh_token,
    hash_refresh_token,
    decode_access_token,
    REFRESH_TOKEN_EXPIRE_DAYS,
)
from backend.app.models.all_models import User, AuthSession, LoginAttempt, AuditLog, LoginOtpChallenge
from backend.app.schemas.all_schemas import (
    LoginRequest,
    TokenResponse,
    UserProfile,
    RefreshTokenRequest,
    LogoutRequest,
    SessionItemResponse,
    ChangePasswordRequest,
    ChangePasswordResponse,
    VerifyOtpRequest,
    ResendOtpRequest,
    LoginOtpChallengeResponse,
)
from backend.app.api.deps import get_current_user, get_current_user_any_state
from backend.app.services.otp_delivery import OtpDeliveryError, deliver_otp
from backend.app.services.phone_numbers import normalize_indian_mobile

router = APIRouter(prefix="/auth", tags=["Authentication"])

ACCESS_COOKIE_NAME = "callers_access_token"
REFRESH_COOKIE_NAME = "callers_refresh_token"
ABSOLUTE_SESSION_EXPIRE_HOURS = 4


def safe_ip(ip_str: Optional[str]) -> Optional[str]:
    """Ensures IP string is valid for PostgreSQL INET type."""
    if not ip_str:
        return None
    try:
        ipaddress.ip_address(ip_str)
        return ip_str
    except ValueError:
        return "127.0.0.1"


def set_auth_cookies(response: Response, access_token: str, refresh_token: str):
    """Sets secure HttpOnly SameSite cookies for both access and refresh tokens, plus double-submit CSRF cookie."""
    response.set_cookie(
        key=ACCESS_COOKIE_NAME,
        value=access_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.COOKIE_SAMESITE,
        max_age=3600,
        path="/",
    )
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=refresh_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.COOKIE_SAMESITE,
        max_age=REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        path="/",
    )
    # Double-submit CSRF cookie readable by JS for X-CSRF-Token header
    csrf_token = secrets.token_hex(16)
    response.set_cookie(
        key="callers_csrf_token",
        value=csrf_token,
        httponly=False,
        secure=settings.cookie_secure,
        samesite=settings.COOKIE_SAMESITE,
        max_age=3600,
        path="/",
    )


def clear_auth_cookies(response: Response):
    """Deletes access, refresh and csrf cookies upon logout or session revocation."""
    response.delete_cookie(key=ACCESS_COOKIE_NAME, path="/")
    response.delete_cookie(key=REFRESH_COOKIE_NAME, path="/")
    response.delete_cookie(key="callers_csrf_token", path="/")


def create_auth_session(
    db: Session,
    user_id: int,
    expires_at: datetime,
    now: datetime,
    client_ip: Optional[str],
    user_agent: Optional[str],
    raw_refresh_token: str,
    created_at: Optional[datetime] = None,
) -> AuthSession:
    session = AuthSession(
        id=uuid.uuid4(),
        user_id=user_id,
        refresh_token_hash=hash_refresh_token(raw_refresh_token),
        expires_at=expires_at,
        absolute_expires_at=expires_at,
        created_at=created_at or now,
        last_used_at=now,
        ip_address=safe_ip(client_ip),
        user_agent=user_agent,
    )
    db.add(session)
    db.flush()
    return session


def session_token_claims(user: User, session: AuthSession) -> dict:
    absolute_expiry = session.absolute_expires_at or session.expires_at
    if absolute_expiry.tzinfo is None:
        absolute_expiry = absolute_expiry.replace(tzinfo=timezone.utc)
    return {
        "role": user.role_code,
        "branch_id": user.branch_id,
        "abs_exp": int(absolute_expiry.timestamp()),
        "sid": str(session.id),
    }


def to_user_profile(user: User) -> UserProfile:
    must_change = bool(user.must_change_password)
    return UserProfile(
        id=str(user.id),
        name=user.name,
        phone=user.phone,
        email=user.email,
        role=user.role,
        branchId=user.branch_id or "ALL",
        branchName=user.branch_name or "All Branches (Enterprise HQ)",
        teamId=user.team_id,
        teamName=user.team_name,
        tlId=user.tl_id,
        managerId=user.manager_id,
        branchAdminId=user.branch_admin_id,
        authorizedTeamIds=user.authorized_team_ids or [],
        avatar=user.avatar,
        designation=user.designation or user.role,
        active=user.is_active,
        mustChangePassword=must_change,
        must_change_password=must_change,
        employee_id=user.employee_code,
        createdAt=user.created_at.isoformat() if user.created_at else None,
    )


OTP_WINDOW = timedelta(minutes=15)
OTP_COOLDOWN = timedelta(seconds=30)
OTP_TTL = timedelta(minutes=5)
MAX_OTP_ATTEMPTS = 5
MAX_OTP_ISSUES_PER_USER = 5
MAX_OTP_ISSUES_PER_IP = 30
DUMMY_PASSWORD_HASH = hash_password(secrets.token_urlsafe(32))


def otp_digest(code: str, salt: str, challenge_id: str) -> str:
    key = settings.OTP_HASH_KEY.get_secret_value() if settings.OTP_HASH_KEY else settings.jwt_secret
    return hmac.new(key.encode(), f"{challenge_id}:{salt}:{code}".encode(), hashlib.sha256).hexdigest()


def lock_otp(db: Session, scope: str) -> None:
    db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:scope, 0))"), {"scope": scope})


def load_otp(db: Session, challenge_id: str) -> LoginOtpChallenge:
    challenge = db.query(LoginOtpChallenge).filter_by(challenge_id=challenge_id).first()
    if not challenge:
        raise HTTPException(status_code=401, detail="Invalid or expired OTP challenge. Please log in again.")
    lock_otp(db, f"otp-user:{challenge.user_id}")
    db.refresh(challenge)
    if challenge.is_used:
        raise HTTPException(status_code=401, detail="Invalid or expired OTP challenge. Please log in again.")
    return challenge


def issue_otp(db: Session, user: User, client_ip: str | None) -> dict:
    lock_otp(db, f"otp-user:{user.id}")
    if client_ip:
        lock_otp(db, f"otp-ip:{client_ip}")
    db.refresh(user)
    if not user.active:
        raise HTTPException(status_code=401, detail="Mobile number or password is incorrect.")

    now = datetime.now(timezone.utc)
    recent = db.query(LoginOtpChallenge).filter(LoginOtpChallenge.created_at >= now - OTP_WINDOW)
    account = recent.filter(LoginOtpChallenge.user_id == user.id)
    if not settings.is_test and (
        account.count() >= MAX_OTP_ISSUES_PER_USER
        or (client_ip and recent.filter(LoginOtpChallenge.client_ip == client_ip).count() >= MAX_OTP_ISSUES_PER_IP)
    ):
        raise HTTPException(status_code=429, detail="Too many verification requests. Please try again later.")

    code = f"{secrets.randbelow(900000) + 100000}"
    salt = secrets.token_hex(16)
    challenge_id = uuid.uuid4().hex
    challenge = LoginOtpChallenge(
        challenge_id=challenge_id,
        user_id=user.id,
        phone=user.phone,
        client_ip=client_ip,
        otp_hash=otp_digest(code, salt, challenge_id),
        salt=salt,
        expires_at=now + OTP_TTL,
        attempts=0,
        is_used=False,
        created_at=now,
    )
    db.add(challenge)
    db.flush()
    try:
        message = deliver_otp(user.phone, code)
    except OtpDeliveryError:
        # Count the submission for throttling while preserving an earlier
        # usable challenge. The failed submission cannot create a session.
        challenge.is_used = True
        db.commit()
        raise HTTPException(status_code=503, detail="Verification delivery is unavailable. Please try again later.") from None

    db.query(LoginOtpChallenge).filter(
        LoginOtpChallenge.user_id == user.id,
        LoginOtpChallenge.id != challenge.id,
        LoginOtpChallenge.is_used.is_(False),
    ).update({LoginOtpChallenge.is_used: True}, synchronize_session=False)
    db.commit()
    return {
        "challenge_id": challenge_id,
        "masked_phone": f"+91 ******{user.phone[-4:]}",
        "dev_otp": code if settings.allow_dev_otp and settings.OTP_DELIVERY != "twilio" else None,
        "message": message,
    }


@router.post("/login", response_model=TokenResponse)
def login(req: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    """
    Validates credentials and begins an OTP challenge without creating a session.
    """
    client_ip = request.client.host if request.client else "127.0.0.1"
    now = datetime.now(timezone.utc)

    query_str = req.phone_or_email.strip()
    is_email = "@" in query_str
    if not is_email:
        try:
            clean_phone = normalize_indian_mobile(query_str)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Mobile number must be a valid 10-digit Indian number starting with 6, 7, 8, or 9.",
            ) from None
    else:
        clean_phone = ""

    # Rate limiting via login_attempts table
    phone_for_check = query_str.lower() if is_email else (clean_phone or query_str)
    cutoff = now - timedelta(minutes=15)
    failed_count = db.query(LoginAttempt).filter(
        LoginAttempt.phone == phone_for_check,
        LoginAttempt.succeeded == False,
        LoginAttempt.attempted_at >= cutoff,
    ).count()

    if failed_count >= 5:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many attempts. Try again in 15 minutes.",
        )

    if is_email:
        user = db.query(User).filter(User.email == phone_for_check).first()
    else:
        user = db.query(User).filter(User.phone == phone_for_check).first()

    password_matches = verify_password(req.password, user.password_hash if user else DUMMY_PASSWORD_HASH)
    if not user or not user.active or not password_matches:
        db.add(LoginAttempt(
            phone=phone_for_check,
            ip_address=safe_ip(client_ip),
            succeeded=False,
            attempted_at=now,
        ))
        db.commit()
        if user and not user.active and password_matches:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Account is inactive or deactivated. Contact your administrator.",
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Mobile number or password is incorrect.",
        )

    return TokenResponse(requires_otp=True, **issue_otp(db, user, safe_ip(client_ip)))


@router.post("/verify-otp", response_model=TokenResponse)
def verify_otp(
    req: VerifyOtpRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """
    Verifies 6-digit SMS OTP challenge, issues session cookies, and authenticates the user.
    """
    now = datetime.now(timezone.utc)
    client_ip = request.client.host if request.client else "127.0.0.1"

    challenge = load_otp(db, req.challenge_id)
    now = datetime.now(timezone.utc)

    if challenge.expires_at < now:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="OTP code has expired (valid for 5 minutes). Please request a new OTP."
        )

    account_attempts = db.query(func.coalesce(func.sum(LoginOtpChallenge.attempts), 0)).filter(
        LoginOtpChallenge.user_id == challenge.user_id,
        LoginOtpChallenge.created_at >= now - OTP_WINDOW,
    ).scalar()
    if challenge.attempts >= MAX_OTP_ATTEMPTS or (not settings.is_test and account_attempts >= MAX_OTP_ATTEMPTS):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many incorrect attempts. Please request a new OTP."
        )

    challenge.attempts += 1

    computed_hash = otp_digest(req.otp.strip(), challenge.salt, challenge.challenge_id)
    if not hmac.compare_digest(computed_hash, challenge.otp_hash):
        db.commit()
        effective_attempts = challenge.attempts if settings.is_test else account_attempts
        remaining = max(0, MAX_OTP_ATTEMPTS - effective_attempts - 1)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Incorrect verification code. {remaining} attempt(s) remaining." if remaining > 0 else "Too many incorrect attempts. Please request a new OTP."
        )

    challenge.is_used = True
    user = db.query(User).filter(User.id == challenge.user_id, User.active == True).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account inactive or not found."
        )

    # Record login success
    db.add(LoginAttempt(
        phone=user.phone,
        ip_address=safe_ip(client_ip),
        succeeded=True,
        attempted_at=now,
    ))

    # Audit log
    audit = AuditLog(
        entity_type="USER",
        entity_id=str(user.id),
        action="LOGIN_2FA_SUCCESS",
        actor_user_id=user.id,
        actor_role=user.role_code,
        branch_id=user.home_branch_id,
        occurred_at=now,
        after_values={"ip_address": safe_ip(client_ip), "auth_method": "SMS_OTP_2FA"},
        ip_address=safe_ip(client_ip),
    )
    db.add(audit)

    abs_expiry = now + timedelta(hours=ABSOLUTE_SESSION_EXPIRE_HOURS)
    raw_refresh = create_refresh_token()
    user_agent = request.headers.get("user-agent")
    session = create_auth_session(
        db,
        user.id,
        abs_expiry,
        now,
        client_ip,
        user_agent,
        raw_refresh,
    )
    access_token = create_access_token(
        subject=str(user.id),
        extra_claims=session_token_claims(user, session),
    )
    db.commit()

    set_auth_cookies(response, access_token, raw_refresh)

    return TokenResponse(
        access_token=None,
        token_type="cookie",
        refresh_token=None,
        expires_in=3600,
        user=to_user_profile(user),
        requires_otp=False,
    )


@router.post("/resend-otp")
def resend_otp(req: ResendOtpRequest, request: Request, db: Session = Depends(get_db)):
    challenge = load_otp(db, req.challenge_id)
    user = db.query(User).filter(User.id == challenge.user_id, User.active.is_(True)).first()
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired OTP challenge. Please log in again.")
    now = datetime.now(timezone.utc)
    if challenge.created_at and (now - challenge.created_at) < OTP_COOLDOWN:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Please wait 30 seconds before requesting a new code."
        )
    client_ip = safe_ip(request.client.host) if request.client else None
    return {"success": True, **issue_otp(db, user, client_ip)}


@router.post("/refresh", response_model=TokenResponse)
def refresh_token(
    req: Optional[RefreshTokenRequest] = None,
    request: Request = None,
    response: Response = None,
    db: Session = Depends(get_db),
):
    """Refreshes an access token using a valid refresh token from cookie or request body."""
    raw_token = None
    if req and req.refresh_token:
        raw_token = req.refresh_token
    elif request:
        raw_token = request.cookies.get(REFRESH_COOKIE_NAME)

    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token required.",
        )

    incoming_hash = hash_refresh_token(raw_token)
    now = datetime.now(timezone.utc)

    session = db.query(AuthSession).filter(
        AuthSession.refresh_token_hash == incoming_hash,
    ).with_for_update().first()

    if session and session.revoked_at is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token reuse detected: session has already been revoked or rotated.",
        )

    if not session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or invalid. Please log in again.",
        )

    # Enforce strict 4-hour absolute session expiration
    session_abs_exp = getattr(session, "absolute_expires_at", None)
    if session_abs_exp:
        if session_abs_exp.tzinfo is None:
            session_abs_exp = session_abs_exp.replace(tzinfo=timezone.utc)
    else:
        c_at = session.created_at
        if c_at.tzinfo is None:
            c_at = c_at.replace(tzinfo=timezone.utc)
        session_abs_exp = c_at + timedelta(hours=ABSOLUTE_SESSION_EXPIRE_HOURS)

    expires_at = session.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)

    if now >= session_abs_exp or expires_at < now:
        session.revoked_at = now
        db.commit()
        if response:
            clear_auth_cookies(response)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired: Maximum 4-hour session duration exceeded. Please log in again.",
        )

    user = db.query(User).filter(User.id == session.user_id, User.active == True).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Associated user is inactive or not found.",
        )

    # Rotate refresh token: revoke old session row, create new session row
    # Refresh tokens CANNOT extend the original 4-hour limit
    session.revoked_at = now
    session.last_used_at = now

    new_raw_refresh = create_refresh_token()
    client_ip = request.client.host if request and request.client else "127.0.0.1"
    user_agent = request.headers.get("user-agent") if request else None

    new_session = create_auth_session(
        db,
        user.id,
        session_abs_exp,
        now,
        client_ip,
        user_agent or session.user_agent,
        new_raw_refresh,
        created_at=session.created_at,
    )
    new_access_token = create_access_token(
        subject=str(user.id),
        extra_claims=session_token_claims(user, new_session),
    )
    db.commit()

    if response:
        set_auth_cookies(response, new_access_token, new_raw_refresh)

    return TokenResponse(
        access_token=None,
        token_type="cookie",
        refresh_token=None,
        expires_in=3600,
        user=to_user_profile(user),
    )


@router.post("/logout")
def logout(
    req: Optional[LogoutRequest] = None,
    request: Request = None,
    response: Response = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user_any_state),
):
    """Revokes the current session and clears authentication cookies."""
    raw_token = None
    if req and req.refresh_token:
        raw_token = req.refresh_token
    elif request:
        raw_token = request.cookies.get(REFRESH_COOKIE_NAME)

    if raw_token:
        h = hash_refresh_token(raw_token)
        db.query(AuthSession).filter(
            AuthSession.user_id == current_user.id,
            AuthSession.refresh_token_hash == h,
        ).update({"revoked_at": datetime.now(timezone.utc)})

    # Revoke the exact session represented by the authenticated access cookie
    # even when the refresh cookie was omitted or already cleared client-side.
    access_token = request.cookies.get(ACCESS_COOKIE_NAME) if request else None
    access_payload = decode_access_token(access_token) if access_token else None
    session_id = access_payload.get("sid") if access_payload else None
    if session_id:
        try:
            parsed_session_id = uuid.UUID(str(session_id))
        except (ValueError, TypeError, AttributeError):
            parsed_session_id = None
        if parsed_session_id:
            db.query(AuthSession).filter(
                AuthSession.id == parsed_session_id,
                AuthSession.user_id == current_user.id,
                AuthSession.revoked_at.is_(None),
            ).update({"revoked_at": datetime.now(timezone.utc)})

    if raw_token or session_id:
        db.commit()

    if response:
        clear_auth_cookies(response)

    return {"success": True, "message": "Successfully logged out."}


@router.get("/sessions", response_model=list[SessionItemResponse])
def get_user_sessions(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lists all active login sessions for the authenticated user."""
    now = datetime.now(timezone.utc)
    sessions = db.query(AuthSession).filter(
        AuthSession.user_id == current_user.id,
        AuthSession.revoked_at.is_(None),
        AuthSession.expires_at > now,
    ).order_by(AuthSession.last_used_at.desc()).all()

    return [
        SessionItemResponse(
            id=str(s.id),
            created_at=s.created_at.isoformat() if s.created_at else "",
            expires_at=s.expires_at.isoformat() if s.expires_at else "",
            last_used_at=s.last_used_at.isoformat() if s.last_used_at else None,
            is_active=(s.revoked_at is None and s.expires_at > now),
            ip_address=str(s.ip_address) if s.ip_address else "127.0.0.1",
            user_agent=s.user_agent or "Unknown Browser",
        )
        for s in sessions
    ]


@router.post("/sessions/revoke-all")
def revoke_all_sessions(
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Revokes all active sessions for the user and clears cookies."""
    now = datetime.now(timezone.utc)
    db.query(AuthSession).filter(
        AuthSession.user_id == current_user.id,
        AuthSession.revoked_at.is_(None),
    ).update({"revoked_at": now})
    db.commit()

    clear_auth_cookies(response)
    return {"success": True, "message": "All sessions revoked."}


@router.get("/me", response_model=UserProfile)
def get_me(current_user: User = Depends(get_current_user_any_state)):
    """Returns the authenticated user's profile."""
    return to_user_profile(current_user)


@router.post("/change-password", response_model=ChangePasswordResponse)
def change_password(
    req: ChangePasswordRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user_any_state),
):
    """
    Changes the user's password.
    Enforces strong password policy and Argon2id hashing.
    Clears must_change_password restriction.
    Audited in PostgreSQL audit_logs table.
    """
    curr_pw = req.current_password or req.old_password or ""
    if not verify_password(curr_pw, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )

    try:
        validate_password_policy(req.new_password)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )

    if verify_password(req.new_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password cannot be the same as the current password.",
        )

    now = datetime.now(timezone.utc)
    current_user.password_hash = hash_password(req.new_password)
    current_user.must_change_password = False
    current_user.updated_at = now

    # Audit the password change in immutable audit_logs table
    audit = AuditLog(
        actor_user_id=current_user.id,
        actor_role=current_user.role_code,
        branch_id=current_user.home_branch_id,
        action="PASSWORD_CHANGED",
        entity_type="USER",
        entity_id=str(current_user.id),
        before_values={"must_change_password": True},
        after_values={"must_change_password": False},
        occurred_at=now,
    )
    db.add(audit)
    db.query(AuthSession).filter(
        AuthSession.user_id == current_user.id,
        AuthSession.revoked_at.is_(None),
    ).update({"revoked_at": now})

    absolute_expiry = now + timedelta(hours=ABSOLUTE_SESSION_EXPIRE_HOURS)
    raw_refresh = create_refresh_token()
    client_ip = request.client.host if request.client else None
    session = create_auth_session(
        db,
        current_user.id,
        absolute_expiry,
        now,
        client_ip,
        request.headers.get("user-agent"),
        raw_refresh,
    )
    access_token = create_access_token(
        subject=str(current_user.id),
        extra_claims=session_token_claims(current_user, session),
    )

    # Clear failed login attempts and persist the replacement session atomically.
    db.query(LoginAttempt).filter(LoginAttempt.phone == current_user.phone).delete()
    db.commit()
    set_auth_cookies(response, access_token, raw_refresh)

    return ChangePasswordResponse(
        status="success",
        success=True,
        message="Password successfully updated. Mandatory password change restriction cleared.",
        must_change_password=False,
        user=to_user_profile(current_user),
    )


@router.get("/users", response_model=list[UserProfile])
def list_users(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Returns employees only within the shared role-aware directory scope."""
    # Reuse the canonical directory policy rather than maintaining a second,
    # company-wide user enumeration route under the authentication API.
    from backend.app.api.v1.users import list_employees

    return list_employees(db=db, current_user=current_user)
