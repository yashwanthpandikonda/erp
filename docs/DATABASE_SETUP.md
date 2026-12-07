# PostgreSQL setup

PostgreSQL 16.16 was used for acceptance. Moving to a different database engine requires development because migrations and integrity rules use PostgreSQL-specific behavior.

Provision a dedicated database. Use separate runtime and migration logins, without cluster-wide administrative privileges. The migration identity needs ownership or delegated DDL privileges within the application schema. Grant runtime access only to required tables, sequences and functions. Keep HBA scope or managed-service network and login equivalents restricted to approved databases and clients. Validate both roles on the chosen host.

Set DATABASE_URL for the intended identity before each operation. Run `python -m alembic -c alembic.ini upgrade head`, then `python -m alembic -c alembic.ini current` and `python -m alembic -c alembic.ini check`. Use the reference SQL as a comparison source. Use the Alembic chain to initialize application databases.

Enable ENABLE_DEMO_SEED only on an empty isolated development database and disable it after the first startup. PostgreSQL regression scripts require the appropriate synthetic target and identity safeguards. The existing Windows QA runner is specific to the original QA host.

Before production changes, take an encrypted backup with restricted access. Rehearse pg_restore into an isolated target and verify record counts, financial totals, sequence values and migration revision. Preserve the previous application artifact and agree on restore or forward-repair criteria with the database operator.
