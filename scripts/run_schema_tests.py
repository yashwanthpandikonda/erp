#!/usr/bin/env python3
"""
Callers ERP — PostgreSQL Schema Rule Test Runner
Runs docs/reference_schema.sql and docs/schema_rule_tests.sql against a clean
test database and verifies all database integrity constraints and business rules.
"""

import os
import re
import sys
import subprocess
import psycopg2

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from backend.qa_database_guard import (
    QA_ENVIRONMENT_ERROR,
    QA_DATABASE_PATTERN,
    QA_SCHEMA_DATABASE_PATTERN,
    validate_qa_environment,
    verify_live_connection,
)

PG_HOST = os.getenv("PGHOST", "127.0.0.1")
PG_PORT = os.getenv("PGPORT", "")
PG_USER = os.getenv("PGUSER", "")
PG_BIN_DIR = os.getenv("ERP_PG_BIN_DIR", r"C:\Program Files\PostgreSQL\16\bin")
EXPECTED_DATA_DIR = os.getenv("ERP_REMEDIATION_PG_DATA", "")
EXPECTED_SYSTEM_ID = os.getenv("ERP_REMEDIATION_PG_SYSTEM_ID", "")
EXPECTED_DB = os.getenv("ERP_REMEDIATION_PG_DATABASE", "")
TEST_DB = os.getenv("ERP_SCHEMA_TEST_DATABASE", "")
MIGRATED_DATABASE_MODE = "--migrated-database" in sys.argv

SCHEMA_SQL = os.path.join(ROOT_DIR, "docs", "reference_schema.sql")
TEST_SQL = os.path.join(ROOT_DIR, "docs", "schema_rule_tests.sql")

def get_pg_tool(tool_name):
    candidate = os.path.join(PG_BIN_DIR, f"{tool_name}.exe")
    if os.path.isfile(candidate):
        return candidate
    raise FileNotFoundError(f"Required PostgreSQL 16 executable not found: {candidate}")


def run_cmd(cmd, check=True):
    res = subprocess.run(cmd, shell=False, capture_output=True, text=True)
    if check and res.returncode != 0:
        print(f"Error running command: {cmd}\n{res.stderr}", file=sys.stderr)
        sys.exit(res.returncode)
    return res


def verify_target_database(database_name: str) -> None:
    """Fail closed before each schema database write or SQL file execution."""
    try:
        with psycopg2.connect(
            host="127.0.0.1", port=int(PG_PORT), user=PG_USER,
            dbname=database_name, connect_timeout=3,
        ) as connection:
            verify_live_connection(connection, database_name)
    except Exception:
        raise RuntimeError(
            f"Approved PostgreSQL QA identity check failed for database {database_name}."
        ) from None


def main():
    global TEST_DB
    if MIGRATED_DATABASE_MODE:
        # This mode exercises the Alembic-created database in place. It never
        # creates, drops, or loads the reference SQL into that database.
        TEST_DB = EXPECTED_DB

    if os.getenv("ERP_REMEDIATION_PG_VERIFIED") != "true":
        print("ERROR: A verified disposable PostgreSQL identity is required.", file=sys.stderr)
        sys.exit(1)
    environment_failures = validate_qa_environment(os.environ)
    if (
        environment_failures
        or os.getenv("PGHOST") != "127.0.0.1"
        or PG_USER != "erp_test_admin"
        or not PG_PORT.isdigit()
        or PG_PORT != "55433"
        or os.getenv("ERP_REMEDIATION_PG_PORT") != PG_PORT
        or os.path.normcase(os.path.normpath(PG_BIN_DIR)) != os.path.normcase(os.path.normpath(r"C:\Program Files\PostgreSQL\16\bin"))
        or EXPECTED_SYSTEM_ID != "7712532817344848272"
        or not os.path.isabs(EXPECTED_DATA_DIR)
        or os.path.normcase(os.path.normpath(EXPECTED_DATA_DIR)) != os.path.normcase(os.path.normpath(r"C:\Users\sai yashwanth\AppData\Local\CallersERP\pg16_qa_service"))
        or not QA_DATABASE_PATTERN.fullmatch(EXPECTED_DB)
        or (
            not QA_DATABASE_PATTERN.fullmatch(TEST_DB)
            if MIGRATED_DATABASE_MODE
            else not QA_SCHEMA_DATABASE_PATTERN.fullmatch(TEST_DB)
        )
    ):
        print(f"ERROR: {QA_ENVIRONMENT_ERROR}", file=sys.stderr)
        sys.exit(1)

    # Verify the exact target before creating anything. Reference mode creates a
    # uniquely named reference database; migrated mode only uses the caller's
    # already-created, uniquely named Alembic database.
    try:
        verify_target_database(EXPECTED_DB)
        if MIGRATED_DATABASE_MODE:
            verify_target_database(TEST_DB)
        else:
            with psycopg2.connect(host="127.0.0.1", port=int(PG_PORT), user=PG_USER,
                                  dbname=EXPECTED_DB, connect_timeout=3) as connection:
                with connection.cursor() as cursor:
                    cursor.execute("SELECT 1 FROM pg_database WHERE datname = %s", (TEST_DB,))
                    db_exists = cursor.fetchone() is not None
            if db_exists:
                raise RuntimeError("Schema-test database already exists and will not be overwritten")
    except Exception:
        print("ERROR: Disposable PostgreSQL identity verification failed; no schema test database was created.", file=sys.stderr)
        sys.exit(1)

    createdb = get_pg_tool("createdb")
    psql = get_pg_tool("psql")

    if MIGRATED_DATABASE_MODE:
        print(f"Running schema rule checks against the Alembic-migrated database: {TEST_DB} on {PG_HOST}:{PG_PORT}...")
    else:
        print(f"Initializing clean reference-schema test database: {TEST_DB} on {PG_HOST}:{PG_PORT}...")
        verify_target_database(EXPECTED_DB)
        run_cmd([createdb, "-w", "-h", PG_HOST, "-p", PG_PORT, "-U", PG_USER, TEST_DB], check=True)

        print(f"Loading reference schema: {SCHEMA_SQL}...")
        verify_target_database(TEST_DB)
        run_cmd([psql, "-w", "-v", "ON_ERROR_STOP=1", "-h", PG_HOST, "-p", PG_PORT, "-U", PG_USER, "-d", TEST_DB, "-f", SCHEMA_SQL], check=True)

    print(f"Executing schema rule checks: {TEST_SQL}...")
    verify_target_database(TEST_DB)
    res = run_cmd([psql, "-w", "-v", "ON_ERROR_STOP=1", "-h", PG_HOST, "-p", PG_PORT, "-U", PG_USER, "-d", TEST_DB, "-f", TEST_SQL], check=False)

    pass_lines = [line.strip() for line in res.stdout.splitlines() if "PASS" in line]
    fail_lines = [line.strip() for line in res.stdout.splitlines() if "FAIL" in line]

    print("\n--- SCHEMA RULE TEST RESULTS ---")
    for pl in pass_lines:
        print(f"  {pl}")

    print(f"\nTotal Passing Checks: {len(pass_lines)}")
    expected_checks = len(re.findall(r"\bSELECT\s+expect_(?:ok|fail|guard)\s*\(", open(TEST_SQL, encoding="utf-8").read(), re.IGNORECASE))
    if res.returncode != 0:
        print(f"Schema rule SQL exited with status {res.returncode}.", file=sys.stderr)
        if res.stderr:
            print(res.stderr.rstrip(), file=sys.stderr)
    if fail_lines or len(pass_lines) != expected_checks or res.returncode != 0:
        print(f"Total Failing Checks: {len(fail_lines)}", file=sys.stderr)
        for fl in fail_lines:
            print(f"  FAIL: {fl}", file=sys.stderr)
        print(f"Expected {expected_checks} PASS results, received {len(pass_lines)}.", file=sys.stderr)
        sys.exit(1)
    print(f"All {expected_checks} schema checks passed successfully.")


if __name__ == "__main__":
    main()
