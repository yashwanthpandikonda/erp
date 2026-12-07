"""Regression coverage for PAR-0195; PostgreSQL test is opt-in and target-guarded."""

import os
import ntpath
import posixpath
import uuid
from pathlib import Path
from urllib.parse import urlsplit

import pytest
from sqlalchemy import create_engine, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.models.all_models import Branch, Role, Student, StudentMatchReview, User


def test_student_match_review_orm_instance_declares_open_default():
    review = StudentMatchReview(
        student_id=1,
        matched_student_id=2,
        match_reason="PAR0195_UNIT_ONLY",
    )
    assert "status" not in review.__dict__
    assert StudentMatchReview.__table__.c.status.default.arg == "OPEN"



def test_student_match_review_orm_flush_applies_open_default_in_sqlite_unit():
    """Exercise SQLAlchemy's client default only; this is not PostgreSQL verification."""
    engine = create_engine("sqlite+pysqlite:///:memory:")
    connection = engine.connect()
    transaction = connection.begin()
    session = None
    try:
        connection.exec_driver_sql("PRAGMA foreign_keys=ON")
        connection.exec_driver_sql("CREATE TABLE users (id INTEGER PRIMARY KEY)")
        connection.exec_driver_sql("CREATE TABLE students (id INTEGER PRIMARY KEY)")
        connection.exec_driver_sql("INSERT INTO users (id) VALUES (1)")
        connection.exec_driver_sql("INSERT INTO students (id) VALUES (1), (2)")
        StudentMatchReview.__table__.create(connection)

        session = Session(bind=connection)
        review = StudentMatchReview(
            id=1,
            student_id=1,
            matched_student_id=2,
            match_reason="PAR0195_SQLITE_UNIT",
        )
        session.add(review)
        session.flush()
        assert review.status == "OPEN"
        assert session.execute(
            select(StudentMatchReview.status).where(StudentMatchReview.id == 1)
        ).scalar_one() == "OPEN"
    finally:
        if session is not None:
            session.close()
        if transaction.is_active:
            transaction.rollback()
        connection.close()
        engine.dispose()

def test_postgresql_insert_uses_open_and_rejects_pending():
    """Run only with an explicitly identified disposable loopback PostgreSQL target."""
    database_url = os.getenv("TEST_DATABASE_URL", "")
    expected_data_directory = os.getenv("ERP_REMEDIATION_PG_DATA", "")
    expected_system_identifier = os.getenv("ERP_REMEDIATION_PG_SYSTEM_ID", "")
    expected_port_raw = os.getenv("ERP_REMEDIATION_PG_PORT", "")
    expected_database = os.getenv("ERP_REMEDIATION_PG_DATABASE", "")
    if not database_url or not expected_data_directory or not expected_system_identifier or not expected_port_raw or not expected_database:
        pytest.skip("BLOCKED: explicit isolated PostgreSQL test target is not configured")

    target = urlsplit(database_url)
    try:
        expected_port = int(expected_port_raw)
    except ValueError:
        pytest.fail("Refusing PostgreSQL test target without a valid declared port")
    if not (
        target.scheme in ("postgresql", "postgresql+psycopg2")
        and target.hostname == "127.0.0.1"
        and target.port == expected_port
        and target.port != 5432
        and target.path == f"/{expected_database}"
        and expected_database.startswith("callers_erp_test_")
        and not target.query
        and not target.fragment
        and (Path(expected_data_directory).is_absolute() or posixpath.isabs(expected_data_directory))
    ):
        pytest.fail("Refusing PostgreSQL test target outside the explicitly declared disposable database")

    engine = create_engine(database_url, pool_pre_ping=True, connect_args={"connect_timeout": 3})
    connection = None
    transaction = None
    session = None
    try:
        connection = engine.connect()
        identity = connection.execute(text(
            "SELECT current_database(), inet_server_port(), current_setting('data_directory'), (SELECT system_identifier::text FROM pg_control_system())"
        )).one()
        if identity[0] != expected_database or identity[1] != expected_port:
            pytest.fail("PostgreSQL identity does not match the disposable test database")
        if ntpath.isabs(identity[2]) or (len(identity[2]) > 2 and identity[2][1:3] == ":/"):
            actual_data_directory = ntpath.normcase(ntpath.normpath(identity[2]))
            declared_data_directory = ntpath.normcase(ntpath.normpath(expected_data_directory))
        else:
            actual_data_directory = posixpath.normpath(identity[2].replace("\\", "/"))
            declared_data_directory = posixpath.normpath(expected_data_directory.replace("\\", "/"))
        if actual_data_directory != declared_data_directory:
            pytest.fail("PostgreSQL data directory does not match the declared isolated directory")
        if identity[3] != expected_system_identifier:
            pytest.fail("PostgreSQL system identifier does not match the declared isolated cluster")

        # SQLAlchemy autobegins a transaction for the identity SELECT.
        connection.rollback()
        transaction = connection.begin()
        session = Session(bind=connection)
        role = session.execute(select(Role).where(Role.code == "CALLER")).scalar_one_or_none()
        if role is None:
            rank = session.execute(select(func.max(Role.rank))).scalar_one() or 0
            session.add(Role(code="CALLER", name="Synthetic PAR-0195 Caller", rank=rank + 1))
            session.flush()

        token = uuid.uuid4().hex
        branch = Branch(code="SYN", name="Synthetic PAR-0195 Branch", city="Synthetic City", state="Synthetic State")
        session.add(branch)
        session.flush()
        user = User(
            employee_code=f"PAR0195-{token}",
            full_name="Synthetic PAR-0195 User",
            phone=str(9_000_000_000 + int(token[:8], 16) % 1_000_000_000),
            password_hash="TEST-ONLY-NONCREDENTIAL",
            role_code="CALLER",
            home_branch_id=branch.id,
        )
        session.add(user)
        session.flush()

        students = []
        for suffix in range(4):
            student = Student(
                student_no=f"PAR0195-{token}-{suffix}",
                full_name=f"Synthetic PAR-0195 Student {suffix}",
                phone=str(6_000_000_000 + (int(token[:8], 16) % 3_999_999_996) + suffix),
                created_by=user.id,
            )
            session.add(student)
            session.flush()
            students.append(student)

        valid_review = StudentMatchReview(
            student_id=students[0].id,
            matched_student_id=students[1].id,
            match_reason="PAR0195_SYNTHETIC_VALID",
        )
        session.add(valid_review)
        session.flush()
        assert valid_review.status == "OPEN"
        stored_status = session.execute(
            select(StudentMatchReview.status).where(StudentMatchReview.id == valid_review.id)
        ).scalar_one()
        assert stored_status == "OPEN"

        invalid_review = StudentMatchReview(
            student_id=students[2].id,
            matched_student_id=students[3].id,
            match_reason="PAR0195_SYNTHETIC_INVALID",
            status="PENDING",
        )
        session.add(invalid_review)
        with pytest.raises(IntegrityError) as exc_info:
            session.flush()
        sqlstate = getattr(exc_info.value.orig, "sqlstate", None) or getattr(exc_info.value.orig, "pgcode", None)
        assert sqlstate == "23514", "Expected PostgreSQL CHECK constraint violation"
    finally:
        if session is not None:
            session.close()
        if transaction is not None and transaction.is_active:
            transaction.rollback()
        if connection is not None:
            connection.close()
        engine.dispose()
