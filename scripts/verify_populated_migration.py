"""Seed and verify one guarded, disposable populated Alembic upgrade.

The seed operation creates synthetic records only. A rejected adjustment row
is included solely as immutable history: it has no amount and does not alter
the incentive ledger or authorize adjustment execution.
"""

from __future__ import annotations

import argparse
import json
import os
import secrets
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path

from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from backend.app.core.security import hash_password
from backend.app.models.all_models import (
    Application,
    Branch,
    BranchTarget,
    CampusDailyUpdate,
    IncentiveLedger,
    Role,
    Team,
    TeamTarget,
    User,
)
from backend.app.seed.seed_data import seed_database
from backend.qa_database_guard import (
    QA_USER,
    verify_live_connection,
)


BASE_REVISION = "ed9b47c12a56"
HEAD_REVISION = "a7c4d9e2f611"


def _engine():
    url = os.environ.get("DATABASE_URL", "")
    if not url or os.environ.get("ERP_REMEDIATION_PG_ROLE") != QA_USER:
        raise RuntimeError("Expected the guarded QA administrator URL and role.")
    engine = create_engine(url, pool_pre_ping=True, connect_args={"connect_timeout": 5})
    with engine.connect() as connection:
        verify_live_connection(connection, os.environ["ERP_REMEDIATION_PG_DATABASE"], QA_USER)
    return engine


def _revision(session: Session) -> str:
    return str(session.execute(text("SELECT version_num FROM alembic_version")).scalar_one())


def _owned_sequences(connection):
    return connection.execute(text("""
        SELECT sns.nspname AS sequence_schema, seq.relname AS sequence_name,
               t.relname AS table_name, a.attname AS column_name,
               ps.seqstart, ps.seqincrement
        FROM pg_class seq
        JOIN pg_namespace sns ON sns.oid = seq.relnamespace
        JOIN pg_sequence ps ON ps.seqrelid = seq.oid
        JOIN pg_depend d ON d.objid = seq.oid AND d.deptype IN ('a','i')
        JOIN pg_class t ON t.oid = d.refobjid
        JOIN pg_namespace tns ON tns.oid = t.relnamespace
        JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
        WHERE seq.relkind = 'S' AND tns.nspname = 'public'
        ORDER BY t.relname, a.attname
    """)).mappings().all()


def _check_sequences(connection) -> dict[str, int]:
    rows = _owned_sequences(connection)
    checked = 0
    populated = 0
    unsafe = []
    for row in rows:
        qschema = row["sequence_schema"].replace('"', '""')
        qsequence = row["sequence_name"].replace('"', '""')
        qtable = row["table_name"].replace('"', '""')
        qcolumn = row["column_name"].replace('"', '""')
        state = connection.exec_driver_sql(
            f'SELECT last_value, is_called FROM "{qschema}"."{qsequence}"'
        ).one()
        maximum = connection.exec_driver_sql(
            f'SELECT COALESCE(MAX("{qcolumn}"),0) FROM public."{qtable}"'
        ).scalar_one()
        maximum = int(maximum or 0)
        last_value, is_called = int(state[0]), bool(state[1])
        next_value = last_value + int(row["seqincrement"]) if is_called else int(row["seqstart"])
        checked += 1
        if maximum:
            populated += 1
        if next_value <= maximum:
            unsafe.append(f'{row["table_name"]}.{row["column_name"]}')
    if unsafe:
        raise AssertionError("Unsafe sequence high-water value(s): " + ", ".join(unsafe))
    return {"owned_sequences_checked": checked, "populated_sequences": populated, "unsafe_sequences": 0}


def _counts(session: Session) -> dict[str, int]:
    names = (
        "users", "teams", "applications", "requests", "request_decisions",
        "stage_events", "branch_targets", "team_targets", "incentive_ledger",
        "incentive_adjustments", "campus_daily_updates", "audit_logs",
    )
    return {
        name: int(session.execute(text(f'SELECT COUNT(*) FROM public."{name}"')).scalar_one())
        for name in names
    }


def seed(snapshot_path: Path) -> None:
    engine = _engine()
    try:
        # The fixture uses the current ORM, but starts from the predecessor
        # revision. Temporarily expose the two nullable target columns while
        # seeding so SQLAlchemy can use its current WorkflowStage mapping.
        # Seed data must leave them NULL; remove only those empty synthetic
        # columns before the actual Alembic upgrade exercises their creation.
        with engine.begin() as connection:
            legacy_columns = connection.execute(text("""
                SELECT column_name FROM information_schema.columns
                WHERE table_schema = current_schema()
                  AND table_name = 'workflow_stages'
                  AND column_name IN ('description', 'completion_requirements')
            """)).scalars().all()
            if legacy_columns:
                raise RuntimeError("Expected the reviewed predecessor workflow_stages schema.")
            connection.execute(text(
                "ALTER TABLE workflow_stages "
                "ADD COLUMN description text NULL, "
                "ADD COLUMN completion_requirements text NULL"
            ))
        with Session(engine) as session:
            if _revision(session) != BASE_REVISION:
                raise RuntimeError(f"Expected pre-upgrade revision {BASE_REVISION}.")
            # The existing test seed uses the application's supported workflow
            # service to create a synthetic approved request and incentive row.
            seed_database(session)
        with engine.begin() as connection:
            populated_copy = connection.execute(text("""
                SELECT count(*) FROM workflow_stages
                WHERE description IS NOT NULL OR completion_requirements IS NOT NULL
            """)).scalar_one()
            if populated_copy:
                raise RuntimeError("Legacy seed unexpectedly populated workflow-stage copy fields.")
            connection.execute(text(
                "ALTER TABLE workflow_stages "
                "DROP COLUMN description, DROP COLUMN completion_requirements"
            ))
        with Session(engine) as session:
            admin = session.query(User).filter(User.role_code == "SUPER_ADMIN", User.active.is_(True)).first()
            branch = session.query(Branch).filter(Branch.code == "HYD").first()
            team = session.query(Team).filter(Team.branch_id == branch.id).order_by(Team.id).first()
            coordinator_role = session.get(Role, "CAMPUS_COORDINATOR")
            if not all((admin, branch, team, coordinator_role)):
                raise RuntimeError("Synthetic seed did not create required admin, branch, team, and campus role.")

            suffix = secrets.token_hex(5)
            phone = "79" + f"{secrets.randbelow(100_000_000):08d}"
            coordinator = User(
                employee_code=f"SYN-MIG-CAMPUS-{suffix}",
                full_name="Synthetic Migration Campus Coordinator",
                phone=phone,
                email=f"campus-{suffix}@synthetic.invalid",
                password_hash=hash_password(secrets.token_urlsafe(24)),
                role_code="CAMPUS_COORDINATOR",
                home_branch_id=branch.id,
                designation="Synthetic migration fixture",
                active=True,
                must_change_password=True,
            )
            session.add(coordinator)
            session.flush()

            period = date(2099, 1, 1)
            branch_target = BranchTarget(
                branch_id=branch.id,
                period_month=period,
                target_applications=100,
                target_campus_visits=40,
                target_initial_admissions=20,
                target_final_enrollments=10,
                set_by=admin.id,
            )
            team_target = TeamTarget(
                team_id=team.id,
                period_month=period,
                target_applications=25,
                target_final_enrollments=5,
                set_by=admin.id,
            )
            campus = CampusDailyUpdate(
                date=date(2099, 1, 2),
                coordinator_user_id=coordinator.id,
                branch_id=branch.id,
                expected_visitors=12,
                actual_visitors=9,
                converted_admissions=2,
                submission_status="COMPLETED",
            )
            session.add_all((branch_target, team_target, campus))
            session.flush()

            ledger = session.query(IncentiveLedger).order_by(IncentiveLedger.id).first()
            if ledger is None:
                raise RuntimeError("Existing synthetic seed did not create an incentive ledger row.")
            adjustment_row = session.execute(text("""
                INSERT INTO public.incentive_adjustments
                    (ledger_id, application_id, adjustment_type, decision,
                     adjusted_amount, decided_by_id, justification)
                VALUES
                    (:ledger_id, :application_id, 'DISCRETIONARY_OVERRIDE',
                     'REJECTED', NULL, :decided_by_id,
                     'Synthetic rejected fixture; no financial effect.')
                RETURNING id
            """), {
                "ledger_id": ledger.id,
                "application_id": ledger.application_id,
                "decided_by_id": admin.id,
            }).scalar_one()
            session.commit()

            # Exact before-upgrade evidence: IDs, row counts, and financial sum.
            before = _counts(session)
            ledger_total = session.execute(text(
                "SELECT COALESCE(SUM(amount),0) FROM public.incentive_ledger"
            )).scalar_one()
            target_ids = {
                "branch_target_id": int(branch_target.id),
                "team_target_id": int(team_target.id),
                "campus_update_id": int(campus.id),
                "adjustment_id": int(adjustment_row),
                "ledger_id": int(ledger.id),
                "application_id": int(ledger.application_id),
                "coordinator_id": int(coordinator.id),
                "admin_id": int(admin.id),
            }
            snapshot = {
                "database": os.environ["ERP_REMEDIATION_PG_DATABASE"],
                "pre_upgrade_revision": BASE_REVISION,
                "before_counts": before,
                "ledger_total": str(Decimal(ledger_total)),
                "ids": target_ids,
            }
            snapshot_path.write_text(json.dumps(snapshot, sort_keys=True), encoding="utf-8")
            print(
                "POPULATED_FIXTURE seed PASS: "
                f"apps={before['applications']}, ledger={before['incentive_ledger']}, "
                f"adjustments={before['incentive_adjustments']} (rejected only), "
                f"branch_targets={before['branch_targets']}, team_targets={before['team_targets']}, "
                f"campus_rows={before['campus_daily_updates']}"
            )
    finally:
        engine.dispose()


def verify(snapshot_path: Path) -> None:
    snapshot = json.loads(snapshot_path.read_text(encoding="utf-8"))
    if snapshot.get("database") != os.environ.get("ERP_REMEDIATION_PG_DATABASE"):
        raise RuntimeError("Snapshot and active guarded QA database names differ.")
    engine = _engine()
    try:
        with engine.connect() as connection:
            with connection.begin():
                revision = connection.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
                if revision != HEAD_REVISION:
                    raise AssertionError(f"Expected migration head {HEAD_REVISION}; found {revision}.")
                counts = {
                    name: int(connection.execute(text(f'SELECT COUNT(*) FROM public."{name}"')).scalar_one())
                    for name in snapshot["before_counts"]
                }
                if counts != snapshot["before_counts"]:
                    raise AssertionError("Populated migration changed one or more tracked table row counts.")
                ledger_total = connection.execute(text(
                    "SELECT COALESCE(SUM(amount),0) FROM public.incentive_ledger"
                )).scalar_one()
                if Decimal(ledger_total) != Decimal(snapshot["ledger_total"]):
                    raise AssertionError("Populated migration changed the incentive ledger total.")
                ids = snapshot["ids"]
                for table, key, column in (
                    ("branch_targets", "branch_target_id", "id"),
                    ("team_targets", "team_target_id", "id"),
                    ("campus_daily_updates", "campus_update_id", "id"),
                    ("incentive_adjustments", "adjustment_id", "id"),
                    ("incentive_ledger", "ledger_id", "id"),
                ):
                    exists = connection.execute(text(
                        f'SELECT COUNT(*) FROM public."{table}" WHERE "{column}"=:id'
                    ), {"id": ids[key]}).scalar_one()
                    if int(exists) != 1:
                        raise AssertionError(f"Representative {table} record was not preserved.")
                orphan_counts = {
                    "branch_targets": connection.execute(text("""
                        SELECT COUNT(*) FROM branch_targets t
                        LEFT JOIN branches b ON b.id=t.branch_id
                        LEFT JOIN users u ON u.id=t.set_by
                        WHERE b.id IS NULL OR u.id IS NULL
                    """)).scalar_one(),
                    "team_targets": connection.execute(text("""
                        SELECT COUNT(*) FROM team_targets t
                        LEFT JOIN teams tm ON tm.id=t.team_id
                        LEFT JOIN users u ON u.id=t.set_by
                        WHERE tm.id IS NULL OR u.id IS NULL
                    """)).scalar_one(),
                    "campus_daily_updates": connection.execute(text("""
                        SELECT COUNT(*) FROM campus_daily_updates c
                        LEFT JOIN users u ON u.id=c.coordinator_user_id
                        LEFT JOIN branches b ON b.id=c.branch_id
                        WHERE u.id IS NULL OR b.id IS NULL
                    """)).scalar_one(),
                    "incentive_adjustments": connection.execute(text("""
                        SELECT COUNT(*) FROM incentive_adjustments a
                        LEFT JOIN incentive_ledger l ON l.id=a.ledger_id AND l.application_id=a.application_id
                        LEFT JOIN users u ON u.id=a.decided_by_id
                        WHERE l.id IS NULL OR u.id IS NULL
                    """)).scalar_one(),
                }
                if any(int(value) for value in orphan_counts.values()):
                    raise AssertionError(f"A migrated fixture relationship is orphaned: {orphan_counts}")
                sequences = _check_sequences(connection)
        print(
            "POPULATED_MIGRATION PASS: "
            f"{snapshot['pre_upgrade_revision']} -> {revision}; rows and ledger total preserved; "
            f"targets/campus/ledger/rejected-adjustment relationships valid; "
            f"owned_sequences={sequences['owned_sequences_checked']}, "
            f"populated_sequences={sequences['populated_sequences']}, "
            f"unsafe_sequences={sequences['unsafe_sequences']}"
        )
    finally:
        engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=("seed", "verify"))
    parser.add_argument("--snapshot", required=True, type=Path)
    args = parser.parse_args()
    if args.mode == "seed":
        seed(args.snapshot)
    else:
        verify(args.snapshot)


if __name__ == "__main__":
    main()
