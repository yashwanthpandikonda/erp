"""Fail-closed identity and write-scope checks for the approved synthetic QA cluster.

This guard is intentionally specific to the Callers ERP disposable PostgreSQL 16
cluster. It is not a production database configuration mechanism.
"""

from __future__ import annotations

import ntpath
import os
import re
from urllib.parse import urlsplit

QA_HOST = "127.0.0.1"
QA_PORT = "55433"
QA_USER = "erp_test_admin"
QA_MIGRATOR_USER = "callers_migrator"
QA_ALLOWED_DATABASE_USERS = frozenset({QA_USER, QA_MIGRATOR_USER})
QA_SERVER_VERSION = "16.16"
QA_SYSTEM_IDENTIFIER = "7712532817344848272"
QA_DATA_DIRECTORY = r"C:\Users\sai yashwanth\AppData\Local\CallersERP\pg16_qa_service"
QA_PG_BIN = r"C:\Program Files\PostgreSQL\16\bin"
QA_PGPASS_FILE = (
    r"C:\Users\sai yashwanth\Documents\Codex\secure\callers_erp_pg16_qa"
    r"\pgpass.current.tmp"
)
QA_DATABASE_PATTERN = re.compile(
    r"(?:callers_erp_test_run_[0-9]{14}_[0-9a-f]{8}|"
    r"callers_erp_test_migrated_schema_44848272_[0-9a-f]{8})\Z"
)
QA_SCHEMA_DATABASE_PATTERN = re.compile(
    r"callers_erp_test_schema_44848272_[0-9a-f]{8}\Z"
)
QA_ENVIRONMENT_ERROR = (
    "Explicit approved PostgreSQL 16.16 QA identity and write-scope settings are required."
)
EXPECTED_HBA_RULES = (
    "local|all|all|||scram-sha-256|",
    "host|all|all|127.0.0.1|255.255.255.255|scram-sha-256|",
)


ISOLATED_HBA_RULES = (
    "host|callers_erp_test_run_20261128132516_fb3e3bf2|callers_app|127.0.0.1|255.255.255.255|scram-sha-256|",
    "host|callers_erp_test_run_20261128132526_fb5434fb|callers_migrator|127.0.0.1|255.255.255.255|scram-sha-256|",
    "local|all|callers_app,callers_migrator|||reject|",
    "host|all|callers_app,callers_migrator|0.0.0.0|0.0.0.0|reject|",
    "host|all|callers_app,callers_migrator|::|::|reject|",
) + EXPECTED_HBA_RULES


def normalize_server_path(value: str) -> str:
    """Normalize PostgreSQL Windows paths without depending on current OS."""
    normalized = value.replace("/", "\\")
    return ntpath.normcase(ntpath.normpath(normalized))


def validate_qa_environment(env: dict[str, str] | os._Environ[str]) -> list[str]:
    """Return safe, non-secret reasons why the configured target is not approved."""
    failures: list[str] = []
    url_text = env.get("TEST_DATABASE_URL", "")
    expected_user = env.get("ERP_REMEDIATION_PG_ROLE", QA_USER)
    if expected_user not in QA_ALLOWED_DATABASE_USERS:
        failures.append("database role allowlist")
    try:
        target = urlsplit(url_text)
        expected_db = env.get("ERP_REMEDIATION_PG_DATABASE", "")
        if target.scheme not in {"postgresql", "postgresql+psycopg2"}:
            failures.append("database URL scheme")
        if target.hostname != QA_HOST or target.port != int(QA_PORT):
            failures.append("database URL host or port")
        if target.username != expected_user or target.password is not None:
            failures.append("database URL user or embedded credential")
        if target.path != f"/{expected_db}" or target.query or target.fragment:
            failures.append("database URL database or options")
    except (TypeError, ValueError):
        failures.append("database URL syntax")
        expected_db = ""

    if env.get("TEST_DATABASE_URL") != env.get("DATABASE_URL"):
        failures.append("TEST_DATABASE_URL and DATABASE_URL mismatch")
    if env.get("ALEMBIC_DATABASE_URL") != env.get("DATABASE_URL"):
        failures.append("ALEMBIC_DATABASE_URL and DATABASE_URL mismatch")
    if not QA_DATABASE_PATTERN.fullmatch(expected_db):
        failures.append("generated database name")
    if env.get("ERP_REMEDIATION_PG_VERIFIED") != "true":
        failures.append("explicit verification marker")
    if env.get("ERP_REMEDIATION_PG_SYSTEM_ID") != QA_SYSTEM_IDENTIFIER:
        failures.append("cluster identifier")
    if env.get("ERP_REMEDIATION_PG_PORT") != QA_PORT:
        failures.append("declared port")
    if env.get("ERP_REMEDIATION_PG_DATA") is None or normalize_server_path(
        env.get("ERP_REMEDIATION_PG_DATA", "")
    ) != normalize_server_path(QA_DATA_DIRECTORY):
        failures.append("data directory")
    if env.get("PGHOST") != QA_HOST:
        failures.append("libpq host")
    if env.get("PGPORT") != QA_PORT:
        failures.append("libpq port")
    if env.get("PGUSER") != expected_user:
        failures.append("libpq user")
    verifier_url = env.get("ERP_REMEDIATION_PG_VERIFIER_URL", "")
    if expected_user == QA_MIGRATOR_USER:
        try:
            verifier = urlsplit(verifier_url)
            if (
                verifier.scheme not in {"postgresql", "postgresql+psycopg2"}
                or verifier.hostname != QA_HOST
                or verifier.port != int(QA_PORT)
                or verifier.username != QA_USER
                or verifier.password is not None
                or verifier.path != f"/{expected_db}"
                or verifier.query
                or verifier.fragment
            ):
                failures.append("administrator identity verifier target")
        except (TypeError, ValueError):
            failures.append("administrator identity verifier URL")
    elif verifier_url:
        failures.append("unexpected administrator identity verifier URL")
    pass_file = normalize_server_path(env.get("PGPASSFILE", ""))
    legacy_file = normalize_server_path(QA_PGPASS_FILE)
    expected_directory = ntpath.dirname(legacy_file)
    run_file = re.fullmatch(
        re.escape(expected_directory) + r"\\pgpass\.run-[0-9a-f]{32}\.tmp", pass_file
    )
    if pass_file != legacy_file and not run_file:
        failures.append("protected libpq credential-file path")
    if env.get("PG_BIN_DIR") is not None and normalize_server_path(
        env.get("PG_BIN_DIR", "")
    ) != normalize_server_path(QA_PG_BIN):
        failures.append("PostgreSQL executable directory")
    if env.get("ERP_PG_BIN_DIR") is not None and normalize_server_path(
        env.get("ERP_PG_BIN_DIR", "")
    ) != normalize_server_path(QA_PG_BIN):
        failures.append("schema-test executable directory")

    # These libpq variables can silently override explicit host/port/database
    # settings. The approved runner uses explicit arguments and a protected passfile.
    for key in (
        "PGPASSWORD",
        "PGSERVICE",
        "PGSERVICEFILE",
        "PGHOSTADDR",
        "PGOPTIONS",
        "PGTARGETSESSIONATTRS",
    ):
        if env.get(key):
            failures.append(f"unexpected {key} override")
    return failures


def identity_mismatches(
    identity: dict[str, str], expected_database: str, expected_user: str = QA_USER
) -> list[str]:
    """Check the same ten live SQL identity fields as the PowerShell preflight."""
    expected = {
        "current_database": expected_database,
        "data_directory": QA_DATA_DIRECTORY,
        "configured_port": QA_PORT,
        "server_version": QA_SERVER_VERSION,
        "listen_addresses": QA_HOST,
        "system_identifier": QA_SYSTEM_IDENTIFIER,
        "current_user": expected_user,
        "server_address": QA_HOST,
        "server_port": QA_PORT,
        "password_encryption": "scram-sha-256",
    }
    failures: list[str] = []
    for field, expected_value in expected.items():
        actual = str(identity.get(field, ""))
        if field == "data_directory":
            equal = normalize_server_path(actual) == normalize_server_path(expected_value)
        else:
            equal = actual == expected_value
        if not equal:
            failures.append(field)
    return failures


def hba_rules_match(actual_rules: list[str] | tuple[str, ...]) -> bool:
    """Require exactly local SCRAM and numeric IPv4 loopback SCRAM rules."""
    return tuple(actual_rules) in (EXPECTED_HBA_RULES, ISOLATED_HBA_RULES)


def read_live_identity(cursor) -> dict[str, str]:
    """Read all ten pinned SQL identity values from an authenticated connection."""
    query = (
        "SELECT current_database(), current_setting('data_directory'), "
        "current_setting('port'), current_setting('server_version'), "
        "current_setting('listen_addresses'), "
        "(SELECT system_identifier::text FROM pg_control_system()), current_user, "
        "host(inet_server_addr()), inet_server_port(), "
        "current_setting('password_encryption')"
    )
    result = cursor.exec_driver_sql(query) if hasattr(cursor, "exec_driver_sql") else None
    if result is None:
        cursor.execute(query)
        row = cursor.fetchone()
    else:
        row = result.fetchone()
    if row is None or len(row) != 10:
        raise ValueError("The authenticated QA identity query returned no complete row.")
    keys = (
        "current_database", "data_directory", "configured_port", "server_version",
        "listen_addresses", "system_identifier", "current_user", "server_address",
        "server_port", "password_encryption",
    )
    return dict(zip(keys, (str(value) for value in row)))


def read_live_hba_rules(cursor) -> tuple[str, ...]:
    query = (
        "SELECT type || '|' || array_to_string(database,',') || '|' || "
        "array_to_string(user_name,',') || '|' || COALESCE(address,'') || '|' || "
        "COALESCE(netmask,'') || '|' || auth_method || '|' || COALESCE(error,'') "
        "FROM pg_hba_file_rules ORDER BY line_number"
    )
    result = cursor.exec_driver_sql(query) if hasattr(cursor, "exec_driver_sql") else None
    if result is None:
        cursor.execute(query)
        rows = cursor.fetchall()
    else:
        rows = result.fetchall()
    return tuple(str(row[0]) for row in rows)


def verify_live_connection(
    connection, expected_database: str, expected_user: str = QA_USER
) -> dict[str, str]:
    """Revalidate cluster identity and exact SCRAM rules on a live connection."""
    if hasattr(connection, "exec_driver_sql"):
        identity = read_live_identity(connection)
        live_hba_rules = read_live_hba_rules(connection)
    else:
        with connection.cursor() as cursor:
            identity = read_live_identity(cursor)
            live_hba_rules = read_live_hba_rules(cursor)
    mismatches = identity_mismatches(identity, expected_database, expected_user)
    if mismatches:
        raise ValueError("Live QA identity mismatch: " + ", ".join(mismatches))
    if not hba_rules_match(live_hba_rules):
        raise ValueError("Live QA authentication rules differ from the approved SCRAM-only rules.")
    return identity


def verify_live_migration_connection(connection, expected_database: str) -> dict[str, str]:
    """Verify the limited live identity fields available to a nonprivileged migrator.

    Alembic's launcher must first verify system ID and HBA via the separate,
    authenticated QA administrator connection in the same process.
    """
    query = (
        # data_directory and system-level authentication configuration require
        # pg_read_all_settings. Keep the migrator least-privileged: the paired
        # same-process QA admin connection verifies the pinned cluster and
        # data directory, while this connection verifies all nonprivileged
        # identity fields available to callers_migrator.
        "SELECT current_database(), current_setting('port'), current_setting('server_version'), "
        "current_setting('listen_addresses'), current_user, host(inet_server_addr()), "
        "inet_server_port(), current_setting('password_encryption')"
    )
    if hasattr(connection, "exec_driver_sql"):
        row = connection.exec_driver_sql(query).fetchone()
    else:
        with connection.cursor() as cursor:
            cursor.execute(query)
            row = cursor.fetchone()
    if row is None or len(row) != 8:
        raise ValueError("The restricted migration identity query returned no complete row.")
    keys = (
        "current_database", "configured_port", "server_version",
        "listen_addresses", "current_user", "server_address", "server_port",
        "password_encryption",
    )
    identity = dict(zip(keys, (str(value) for value in row)))
    expected = {
        "current_database": expected_database,
        "configured_port": QA_PORT,
        "server_version": QA_SERVER_VERSION,
        "listen_addresses": QA_HOST,
        "current_user": QA_MIGRATOR_USER,
        "server_address": QA_HOST,
        "server_port": QA_PORT,
        "password_encryption": "scram-sha-256",
    }
    mismatches = []
    for key, value in expected.items():
        actual = identity.get(key, "")
        equal = actual == value
        if not equal:
            mismatches.append(key)
    if mismatches:
        raise ValueError("Restricted migration connection identity mismatch: " + ", ".join(mismatches))
    return identity


def privilege_summary(row: tuple[object, ...]) -> dict[str, object]:
    """Name effective role/database privileges without ever handling a secret."""
    if len(row) != 8:
        raise ValueError("Expected the eight-field PostgreSQL privilege result.")
    user, superuser, createdb, createrole, replication, bypassrls, can_connect, can_create_objects = row
    if user != QA_USER:
        raise ValueError("Authenticated database role is not the approved QA role.")
    return {
        "user": str(user),
        "superuser": bool(superuser),
        "createdb": bool(createdb),
        "createrole": bool(createrole),
        "replication": bool(replication),
        "bypassrls": bool(bypassrls),
        "can_create_database": bool(superuser or createdb),
        "can_connect_to_database": bool(can_connect),
        "can_create_objects_in_current_database": bool(can_create_objects),
        # CREATEDB is needed by this QA orchestrator for uniquely named
        # disposable databases. Other cluster-wide escalation attributes are
        # not required for the test workload and are explicitly surfaced.
        "least_privilege_for_qa": not any(
            (bool(superuser), bool(createrole), bool(replication), bool(bypassrls))
        ),
    }
