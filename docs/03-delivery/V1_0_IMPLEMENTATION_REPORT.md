> **Historical note:** this report records the earlier local implementation milestone. The current
> production gate, session-revocation behavior, and test results are in
> `V1_0_PRODUCTION_READINESS_REPORT.md` and `PRODUCTION_REMEDIATION_REPORT.md`. Statements below that
> say Clerk session revocation is not implemented are superseded.

# D-HOIP V1.0 Release Hardening and Staff Provisioning Report

**Date:** 2026-11-28
**Branch:** `feature/v1.0-patient-registry-encounter`
**Scope:** release hardening and staff provisioning on top of the existing local V1.0 implementation.
**Status:** local implementation complete; not deployed; not approved for real patient data.

## 1. Initial gap register

The detailed register is in
[`V1_0_RELEASE_HARDENING_GAP_REGISTER.md`](V1_0_RELEASE_HARDENING_GAP_REGISTER.md).

Highest-priority gaps found:

- first-admin setup was narrative SQL with no replay/concurrency protection or audit;
- no employee provisioning, role assignment, department assignment or lifecycle UI;
- staff tables lacked authenticated write grants/policies and employee audit;
- no self-elevation or last-administrator protection;
- no browser E2E tooling;
- no live Clerk-authenticated browser verification is possible in this environment.

## 2. Implemented changes

### First-administrator bootstrap

- `scripts/bootstrap-admin.mjs`
- `scripts/bootstrap-admin-core.mjs`
- `scripts/bootstrap-admin-core.d.mts`
- `src/modules/staff/server/bootstrap.test.ts`

The bootstrap:

- requires a separate `BOOTSTRAP_DATABASE_URL`;
- verifies the Clerk user and verified primary email with the Clerk Backend API;
- uses a PostgreSQL advisory transaction lock;
- refuses if any `system_admin` assignment already exists;
- refuses a duplicate Clerk identity;
- inserts the employee, system-admin role and audit event in one transaction;
- has no public route, no self-registration, and no client-supplied role/employee/department data.

### Staff provisioning and administration

- `src/modules/staff/domain/types.ts`
- `src/modules/staff/domain/validation.ts`
- `src/modules/staff/server/service.ts`
- `src/modules/staff/server/actions.ts`
- `src/app/(workspace)/staff/page.tsx`
- `src/components/staff/StaffAdmin.tsx`
- `src/components/staff/Staff.module.css`

Implemented:

- verified Clerk identity provisioning for an existing Clerk user;
- employee number, name, initial role and optional department;
- duplicate Clerk/employee-number rejection;
- employee list, status, roles, departments and lifecycle audit;
- role assignment/revocation and department assignment/revocation;
- details update, deactivation and reactivation;
- self role/department change denial;
- last active System Administrator protection;
- role assignment hierarchy: `system_admin` requires `system.admin`;
- department administrators cannot provision staff or assign roles;
- no Clerk invitation or session-revocation API invented.

### Database and RLS

- `src/server/db/schema/staff.ts`
- `drizzle/0003_faulty_scorpion.sql`

Added:

- `employee_audit_events` with RLS/FORCE RLS and owner/admin policies;
- admin GUCs `manage_employees` and `manage_roles`;
- authenticated write policies/grants for employees, employee roles and employee departments;
- partial unique indexes for active role and department assignments;
- fresh local migration replay `0000`-`0003` passed at the time of this report.

### Access boundary hardening

- `src/proxy.ts` now protects workspace paths before page data access.
- `src/next.config.ts` allows the local E2E dev origin.
- Existing active-employee, role, permission, department and patient/encounter controls remain in place.

## 3. First-admin design and limitations

Design: controlled CLI + verified Clerk Backend API + advisory lock + first-admin check + audit.

Limitations:

- Requires an existing, verified Clerk user.
- No public bootstrap route.
- No Clerk invitation creation.
- Clerk session revocation was added after this report; see `V1_0_PRODUCTION_READINESS_REPORT.md`.
- Real Clerk-backed execution was not run locally because no authorized test identity was
  available. Core database safety and replay/concurrency behavior are tested with synthetic local
  data.

## 4. Employee provisioning workflow

1. Administrator signs in with an active employee account having `employee.manage` and
   `role.manage`.
2. Administrator opens `/staff`.
3. Administrator supplies an existing Clerk user ID, employee number, name, role and optional
   department.
4. Server verifies the Clerk user and verified primary email.
5. Server creates employee/role/department atomically and writes an employee audit event.
6. Administrator can update details, change roles/departments, deactivate and reactivate.

Department administrators are denied at the server boundary.

## 5. Role and department administration behavior

- Only authorized administrators see `/staff`.
- Role assignment requires `role.manage`; department assignment requires `employee.manage`.
- Self role/department changes are denied.
- `system_admin` cannot be assigned by a non-System Administrator.
- The last active System Administrator cannot be deactivated or have that role revoked.
- Department administrators retain department-scoped configuration and read-only rosters, but do
  not provision staff or grant roles.

## 6. Deactivation and access revocation

- Deactivation sets `employees.status = inactive`; `findCurrentEmployee` rejects non-active
  employees on the next protected request.
- Role and department changes use active/revoked assignment history and take effect on the next
  request.
- Employee records, clinical records and audit history are retained.
- Open encounters owned by a deactivated clinician are not silently transferred or altered. They
  remain historical records; operational reassignment/closure requires a separately authorized
  workflow.
- Clerk identity unlinking remains unimplemented; backend session revocation was added later.

## 7. Browser E2E tests and authentication level

Tooling:

- `@playwright/test` added;
- `playwright.config.ts`;
- `tests/e2e/public-auth.spec.ts`;
- `npm run test:e2e`.

Actual browser coverage:

- unauthenticated `/`, `/patients`, `/doctor`, `/departments`, `/staff` redirect to sign-in;
- sign-in page renders without an application error;
- access-denied page is explicit;
- `/bootstrap` is not a public route (404).

Authentication level: **unauthenticated browser verification only**. Browser login with a real
Clerk employee session was not possible safely without authorized test credentials. The provisioning,
clinical, patient and authorization workflows are verified through server/service/local-database
tests, not claimed as live Clerk browser tests.

## 8. Security findings fixed and unresolved

Fixed locally:

- replay/concurrent first-admin bootstrap;
- duplicate Clerk/employee-number links;
- client-supplied identity as proof (server verifies Clerk identity);
- missing staff write grants/policies;
- self privilege escalation;
- last-admin lockout;
- missing employee lifecycle audit;
- unauthenticated page data access/logging (middleware protection);
- missing active-assignment uniqueness.

Unresolved/external:

- managed Supabase RLS/pooler verification;
- production Clerk instance and live browser session;
- Clerk session revocation implementation is local-only and unverified in production; identity unlink remains open;
- Vercel environment isolation and deployment;
- managed database migration approval;
- no lint configuration;
- no authenticated browser E2E.

## 9. Commands and exact results

| Command | Result |
|---|---|
| `npm run typecheck` | PASS |
| `npm test` (isolated local PostgreSQL 17) | **101 passed, 9 skipped, 0 failed**; 18 files passed, 1 skipped |
| `npm run test:e2e` | **3 passed** (unauthenticated browser tests) |
| `npm run build` | PASS |
| `npm run lint` | **NOT AVAILABLE** (`Missing script: "lint"`) |
| `npx drizzle-kit check` | PASS |
| Fresh local migration replay `0000`-`0003` (historical) | PASS |
| `git diff --check` | PASS |

The 9 skipped tests are the intentionally gated Stage B synthetic probe suite; no application
coverage was skipped.

## 10. Database migration status

- `0000_foundation`
- `0001_foundation_security`
- `0002_optimal_human_robot`
- `0003_faulty_scorpion`

Fresh replay on a disposable local PostgreSQL 17 database passed. 17 `dhoip` tables exist; 16 have
RLS and FORCE RLS; the hospital ID sequence table is intentionally not a protected row table.
No managed database was contacted or migrated.

## 11. Vercel Preview readiness

Application prerequisites are present: build, local runtime, env naming, migration files, bootstrap
procedure, protected workspaces and browser smoke tests.

Remaining external work:

- production/preview Clerk instance, allowed origins and redirect URLs;
- isolated Preview database and runtime pooler verification;
- approved migration procedure and timed owner window;
- managed RLS/ownership verification;
- backup/PITR and privacy approvals;
- Vercel project and environment scopes;
- real authenticated browser/UAT verification.

Do not deploy automatically.

## 12. Git status

No files were staged, committed, pushed, reset, stashed, cleaned or rebased. The worktree contains
the existing uncommitted implementation plus this milestone's unstaged/untracked files. `.env.local`
was not read, printed, modified or used for managed operations.

## 13. Manual trial corrections

The follow-up manual trial corrections are documented in
[`MANUAL_TRIAL_CORRECTIONS.md`](MANUAL_TRIAL_CORRECTIONS.md): Doctor department enforcement,
registration internal verification, duplicate-progress distinction, permission-aware navigation, and
privacy/logging review.

## 14. Verdict

# READY FOR CONTROLLED VERCEL PREVIEW CONFIGURATION

The local release candidate is hardened and testable for the implemented scope. It is not available
for production and not ready for an actual Preview deployment until the external Clerk, managed
database, migration, privacy and Vercel approvals are completed.






