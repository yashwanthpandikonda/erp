from __future__ import annotations

import os
import ntpath
import posixpath
import subprocess
import sys
from pathlib import Path

from sqlalchemy.engine import make_url
from sqlalchemy import create_engine, text

from backend.app.core.database import Base
from backend.app.models import all_models as _all_models  # noqa: F401
from backend.qa_database_guard import (
    QA_DATABASE_PATTERN,
    QA_PORT,
    QA_SYSTEM_IDENTIFIER,
    validate_qa_environment,
    verify_live_connection,
)


def test_alembic_env_loads_models_in_a_fresh_process():
    repo = Path(__file__).resolve().parents[2]
    url_value = os.environ.get("ALEMBIC_DATABASE_URL") or os.environ.get("DATABASE_URL", "")
    try:
        url = make_url(url_value)
    except Exception:
        raise AssertionError("A verified isolated test database URL is required.") from None
    assert not validate_qa_environment(os.environ)
    expected_database = os.environ["ERP_REMEDIATION_PG_DATABASE"]
    expected_port = int(QA_PORT)
    expected_system_identifier = QA_SYSTEM_IDENTIFIER
    assert url.host == "127.0.0.1" and url.port == expected_port
    assert url.database == expected_database and QA_DATABASE_PATTERN.fullmatch(expected_database)
    data_directory = os.environ.get("ERP_REMEDIATION_PG_DATA", "")
    assert data_directory and (Path(data_directory).is_absolute() or posixpath.isabs(data_directory))
    verification_engine = create_engine(url_value, pool_pre_ping=True, connect_args={"connect_timeout": 3})
    with verification_engine.connect() as connection:
        verify_live_connection(connection, expected_database)
        identity = connection.execute(text(
            "SELECT current_database(), inet_server_port(), current_setting('data_directory'), (SELECT system_identifier::text FROM pg_control_system())"
        )).one()
    if ntpath.isabs(identity[2]) or (len(identity[2]) > 2 and identity[2][1:3] == ":/"):
        actual_data = ntpath.normcase(ntpath.normpath(identity[2]))
        expected_data = ntpath.normcase(ntpath.normpath(data_directory))
    else:
        actual_data = posixpath.normpath(identity[2].replace("\\", "/"))
        expected_data = posixpath.normpath(data_directory.replace("\\", "/"))
    assert identity[0] == url.database and identity[1] == expected_port
    assert actual_data == expected_data and identity[3] == expected_system_identifier
    verification_engine.dispose()

    mapped_tables = set(Base.metadata.tables)
    assert len(mapped_tables) >= 39
    result = subprocess.run(
        [sys.executable, "-m", "alembic", "-c", str(repo / "alembic.ini"), "check"],
        cwd=repo,
        env=os.environ.copy(),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        timeout=120,
    )
    assert "Context impl PostgresqlImpl" in result.stdout
    assert "Traceback" not in result.stdout
    removed_mapped_tables = [
        name for name in sorted(mapped_tables)
        if f"Detected removed table '{name}'" in result.stdout
    ]
    assert not removed_mapped_tables, f"Alembic proposes dropping mapped tables: {removed_mapped_tables}"
    assert result.returncode == 0 or "New upgrade operations detected" in result.stdout
