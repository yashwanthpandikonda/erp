# Technical handover

V1 covers seven roles, branch-scoped application processing, drafts, course changes, approvals, stage history, cancellation, published workflows, employee and team administration, targets, reporting and export, college configuration, incentives and campus workflows. ERP042 is closed.

Financial adjustment and reversal execution awaits an approved policy. Keep existing ledger records immutable. Hosting, production PostgreSQL, live OTP delivery, employee onboarding, backups, monitoring and deployment acceptance are owned by the senior developer and company operator.

## Before uploading

The requested destination is yashwanthpandikonda/erp. The local checkout had no configured remote and GitHub ownership and access could not be verified. The working branch is security/p0-auth-hardening and contains uncommitted V1 changes.

Historical credential-bearing strings were detected in commits 1a40b50, c30b963, 5f0934c and f3d4977. Affected areas include the root environment example, backend configuration, Alembic configuration, test setup and legacy database scripts. Treat these as sensitive until their validity and reuse are checked. Rotate any accepted or reused values. Obtain explicit approval for any historical cleanup or an independently reviewed clean import before uploading.

Review the exact tracked file manifest and exclude screenshots, QA output, backups, database files and host-specific operational scripts from the release selection. Existing tracked files require explicit disposition. Review public frontend build inputs and ensure all private configuration is delivered at runtime.

## Before deployment

- Configure the production process environment using backend/.env.example as a reference.
- Provision an isolated PostgreSQL instance or database boundary with separate runtime and migration identities.
- Configure Twilio credentials and verify OTP, invite delivery, throttling and recovery in staging. Onboard employees using individual accounts.
- Verify TLS, origin access, proxy trust, cookie and CSRF behavior, backups, monitoring and rollback on the selected host.
- Rebuild and rescan the exact release artifacts and review dependency advisories for the final platform.

The 7 December handover scan also detected a static temporary-password literal in historical employee creation and reset code at cc2a683, 0b87d38 and c844428. A display fallback still appears in the inspected frontend bundle. Establish whether any account accepts it, rotate affected credentials, and resolve the fallback before release packaging. The string was not reproduced in this handover.

The handover checked the tracked environment templates and confirmed that the active root and backend environment files are ignored and untracked. Existing tracked screenshots and any local archive contents have not been cleared for publication.

## Clean import review on 7 December 2026

The release copy removes the frontend password fallback and omits the original Git history, screenshots, host-specific QA scripts, operational logs and artifacts. Existing accepted employee creation responses continue to display their server-issued one-time password. A successful response without that field shows account creation and directs the administrator to the supported password reset action.

The copied backend requires an explicit database URL before connecting. Synthetic seeding can use an operator-supplied unique password or a newly generated in-memory value. Credential validity and reuse in other systems could not be established from Git. The company credential owner should check the historical database DSNs, known test passwords, default signing values and employee credential literals locally and rotate any active or reused equivalent. Keep both the original checkout and all credentials private.

The unauthenticated GitHub repository lookup returned HTTP 404. Before upload, an authenticated repository administrator must verify private visibility, exact owner, authorization and existing refs and files. Company approval is also pending verification. A populated target requires a separately agreed import strategy.

## Upload candidate verification

The clean import replaces previously flagged contact literals with reserved example email addresses and generated QA phone identifiers. Real SMS delivery must remain disabled in synthetic QA. Confirm any remaining fixture names are synthetic before company distribution.

A redacted comparison found one historical database username/password pair still present in original local configuration. Its validity was not tested. The database owner must retire or rotate the pair and confirm whether it was reused. The clean import contains neither the original configuration nor that credential-bearing connection string.

A fresh disposable PostgreSQL 16 rehearsal reached Alembic head a7c4d9e2f611, passed the drift check and seeded 11 synthetic users. The initial migration consumes SCHEMA_FINAL_PROPOSAL.sql, which is included in the release root. Existing PostgreSQL services were left untouched.

The clean release passed 35 focused backend checks, 20 frontend checks and the production frontend build. The live employee creation integration suite requires the original pinned QA guard and was not rerun.
