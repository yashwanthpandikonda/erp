from contextlib import asynccontextmanager
from pathlib import Path
import json
import logging
import time
import uuid

from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy.exc import SQLAlchemyError
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from backend.app.core.config import settings
from backend.app.core.database import engine, SessionLocal
from backend.app.seed.seed_data import seed_database
from backend.app.api.v1.auth import router as auth_router
from backend.app.api.v1.applications import router as applications_router
from backend.app.api.v1.requests import router as requests_router
from backend.app.api.v1.incentives import router as incentives_router
from backend.app.api.v1.teams import router as teams_router
from backend.app.api.v1.users import router as users_router
from backend.app.api.v1.branches import router as branches_router
from backend.app.api.v1.dashboard import router as dashboard_router
from backend.app.api.v1.health import router as health_router
from backend.app.api.v1.targets import router as targets_router
from backend.app.api.v1.colleges import router as colleges_router
from backend.app.api.v1.reports import router as reports_router
from backend.app.api.v1.campus import router as campus_router
from backend.app.api.v1.challenges import router as challenges_router

http_logger = logging.getLogger("callers_erp.http")


def verify_migrations() -> None:
    directory = Path(__file__).resolve().parents[1] / "alembic"
    expected = set(ScriptDirectory(str(directory)).get_heads())
    try:
        with engine.connect() as connection:
            current = set(MigrationContext.configure(connection).get_current_heads())
    except SQLAlchemyError:
        raise RuntimeError("Production startup could not verify database migrations.") from None
    if not expected or current != expected:
        raise RuntimeError("Production startup requires the current Alembic migration heads.")


@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.is_production:
        verify_migrations()
    elif settings.ENABLE_DEMO_SEED:
        with SessionLocal() as db:
            seed_database(db)

    yield


app = FastAPI(
    title="Callers ERP Backend API",
    description="Enterprise Admissions Management & Incentive Governance REST API",
    version="1.0.0",
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None if settings.is_production else "/redoc",
    openapi_url=None if settings.is_production else "/openapi.json",
    lifespan=lifespan,
)


@app.middleware("http")
async def request_observability_and_security_headers(request: Request, call_next):
    request_id = uuid.uuid4().hex
    started = time.perf_counter()
    status_code = 500
    try:
        response = await call_next(request)
        status_code = response.status_code
    except Exception as exc:
        duration_ms = round((time.perf_counter() - started) * 1000, 2)
        http_logger.error(json.dumps({
            "event": "request_failed",
            "request_id": request_id,
            "method": request.method,
            "path": request.url.path,
            "status_code": status_code,
            "duration_ms": duration_ms,
            "exception_type": type(exc).__name__,
        }, separators=(",", ":")))
        raise

    response.headers["X-Request-ID"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if request.url.path.startswith("/api/") or request.url.path in {"/health", "/live"}:
        response.headers["Cache-Control"] = "no-store"
        response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
    if settings.is_production:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"

    duration_ms = round((time.perf_counter() - started) * 1000, 2)
    record = {
        "event": "request_complete",
        "request_id": request_id,
        "method": request.method,
        "path": request.url.path,
        "status_code": status_code,
        "duration_ms": duration_ms,
    }
    if status_code in {401, 403}:
        record["event"] = "authorization_or_authentication_denied"
        http_logger.warning(json.dumps(record, separators=(",", ":")))
    else:
        http_logger.info(json.dumps(record, separators=(",", ":")))
    return response

# CORS Configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register Endpoints
app.include_router(health_router)
app.include_router(health_router, prefix="/api/v1")
app.include_router(auth_router, prefix="/api/v1")
app.include_router(applications_router, prefix="/api/v1")
app.include_router(requests_router, prefix="/api/v1")
app.include_router(incentives_router, prefix="/api/v1")
app.include_router(teams_router, prefix="/api/v1")
app.include_router(users_router, prefix="/api/v1")
app.include_router(branches_router, prefix="/api/v1")
app.include_router(dashboard_router, prefix="/api/v1")
app.include_router(targets_router, prefix="/api/v1")
app.include_router(colleges_router, prefix="/api/v1")
app.include_router(reports_router, prefix="/api/v1")
app.include_router(campus_router, prefix="/api/v1")
app.include_router(challenges_router, prefix="/api/v1")


@app.get("/")
def root():
    payload = {
        "name": "Callers ERP Backend API",
        "status": "online",
        "health": "/health",
        "api_v1": "/api/v1"
    }
    if not settings.is_production:
        payload["docs"] = "/docs"
    return payload


if __name__ == "__main__":
    import uvicorn
    trusted_proxies = settings.trusted_proxy_allowlist
    uvicorn.run(
        "backend.app.main:app",
        host=settings.HOST,
        port=settings.PORT,
        reload=settings.normalized_environment == "development",
        proxy_headers=bool(trusted_proxies),
        forwarded_allow_ips=trusted_proxies,
    )
