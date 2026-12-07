# Callers ERP V1.0

Internal ERP for branch-based admissions operations, application reviews, teams, targets, incentives, reports and campus activity. The system uses React, TypeScript, Vite and Tailwind CSS, with a FastAPI API backed by SQLAlchemy, PostgreSQL and Alembic. It supports Super Admin, Branch Admin, Manager, Assistant Manager, Team Leader, Caller and Campus Coordinator.

## Local setup

Use Python 3.12, PostgreSQL 16 and a Node.js version compatible with the Vite dependencies in package-lock.json. Work from the repository root.

1. Provision an isolated PostgreSQL database and role. Copy the root .env.example to .env and provide the database URL and independent JWT and OTP secrets. Keep that file local.
2. Create and activate a Python virtual environment. Export DATABASE_URL into the current shell before invoking Alembic. The migration runner requires an explicit process environment value. Run the following commands.

```sh
python -m pip install -r backend/requirements-production.lock
python -m pip check
python -m alembic -c alembic.ini upgrade head
npm ci
```

3. Run the API with `python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000`. Run `npm run dev` separately. The Vite development server proxies relative /api requests to the API.
4. For an empty, disposable synthetic database only, set ENABLE_DEMO_SEED=true for one API startup, then turn it off. Set a unique ERP_SYNTHETIC_SEED_PASSWORD in the process environment before starting if you need to sign in to those fixtures. Without it, the seed password is generated in memory. Use the mock provider only in development or test. For an isolated browser walkthrough, opt into developer OTP exposure for that local run only.

## Layout and verification

- `src/` contains the web application and authenticated API client.
- `backend/app/` contains the API, business logic, authentication and database models.
- `backend/alembic/` contains the migration chain. `docs/reference_schema.sql` is a reference and `docs/schema_rule_tests.sql` contains database assertions.
- `backend/tests/`, `backend/remediation_tests/` and `frontend_tests/` contain regression coverage.

Run frontend tests with `node --test "frontend_tests/*.test.mjs"` and compile and bundle with `npm run build`. Install pytest separately with the production lock as a constraints file. Run database-backed checks only with explicit synthetic PostgreSQL identity and test scope. See [database setup](docs/DATABASE_SETUP.md) and the [test report](docs/TEST_REPORT.md).

For startup failures, check the configured environment, PostgreSQL connectivity, and Alembic revision. Check /live and /health separately. For browser API errors, verify the Vite proxy, API origin, cookie settings and CSRF handling.

V1 completed local QA acceptance. Production sign-off and GitHub release remain pending. See the [handover](docs/HANDOVER.md) and [architecture](docs/ARCHITECTURE.md).
