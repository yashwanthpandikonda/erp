from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path


REPO = Path(__file__).resolve().parents[2]
GUARD_MESSAGE = "Explicit approved PostgreSQL 16.16 QA identity and write-scope settings are required."


def _run_guard_with(overrides: dict[str, str]) -> subprocess.CompletedProcess[str]:
    env = os.environ.copy()
    for key, value in overrides.items():
        env[key] = value
    return subprocess.run(
        [sys.executable, "-c", "import runpy; runpy.run_path('backend/tests/conftest.py')"],
        cwd=REPO,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        timeout=15,
    )


def test_test_db_guard_rejects_non_numeric_loopback_host_before_connection():
    url = os.environ["TEST_DATABASE_URL"]
    assert "127.0.0.1" in url
    result = _run_guard_with({"TEST_DATABASE_URL": url.replace("127.0.0.1", "localhost")})
    assert result.returncode != 0
    assert GUARD_MESSAGE in result.stdout


def test_test_db_guard_rejects_declared_port_mismatch_before_connection():
    result = _run_guard_with({"ERP_REMEDIATION_PG_PORT": "55434"})
    assert result.returncode != 0
    assert GUARD_MESSAGE in result.stdout


def test_test_db_guard_rejects_non_disposable_database_designation():
    result = _run_guard_with({"ERP_REMEDIATION_PG_DATABASE": "operational_database"})
    assert result.returncode != 0
    assert GUARD_MESSAGE in result.stdout


def test_test_db_guard_rejects_relative_data_directory():
    result = _run_guard_with({"ERP_REMEDIATION_PG_DATA": "relative/test-data"})
    assert result.returncode != 0
    assert GUARD_MESSAGE in result.stdout


def test_test_db_guard_rejects_missing_cluster_identity():
    result = _run_guard_with({"ERP_REMEDIATION_PG_SYSTEM_ID": ""})
    assert result.returncode != 0
    assert GUARD_MESSAGE in result.stdout
