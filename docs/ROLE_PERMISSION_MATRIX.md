# Role and Permission Matrix — Evidence-Scoped

**Date:** 25 November 2026  
**Release status:** NO-GO  
**Evidence basis:** `docs/CALLERS_ERP_MASTER_PROJECT_PROMPT.md`, `docs/CALLERS_ERP_UI_MASTER_PROMPT.md`, `docs/CALLERS_ERP_SCHEMA_REQUIREMENTS.md`, and current backend source. This is not a completed runtime authorization certification.

| Role | Documented data scope | Documented actions | Team-management API after current change | Verification status |
|---|---|---|---|---|
| Super Admin | Company-wide, with branch selection for branch-scoped operations | Company configuration, monitoring, exports; approval authority is restricted by the active master policy | Team mutations and audit/eligible-leader routes allowed; invalid or missing branch selection fails closed where a branch is required | Guard code and unit tests only; no authenticated PostgreSQL test |
| Branch Admin | Only teams explicitly granted in `admin_team_access`; no access to other administrators' teams | Staff/team administration, rates, targets and reports within authorized scope | Team mutations and admin routes allowed only on granted teams; new team receives a grant; staff transfers from ungranted teams are denied | Grant and branch-scope helper tests pass; database/API persistence unverified |
| Manager | Teams with active Manager or Assistant Manager leadership assigned to the user | Team oversight and workflow responsibilities defined by business rules; no incentive amounts in manager dashboard | Read-only scoped team summary permitted; hierarchy mutations denied | Direct handler guard tests only; no authenticated API test |
| Assistant Manager | Teams with active Assistant Manager leadership assigned to the user where implemented | Detailed business permissions are not fully defined in the current master prompt | Read-only scoped team summary permitted by current handler; hierarchy mutations denied | Not independently verified; business owner should confirm full scope |
| Team Leader | Active team led by the user; own referrals and team workflows | Team request approvals and own earnings per policy | Read-only team summary permitted; hierarchy mutations denied | Direct handler guard tests only; no authenticated API test |
| Caller | Own applications and earnings | Submit application/stage/cancellation requests through defined workflow | Team-management data and mutations denied | Direct handler guard tests only |
| Campus Coordinator | Campus coordination functions; detailed organizational scope depends on campus assignment | Campus module actions only where explicitly implemented | Team-management data and mutations denied | Direct handler guard tests only |

## Governance boundaries

- A frontend-hidden action is not proof of backend enforcement. API authorization must be tested directly.
- Team leadership and membership changes must retain historical start/end records and audit entries.
- A Branch Admin may not transfer a caller or Team Leader out of a team they are not authorized to administer.
- Managers and Assistant Managers have no team hierarchy mutation authority in this implementation unless a future approved policy explicitly grants it.
- The active master business prompt states Super Admin is not a routine operational approver. Older schema notes contain different proposed Super Admin reviewer authority; treat that difference as unresolved policy history, not an implicit grant.
- Caller/Campus Coordinator access to the employee-directory endpoint was denied in the current source change. Verify every frontend dependency before release; the current frontend wrapper has no discovered call site.

## Verification limits

The targeted tests cover handler-level deny decisions, explicit Branch Admin grant behavior, cross-branch denial and SQL expression compilation. They do not test JWT/cookie authentication, role changes in an active session, database-backed grants, hidden-field responses, two-branch data fixtures, direct HTTP integration or frontend navigation. These remain release gates.
