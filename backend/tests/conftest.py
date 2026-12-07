import os
# Require a new uniquely named disposable database for every full-suite run.
import psycopg2
import pytest
from backend.qa_database_guard import (
    QA_ENVIRONMENT_ERROR,
    validate_qa_environment,
    verify_live_connection,
)

test_database_url = os.getenv("TEST_DATABASE_URL", "")
expected_database = os.getenv("ERP_REMEDIATION_PG_DATABASE", "")
environment_guard_failures = validate_qa_environment(os.environ)
if environment_guard_failures:
    raise pytest.UsageError(
        f"{QA_ENVIRONMENT_ERROR} Failed checks: {', '.join(environment_guard_failures)}."
    )


def verify_test_database_identity(check_migration_head: bool = True) -> None:
    """Check the pinned cluster immediately before tests that may write data."""
    try:
        psycopg_url = test_database_url.replace("postgresql+psycopg2://", "postgresql://", 1)
        with psycopg2.connect(psycopg_url, connect_timeout=3) as connection:
            verify_live_connection(connection, expected_database)
            with connection.cursor() as cursor:
                if check_migration_head:
                    cursor.execute("SELECT version_num FROM alembic_version")
                    migration_heads = sorted(row[0] for row in cursor.fetchall())
                else:
                    migration_heads = []
        if check_migration_head and migration_heads != ["a7c4d9e2f611"]:
            raise ValueError("Alembic head mismatch")
    except Exception as exc:
        # Keep diagnostics specific without echoing libpq text or connection
        # metadata that may contain credential-bearing details.
        if isinstance(exc, ValueError):
            safe_detail = str(exc)
        elif isinstance(exc, psycopg2.Error):
            primary = getattr(getattr(exc, "diag", None), "message_primary", None)
            if primary and len(primary) <= 160:
                safe_detail = f"PostgreSQL verification query failed (SQLSTATE={exc.pgcode or 'unavailable'}): {primary}"
            else:
                safe_detail = f"PostgreSQL verification query failed (SQLSTATE={exc.pgcode or 'unavailable'})."
        else:
            safe_detail = f"Verification raised {type(exc).__name__}."
        raise pytest.UsageError(
            "The exact disposable PostgreSQL 16.16 QA identity, SCRAM rules, or Alembic head could not be verified. "
            + safe_detail
        ) from None


try:
    verify_test_database_identity(check_migration_head=True)
except pytest.UsageError:
    raise

os.environ["DATABASE_URL"] = test_database_url
os.environ["ENVIRONMENT"] = "test"
os.environ["ERP_REMEDIATION_PG_VERIFIED"] = "true"

from sqlalchemy import text
from backend.app.core.config import settings
settings.ENVIRONMENT = "test"
settings.ENABLE_DEV_OTP_EXPOSURE = True
from backend.app.core.database import SessionLocal
from backend.app.seed.seed_data import seed_database
from backend.app.models.all_models import User, Team, TeamLeadership, TeamMembership, AdminTeamAccess


@pytest.fixture(autouse=True)
def verify_qa_identity_before_each_test():
    """Refuse each test if it no longer targets the pinned migrated QA database."""
    verify_test_database_identity(check_migration_head=True)


def sync_all_sequences(db):
    """Synchronizes all PostgreSQL sequence values to max(id) so auto-increment never collides."""
    tables = [
        ("requests", "id"),
        ("applications", "id"),
        ("students", "id"),
        ("request_decisions", "id"),
        ("stage_events", "id"),
        ("incentive_ledger", "id"),
        ("users", "id"),
        ("teams", "id"),
        ("colleges", "id"),
        ("workflow_versions", "id"),
        ("workflow_stages", "id"),
        ("branch_incentive_rates", "id"),
        ("incentive_caps", "id"),
        ("audit_logs", "id"),
        ("notifications", "id"),
    ]
    for table, col in tables:
        try:
            db.execute(text(f"SELECT setval(pg_get_serial_sequence('{table}', '{col}'), GREATEST(COALESCE(MAX({col}), 1), 100), true) FROM {table};"))
            db.commit()
        except Exception:
            db.rollback()


def setup_org_structure(db):
    from backend.app.core.security import hash_password
    from backend.app.models.all_models import Branch, AdminTeamAccess
    import datetime
    now = datetime.datetime.now(datetime.timezone.utc)
    raja = db.query(User).filter(User.phone == "7009100026").first()
    b1 = db.query(Branch).filter(Branch.id == 1).first()
    b2 = db.query(Branch).filter(Branch.id == 2).first()
    if not b2:
        b2 = Branch(code="BZA", name="Vijayawada", city="Vijayawada", state="Andhra Pradesh")
        db.add(b2)
        db.flush()

    t1 = db.query(Team).filter(Team.branch_id == b1.id).first() if b1 else None
    t2 = db.query(Team).filter(Team.branch_id == b2.id, Team.name == "BZA Core Team").first() if b2 else None
    if b2 and not t2:
        t2 = Team(name="BZA Core Team", branch_id=b2.id, active=True, created_by=raja.id if raja else 1)
        db.add(t2)
        db.flush()

    priya = db.query(User).filter(User.phone == "7009100027").first()
    if priya and t1:
        access = db.query(AdminTeamAccess).filter(
            AdminTeamAccess.admin_user_id == priya.id,
            AdminTeamAccess.team_id == t1.id,
            AdminTeamAccess.revoked_at.is_(None)
        ).first()
        if not access:
            db.add(AdminTeamAccess(admin_user_id=priya.id, team_id=t1.id, granted_by=raja.id if raja else 1, granted_at=now))

    madhu = db.query(User).filter(User.phone == "7009100029").first()
    if madhu and t1:
        lead = db.query(TeamLeadership).filter(
            TeamLeadership.user_id == madhu.id,
            TeamLeadership.team_id == t1.id,
            TeamLeadership.leadership_role == "MANAGER",
            TeamLeadership.ended_at.is_(None)
        ).first()
        if not lead:
            db.query(TeamLeadership).filter(
                TeamLeadership.team_id == t1.id,
                TeamLeadership.leadership_role == "MANAGER",
                TeamLeadership.ended_at.is_(None)
            ).update({"ended_at": now})
            db.flush()
            db.add(TeamLeadership(team_id=t1.id, user_id=madhu.id, leadership_role="MANAGER", started_at=now, assigned_by=raja.id if raja else 1))

    anusha = db.query(User).filter(User.phone == "7009100033").first()
    if anusha and t1:
        tl_lead = db.query(TeamLeadership).filter(
            TeamLeadership.user_id == anusha.id,
            TeamLeadership.team_id == t1.id,
            TeamLeadership.leadership_role == "TEAM_LEADER",
            TeamLeadership.ended_at.is_(None)
        ).first()
        if not tl_lead:
            db.query(TeamLeadership).filter(
                TeamLeadership.user_id == anusha.id,
                TeamLeadership.ended_at.is_(None)
            ).update({"ended_at": now})
            db.query(TeamLeadership).filter(
                TeamLeadership.team_id == t1.id,
                TeamLeadership.leadership_role == "TEAM_LEADER",
                TeamLeadership.ended_at.is_(None)
            ).update({"ended_at": now})
            db.flush()
            db.add(TeamLeadership(team_id=t1.id, user_id=anusha.id, leadership_role="TEAM_LEADER", started_at=now, assigned_by=raja.id if raja else 1))

    anil = db.query(User).filter(User.phone == "7009100035").first()
    if anil and t1:
        db.query(TeamMembership).filter(
            TeamMembership.user_id == anil.id,
            TeamMembership.ended_at.is_(None)
        ).update({"ended_at": now})
        db.add(TeamMembership(team_id=t1.id, user_id=anil.id, started_at=now, assigned_by=raja.id if raja else 1))

    suresh = db.query(User).filter(User.phone == "7009100043").first()
    if not suresh:
        suresh = User(
            employee_code="EMP-MGR-002",
            full_name="QA Person 095",
            phone="7009100043",
            email="qa-contact-082@example.invalid",
            password_hash=hash_password("Password@2026"),
            role_code="MANAGER",
            home_branch_id=b1.id,
            active=True,
            must_change_password=False
        )
        db.add(suresh)
        db.flush()

    if t2:
        suresh_lead = db.query(TeamLeadership).filter(
            TeamLeadership.user_id == suresh.id,
            TeamLeadership.team_id == t2.id,
            TeamLeadership.leadership_role == "MANAGER",
            TeamLeadership.ended_at.is_(None)
        ).first()
        if not suresh_lead:
            db.query(TeamLeadership).filter(
                TeamLeadership.team_id == t2.id,
                TeamLeadership.leadership_role == "MANAGER",
                TeamLeadership.ended_at.is_(None)
            ).update({"ended_at": now})
            db.add(TeamLeadership(team_id=t2.id, user_id=suresh.id, leadership_role="MANAGER", started_at=now, assigned_by=raja.id if raja else 1))

    shiva = db.query(User).filter(User.phone == "7009100036").first()
    if shiva and t2:
        shiva_lead = db.query(TeamLeadership).filter(
            TeamLeadership.user_id == shiva.id,
            TeamLeadership.team_id == t2.id,
            TeamLeadership.leadership_role == "TEAM_LEADER",
            TeamLeadership.ended_at.is_(None)
        ).first()
        if not shiva_lead:
            db.query(TeamLeadership).filter(
                TeamLeadership.user_id == shiva.id,
                TeamLeadership.ended_at.is_(None)
            ).update({"ended_at": now})
            db.query(TeamLeadership).filter(
                TeamLeadership.team_id == t2.id,
                TeamLeadership.leadership_role == "TEAM_LEADER",
                TeamLeadership.ended_at.is_(None)
            ).update({"ended_at": now})
            db.add(TeamLeadership(team_id=t2.id, user_id=shiva.id, leadership_role="TEAM_LEADER", started_at=now, assigned_by=raja.id if raja else 1))

    madan = db.query(User).filter(User.phone == "7009100064").first()
    if not madan and b2:
        madan = User(
            employee_code="EMP-BA-002",
            full_name="QA Person 038",
            phone="7009100064",
            email="qa-contact-038@example.invalid",
            password_hash=hash_password("Password@2026"),
            role_code="BRANCH_ADMIN",
            home_branch_id=b1.id if b1 else b2.id,
            active=True,
            must_change_password=False
        )
        db.add(madan)
        db.flush()

    t3 = db.query(Team).filter(Team.name == "HYD Madan Special Admissions Team").first()
    if priya and t3:
        db.query(AdminTeamAccess).filter(
            AdminTeamAccess.admin_user_id == priya.id,
            AdminTeamAccess.team_id == t3.id
        ).delete(synchronize_session=False)
    if madan and t1:
        db.query(AdminTeamAccess).filter(
            AdminTeamAccess.admin_user_id == madan.id,
            AdminTeamAccess.team_id == t1.id
        ).delete(synchronize_session=False)
    db.commit()


def reset_canonical_team_leaders(db):
    """Restores canonical baseline team leadership for test suite repeatability."""
    test_teams = db.query(Team).filter(
        (Team.name.like("Concurrent Unit%")) |
        (Team.name.like("HYD Alpha Unit%")) |
        (Team.name.like("Duplicate Team%"))
    ).all()
    test_team_ids = [t.id for t in test_teams]
    if test_team_ids:
        db.query(TeamLeadership).filter(TeamLeadership.team_id.in_(test_team_ids)).delete(synchronize_session=False)
        db.query(AdminTeamAccess).filter(AdminTeamAccess.team_id.in_(test_team_ids)).delete(synchronize_session=False)
        db.query(TeamMembership).filter(TeamMembership.team_id.in_(test_team_ids)).delete(synchronize_session=False)
        db.query(Team).filter(Team.id.in_(test_team_ids)).delete(synchronize_session=False)
    db.commit()


@pytest.fixture(scope="session", autouse=True)
def initialize_test_database():
    """Seed only a previously migrated, explicitly verified disposable test database."""
    db = SessionLocal()
    seed_database(db)
    setup_org_structure(db)
    reset_canonical_team_leaders(db)
    sync_all_sequences(db)
    db.close()
    yield

@pytest.fixture
def db_session():
    """Provides a fresh transactional database session for tests."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
