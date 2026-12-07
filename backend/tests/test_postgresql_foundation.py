"""
PostgreSQL Foundation Verification Tests
Target: Isolated PostgreSQL instance on port 5433 (port 5432 is protected).
Verifies:
1. Alembic 32-table migration schema.
2. Partial unique index uq_tl_one_team enforcement.
3. Duplicate active assignment rejection.
4. Historical preservation of ended assignments.
5. Concurrent duplicate assignment rejection.
"""

import os
import pytest
import psycopg2
import concurrent.futures
from uuid import uuid4

PG_URL = os.getenv("TEST_DATABASE_URL", "")
PSYCOPG_URL = PG_URL.replace("postgresql+psycopg2://", "postgresql://", 1)

def is_pg_available():
    # The parent conftest performs strict cluster identity verification before
    # test modules are imported; never probe a default port as a side effect.
    return os.getenv("ERP_REMEDIATION_PG_VERIFIED") == "true" and bool(PG_URL)

pytestmark = pytest.mark.skipif(not is_pg_available(), reason="Verified disposable PostgreSQL test target is not configured")


@pytest.fixture(scope="module")
def pg_conn():
    conn = psycopg2.connect(PSYCOPG_URL)
    try:
        yield conn
    finally:
        conn.close()


@pytest.fixture
def pg_scope(pg_conn):
    """Creates isolated synthetic branch, leader, and teams for each DB rule test."""
    suffix = uuid4().hex[:10].upper()
    cur = pg_conn.cursor()
    cur.execute(
        "INSERT INTO branches (code, name, city, state) VALUES (%s, %s, %s, %s) RETURNING id",
        (f"Q{suffix[:8]}", "Synthetic QA Branch", "Synthetic City", "Synthetic State"),
    )
    branch_id = cur.fetchone()[0]
    cur.execute(
        """INSERT INTO users (employee_code, full_name, phone, role_code, home_branch_id, password_hash)
           VALUES (%s, %s, %s, 'TEAM_LEADER', %s, %s) RETURNING id""",
        (f"QA-TL-{suffix}", "Synthetic Team Leader", f"6{str(uuid4().int)[:9]}", branch_id, "synthetic-test-hash"),
    )
    user_id = cur.fetchone()[0]
    team_ids = []
    for team_name in (f"QA Team A {suffix}", f"QA Team B {suffix}"):
        cur.execute(
            "INSERT INTO teams (branch_id, name, created_by) VALUES (%s, %s, %s) RETURNING id",
            (branch_id, team_name, user_id),
        )
        team_ids.append(cur.fetchone()[0])
    pg_conn.commit()
    cur.close()
    return {"branch_id": branch_id, "user_id": user_id, "team_ids": team_ids}


def test_32_approved_tables_exist(pg_conn):
    cur = pg_conn.cursor()
    cur.execute("SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name NOT IN ('alembic_version', 'test_assertion_results');")
    count = cur.fetchone()[0]
    cur.close()
    assert count >= 31, f"Expected at least 31 approved reference schema tables, found {count}"


def test_partial_unique_index_exists(pg_conn):
    cur = pg_conn.cursor()
    cur.execute("""
    SELECT indexname, indexdef 
    FROM pg_indexes 
    WHERE tablename = 'team_leadership' AND indexname = 'uq_tl_one_team';
    """)
    row = cur.fetchone()
    cur.close()
    assert row is not None, "Index uq_tl_one_team missing on table team_leadership"
    assert "ended_at IS NULL" in row[1], f"Partial condition missing: {row[1]}"
    assert "TEAM_LEADER" in row[1], f"Role condition missing: {row[1]}"


def test_duplicate_active_tl_rejected(pg_conn, pg_scope):
    cur = pg_conn.cursor()
    user_id = pg_scope["user_id"]
    team_one, team_two = pg_scope["team_ids"]

    # 1. Insert first active assignment
    cur.execute(
        "INSERT INTO team_leadership (team_id, user_id, leadership_role, started_at, assigned_by) VALUES (%s, %s, 'TEAM_LEADER', now(), %s)",
        (team_one, user_id, user_id),
    )
    pg_conn.commit()

    # 2. Duplicate active assignment must fail
    with pytest.raises(psycopg2.errors.UniqueViolation):
        cur.execute(
            "INSERT INTO team_leadership (team_id, user_id, leadership_role, started_at, assigned_by) VALUES (%s, %s, 'TEAM_LEADER', now(), %s)",
            (team_two, user_id, user_id),
        )
        pg_conn.commit()
    pg_conn.rollback()

    # 3. Ending first assignment permits second assignment
    cur.execute("UPDATE team_leadership SET ended_at = now() WHERE user_id = %s AND ended_at IS NULL", (user_id,))
    cur.execute(
        "INSERT INTO team_leadership (team_id, user_id, leadership_role, started_at, assigned_by) VALUES (%s, %s, 'TEAM_LEADER', now(), %s)",
        (team_two, user_id, user_id),
    )
    pg_conn.commit()

    cur.execute("SELECT count(*) FROM team_leadership WHERE user_id = %s", (user_id,))
    total = cur.fetchone()[0]
    cur.execute("SELECT count(*) FROM team_leadership WHERE user_id = %s AND ended_at IS NULL", (user_id,))
    active = cur.fetchone()[0]
    cur.close()
    assert total == 2 and active == 1


def test_concurrent_duplicate_assignment_rejected():
    suffix = uuid4().hex[:10].upper()
    setup_conn = psycopg2.connect(PSYCOPG_URL)
    cur = setup_conn.cursor()
    cur.execute(
        "INSERT INTO branches (code, name, city, state) VALUES (%s, %s, %s, %s) RETURNING id",
        (f"Q{suffix[:8]}", "Concurrent QA Branch", "Synthetic City", "Synthetic State"),
    )
    branch_id = cur.fetchone()[0]
    cur.execute(
        """INSERT INTO users (employee_code, full_name, phone, role_code, home_branch_id, password_hash)
           VALUES (%s, %s, %s, 'TEAM_LEADER', %s, %s) RETURNING id""",
        (f"QA-TL-{suffix}", "Synthetic Concurrent Leader", f"6{str(uuid4().int)[:9]}", branch_id, "synthetic-test-hash"),
    )
    user_id = cur.fetchone()[0]
    team_ids = []
    for team_name in (f"QA Concurrent A {suffix}", f"QA Concurrent B {suffix}"):
        cur.execute(
            "INSERT INTO teams (branch_id, name, created_by) VALUES (%s, %s, %s) RETURNING id",
            (branch_id, team_name, user_id),
        )
        team_ids.append(cur.fetchone()[0])
    setup_conn.commit()
    cur.close()
    setup_conn.close()

    def try_insert(team_id):
        conn = psycopg2.connect(PSYCOPG_URL)
        cur = conn.cursor()
        try:
            cur.execute("""
            INSERT INTO team_leadership (team_id, user_id, leadership_role, started_at, assigned_by)
            VALUES (%s, %s, 'TEAM_LEADER', now(), %s);
            """, (team_id, user_id, user_id))
            conn.commit()
            cur.close()
            conn.close()
            return ("SUCCESS", team_id)
        except psycopg2.errors.UniqueViolation:
            conn.rollback()
            cur.close()
            conn.close()
            return ("REJECTED", team_id)

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
        f1 = executor.submit(try_insert, team_ids[0])
        f2 = executor.submit(try_insert, team_ids[1])
        results = [f1.result(), f2.result()]

    statuses = [r[0] for r in results]
    assert "SUCCESS" in statuses and "REJECTED" in statuses, f"Expected 1 SUCCESS and 1 REJECTED, got {results}"
