from logging.config import fileConfig

from sqlalchemy import create_engine, engine_from_config
from sqlalchemy import pool

from alembic import context

# this is the Alembic Config object, which provides
# access to the values within the .ini file in use.
config = context.config

# Interpret the config file for Python logging.
# This line sets up loggers basically.
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

import os
from backend.app.core.database import Base
# Import model declarations before Alembic captures Base.metadata.
from backend.app.models import all_models as _all_models  # noqa: F401

target_metadata = Base.metadata

def get_database_url() -> str:
    # Do not guess a database target for migration commands. The caller must
    # explicitly choose the intended disposable or deployment database.
    env_url = os.getenv("ALEMBIC_DATABASE_URL") or os.getenv("DATABASE_URL")
    if env_url:
        if os.getenv("ERP_REMEDIATION_PG_VERIFIED") == "true":
            from backend.qa_database_guard import validate_qa_environment

            failures = validate_qa_environment(os.environ)
            if failures:
                raise RuntimeError(
                    "Approved QA migration target failed write-scope checks: "
                    + ", ".join(failures)
                )
        return env_url
    raise RuntimeError("Set ALEMBIC_DATABASE_URL or DATABASE_URL explicitly before running Alembic.")

def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode."""
    if os.getenv("ERP_REMEDIATION_PG_VERIFIED") == "true":
        raise RuntimeError("Offline migrations are not permitted for a verified QA write operation.")
    url = get_database_url()
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode."""
    cfg_section = config.get_section(config.config_ini_section, {})
    cfg_section["sqlalchemy.url"] = get_database_url()
    connectable = engine_from_config(
        cfg_section,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        if os.getenv("ERP_REMEDIATION_PG_VERIFIED") == "true":
            from backend.qa_database_guard import (
                QA_MIGRATOR_USER,
                validate_qa_environment,
                verify_live_migration_connection,
                verify_live_connection,
            )

            failures = validate_qa_environment(os.environ)
            if failures:
                raise RuntimeError(
                    "Approved QA migration target failed write-scope checks: "
                    + ", ".join(failures)
                )
            qa_role = os.environ.get("ERP_REMEDIATION_PG_ROLE", "erp_test_admin")
            expected_database = os.environ["ERP_REMEDIATION_PG_DATABASE"]
            if qa_role == QA_MIGRATOR_USER:
                # The restricted migration login cannot read pg_control_system
                # or pg_hba_file_rules. Authenticate a separate read-only admin
                # connection to the exact same database in this process to
                # verify those privileged identity fields, then verify every
                # server identity field available to the migrator connection.
                verifier_url = os.environ["ERP_REMEDIATION_PG_VERIFIER_URL"]
                verifier_engine = create_engine(
                    verifier_url, poolclass=pool.NullPool,
                    connect_args={"connect_timeout": 3},
                )
                try:
                    with verifier_engine.connect() as verifier_connection:
                        qa_identity = verify_live_connection(
                            verifier_connection, expected_database, "erp_test_admin"
                        )
                finally:
                    verifier_engine.dispose()
                migration_identity = verify_live_migration_connection(
                    connection, expected_database
                )
                print(
                    "[QA-GUARD] restricted migration target: "
                    f"database={migration_identity['current_database']} "
                    f"cluster={qa_identity['system_identifier']} "
                    f"port={migration_identity['server_port']} "
                    f"version={migration_identity['server_version']}"
                )
            else:
                qa_identity = verify_live_connection(
                    connection, expected_database, qa_role
                )
                print(
                    "[QA-GUARD] verified Alembic target: "
                    f"database={qa_identity['current_database']} "
                    f"cluster={qa_identity['system_identifier']} "
                    f"port={qa_identity['server_port']} version={qa_identity['server_version']}"
                )
            # SQLAlchemy 2.x autobegins a transaction for the guard's SELECTs.
            # End that read-only transaction before Alembic opens its migration
            # transaction; otherwise the DDL can be rolled back on connection close.
            connection.rollback()
        context.configure(
            connection=connection, target_metadata=target_metadata
        )

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
