from __future__ import annotations

from backend.qa_database_guard import (
    EXPECTED_HBA_RULES,
    QA_SCHEMA_DATABASE_PATTERN,
    QA_DATA_DIRECTORY,
    QA_HOST,
    QA_PORT,
    QA_PGPASS_FILE,
    QA_SERVER_VERSION,
    QA_SYSTEM_IDENTIFIER,
    QA_USER,
    QA_MIGRATOR_USER,
    hba_rules_match,
    identity_mismatches,
    normalize_server_path,
    privilege_summary,
    validate_qa_environment,
    verify_live_connection,
    verify_live_migration_connection,
)


def approved_environment() -> dict[str, str]:
    database = "callers_erp_test_run_20261127123045_0123abcd"
    url = f"postgresql+psycopg2://{QA_USER}@{QA_HOST}:{QA_PORT}/{database}"
    return {
        "DATABASE_URL": url,
        "ALEMBIC_DATABASE_URL": url,
        "TEST_DATABASE_URL": url,
        "ERP_REMEDIATION_PG_VERIFIED": "true",
        "ERP_REMEDIATION_PG_SYSTEM_ID": QA_SYSTEM_IDENTIFIER,
        "ERP_REMEDIATION_PG_PORT": QA_PORT,
        "ERP_REMEDIATION_PG_DATA": QA_DATA_DIRECTORY,
        "ERP_REMEDIATION_PG_DATABASE": database,
        "PGHOST": QA_HOST,
        "PGPORT": QA_PORT,
        "PGUSER": QA_USER,
        "PGPASSFILE": QA_PGPASS_FILE,
        "PG_BIN_DIR": r"C:\Program Files\PostgreSQL\16\bin",
        "ERP_PG_BIN_DIR": r"C:\Program Files\PostgreSQL\16\bin",
    }


def approved_identity() -> dict[str, str]:
    return {
        "current_database": "callers_erp_test_run_20261127123045_0123abcd",
        "data_directory": QA_DATA_DIRECTORY.replace("\\", "/"),
        "configured_port": QA_PORT,
        "server_version": "16.16",
        "listen_addresses": QA_HOST,
        "system_identifier": QA_SYSTEM_IDENTIFIER,
        "current_user": QA_USER,
        "server_address": QA_HOST,
        "server_port": QA_PORT,
        "password_encryption": "scram-sha-256",
    }


def test_approved_qa_environment_passes():
    assert validate_qa_environment(approved_environment()) == []


def test_approved_migration_role_is_scoped_to_the_same_qa_target():
    env = approved_environment()
    database = env["ERP_REMEDIATION_PG_DATABASE"]
    url = f"postgresql+psycopg2://{QA_MIGRATOR_USER}@{QA_HOST}:{QA_PORT}/{database}"
    env["DATABASE_URL"] = env["ALEMBIC_DATABASE_URL"] = env["TEST_DATABASE_URL"] = url
    env["ERP_REMEDIATION_PG_ROLE"] = QA_MIGRATOR_USER
    env["ERP_REMEDIATION_PG_VERIFIER_URL"] = f"postgresql+psycopg2://{QA_USER}@{QA_HOST}:{QA_PORT}/{database}"
    env["PGUSER"] = QA_MIGRATOR_USER
    assert validate_qa_environment(env) == []


def test_unapproved_database_role_is_rejected():
    env = approved_environment()
    env["ERP_REMEDIATION_PG_ROLE"] = "postgres"
    env["PGUSER"] = "postgres"
    assert "database role allowlist" in validate_qa_environment(env)


def test_wrong_port_is_rejected():
    env = approved_environment()
    env["PGPORT"] = "5433"
    env["ERP_REMEDIATION_PG_PORT"] = "5433"
    assert "libpq port" in validate_qa_environment(env)
    assert "declared port" in validate_qa_environment(env)


def test_wrong_url_port_is_rejected():
    env = approved_environment()
    env["DATABASE_URL"] = env["DATABASE_URL"].replace(":55433/", ":5433/")
    env["TEST_DATABASE_URL"] = env["DATABASE_URL"]
    env["ALEMBIC_DATABASE_URL"] = env["DATABASE_URL"]
    assert "database URL host or port" in validate_qa_environment(env)


def test_wrong_cluster_identifier_is_rejected():
    env = approved_environment()
    env["ERP_REMEDIATION_PG_SYSTEM_ID"] = "7712532817344848273"
    assert "cluster identifier" in validate_qa_environment(env)


def test_wrong_data_directory_is_rejected():
    env = approved_environment()
    env["ERP_REMEDIATION_PG_DATA"] = r"C:\Program Files\PostgreSQL\16\data"
    assert "data directory" in validate_qa_environment(env)


def test_wrong_database_name_is_rejected():
    env = approved_environment()
    env["ERP_REMEDIATION_PG_DATABASE"] = "callers_erp"
    assert "generated database name" in validate_qa_environment(env)


def test_migrated_schema_database_name_is_allowed_only_for_pinned_cluster_suffix():
    env = approved_environment()
    migrated_db = "callers_erp_test_migrated_schema_44848272_0123abcd"
    env["ERP_REMEDIATION_PG_DATABASE"] = migrated_db
    env["DATABASE_URL"] = env["DATABASE_URL"].rsplit("/", 1)[0] + "/" + migrated_db
    env["TEST_DATABASE_URL"] = env["DATABASE_URL"]
    env["ALEMBIC_DATABASE_URL"] = env["DATABASE_URL"]
    assert "generated database name" not in validate_qa_environment(env)


def test_wrong_qa_port_5433_is_rejected():
    env = approved_environment()
    wrong_url = env["DATABASE_URL"].replace(":55433/", ":5433/")
    env["DATABASE_URL"] = wrong_url
    env["TEST_DATABASE_URL"] = wrong_url
    env["ALEMBIC_DATABASE_URL"] = wrong_url
    env["ERP_REMEDIATION_PG_PORT"] = "5433"
    env["PGPORT"] = "5433"
    assert "database URL host or port" in validate_qa_environment(env)
    assert "declared port" in validate_qa_environment(env)


def test_wrong_database_in_url_is_rejected():
    env = approved_environment()
    env["DATABASE_URL"] = env["DATABASE_URL"].rsplit("/", 1)[0] + "/callers_erp"
    env["TEST_DATABASE_URL"] = env["DATABASE_URL"]
    env["ALEMBIC_DATABASE_URL"] = env["DATABASE_URL"]
    assert "database URL database or options" in validate_qa_environment(env)


def test_embedded_password_is_rejected():
    env = approved_environment()
    env["DATABASE_URL"] = env["DATABASE_URL"].replace("erp_test_admin@", "erp_test_admin:secret@")
    env["TEST_DATABASE_URL"] = env["DATABASE_URL"]
    env["ALEMBIC_DATABASE_URL"] = env["DATABASE_URL"]
    failures = validate_qa_environment(env)
    assert "database URL user or embedded credential" in failures
    assert all("secret" not in failure for failure in failures)


def test_wrong_user_is_rejected():
    env = approved_environment()
    env["PGUSER"] = "postgres"
    assert "libpq user" in validate_qa_environment(env)


def test_wrong_credential_file_path_is_rejected():
    env = approved_environment()
    env["PGPASSFILE"] = r"C:\temp\pgpass"
    assert "protected libpq credential-file path" in validate_qa_environment(env)


def test_libpq_service_override_is_rejected():
    env = approved_environment()
    env["PGSERVICE"] = "unexpected"
    assert "unexpected PGSERVICE override" in validate_qa_environment(env)


def test_password_environment_override_is_rejected():
    env = approved_environment()
    env["PGPASSWORD"] = "never-allow-environment-password"
    assert "unexpected PGPASSWORD override" in validate_qa_environment(env)


def test_path_normalization_accepts_postgresql_forward_slashes():
    assert normalize_server_path(QA_DATA_DIRECTORY.replace("\\", "/")) == normalize_server_path(QA_DATA_DIRECTORY)


def test_all_ten_live_identity_fields_match():
    assert identity_mismatches(approved_identity(), approved_identity()["current_database"]) == []


def test_live_identity_accepts_only_explicit_migration_role_when_requested():
    identity = approved_identity()
    identity["current_user"] = QA_MIGRATOR_USER
    assert identity_mismatches(identity, identity["current_database"], QA_MIGRATOR_USER) == []
    assert identity_mismatches(identity, identity["current_database"]) == ["current_user"]


def test_identity_mismatch_is_reported_without_coercion():
    identity = approved_identity()
    identity["system_identifier"] = "7712532817344848273"
    assert identity_mismatches(identity, identity["current_database"]) == ["system_identifier"]


def test_identity_wrong_port_is_reported():
    identity = approved_identity()
    identity["server_port"] = "5433"
    assert identity_mismatches(identity, identity["current_database"]) == ["server_port"]


def test_identity_rejects_unapproved_authenticated_database_role():
    identity = approved_identity()
    identity["current_user"] = "postgres"
    assert identity_mismatches(identity, identity["current_database"]) == ["current_user"]


def test_identity_wrong_cluster_data_directory_is_reported():
    identity = approved_identity()
    identity["data_directory"] = r"C:\Program Files\PostgreSQL\16\data"
    assert identity_mismatches(identity, identity["current_database"]) == ["data_directory"]


def test_hba_requires_exactly_the_two_approved_scram_rules():
    assert hba_rules_match(EXPECTED_HBA_RULES)
    assert not hba_rules_match(EXPECTED_HBA_RULES + ("host|all|all|0.0.0.0|0.0.0.0|trust|",))
    assert not hba_rules_match((EXPECTED_HBA_RULES[0], "host|all|all|0.0.0.0|0.0.0.0|scram-sha-256|"))


def test_generated_schema_database_name_is_pinned_to_this_cluster_suffix():
    assert QA_SCHEMA_DATABASE_PATTERN.fullmatch("callers_erp_test_schema_44848272_0123abcd")
    assert not QA_SCHEMA_DATABASE_PATTERN.fullmatch("callers_erp_test_schema_77125328_0123abcd")
    assert not QA_SCHEMA_DATABASE_PATTERN.fullmatch("callers_erp_test_schema_44848272_0123ABCD")


def test_privilege_summary_is_scoped_to_approved_role():
    result = privilege_summary((QA_USER, True, True, False, False, True, True, True))
    assert result["user"] == QA_USER
    assert result["superuser"] is True
    assert result["createdb"] is True
    assert result["createrole"] is False
    assert result["replication"] is False
    assert result["bypassrls"] is True
    assert result["can_connect_to_database"] is True
    assert result["can_create_objects_in_current_database"] is True
    assert result["least_privilege_for_qa"] is False


def test_privilege_summary_accepts_only_required_database_creation_attribute():
    result = privilege_summary((QA_USER, False, True, False, False, False, True, True))
    assert result["can_create_database"] is True
    assert result["least_privilege_for_qa"] is True


def test_privilege_summary_rejects_other_roles():
    try:
        privilege_summary(("postgres", True, True, True, False, True, True, True))
    except ValueError as exc:
        assert "not the approved QA role" in str(exc)
    else:
        raise AssertionError("unexpected database role was accepted")


class _Result:
    def __init__(self, rows):
        self._rows = rows

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return self._rows


class _SqlAlchemyConnection:
    def exec_driver_sql(self, query):
        if query.startswith("SELECT current_database()"):
            identity = approved_identity()
            return _Result([tuple(identity[key] for key in (
                "current_database", "data_directory", "configured_port", "server_version",
                "listen_addresses", "system_identifier", "current_user", "server_address",
                "server_port", "password_encryption",
            ))])
        return _Result([(rule,) for rule in EXPECTED_HBA_RULES])


class _SqlAlchemyMigrationConnection:
    def exec_driver_sql(self, query):
        if query.startswith("SELECT current_database(), current_setting('port')"):
            identity = approved_identity()
            values = [identity[key] for key in (
                "current_database", "configured_port", "server_version",
                "listen_addresses", "current_user", "server_address", "server_port",
                "password_encryption",
            )]
            values[4] = QA_MIGRATOR_USER
            return _Result([tuple(values)])
        raise AssertionError("Unexpected SQL in restricted migration verifier.")


def test_live_verifier_supports_sqlalchemy_connection_api():
    database = approved_identity()["current_database"]
    identity = verify_live_connection(_SqlAlchemyConnection(), database)
    assert identity["system_identifier"] == QA_SYSTEM_IDENTIFIER


def test_restricted_migration_identity_uses_only_accessible_live_fields():
    identity = approved_identity()
    identity["current_user"] = QA_MIGRATOR_USER
    migration_conn = _SqlAlchemyMigrationConnection()
    migration_identity = verify_live_migration_connection(
        migration_conn, identity["current_database"]
    )
    assert migration_identity["current_user"] == QA_MIGRATOR_USER


def test_restricted_migration_identity_does_not_require_pg_read_all_settings():
    identity = approved_identity()
    identity["current_user"] = QA_MIGRATOR_USER
    migration_identity = verify_live_migration_connection(
        _SqlAlchemyMigrationConnection(), identity["current_database"]
    )
    assert "data_directory" not in migration_identity
    assert migration_identity["server_version"] == QA_SERVER_VERSION
