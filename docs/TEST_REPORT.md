# V1 test evidence

The 30 November 2026 locked-environment run recorded the following results.

| Check | Result |
| --- | --- |
| Guarded backend and remediation suites | 454 passed, 2 warnings |
| Frontend automated tests | 20 passed |
| TypeScript and production frontend bundle | Passed |
| Reference and migrated PostgreSQL schema suites | 72/72 each |
| Fresh and populated Alembic upgrades | Passed |
| Populated migration | Records and ledger total preserved. All 35 owned sequences were safe. |
| Alembic comparison | Passed. Three informational owned-sequence messages. |
| Python install and compatibility | 31 runtime pins matched and pip check passed |
| Exact Python advisory scan | Zero OSV advisories at verification time |
| npm advisory scans | Zero advisories at verification time |
| Gitleaks | Two redacted documentation matches. Frontend output had zero findings. |

The independent source review did not complete the full isolated Cloudflare workflow. The repository upload remains on hold because the history includes credential-bearing literals whose validity and reuse have not been established. Final backend packaging and hosting security controls still require verification.

This handover records the established regression. Documentation and template edits do not establish a new release qualification run.

On 7 December, the documented frontend test command was verified again with 20 passing tests. A redacted Git history and bundle check identified historical credential literals and a static password display fallback in the bundle. See HANDOVER.md for the upload hold.

The 7 December OSV and npm advisory refreshes were blocked by DNS in this session. The zero-advisory results above are from 30 November. Refresh both scans against the reviewed upload candidate.

## Clean import checks on 7 December 2026

The exact 31 Python runtime pins returned zero OSV advisories. npm audit initially reported a high-severity transitive ws issue in Puppeteer tooling. The clean release lock updates ws to 8.23.1 and the full npm audit then reported zero vulnerabilities. The deployed browser bundle contains neither the removed static fallback nor Gitleaks findings.
