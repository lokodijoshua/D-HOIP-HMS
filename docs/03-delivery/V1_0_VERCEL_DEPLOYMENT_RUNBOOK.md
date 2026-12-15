> **SUPERSEDED for the current production gate by VERCEL_DEPLOYMENT_RUNBOOK.md; retained as historical preparation.**

# V1.0 Vercel Deployment Runbook

**Status:** prepared, not deployed. No Vercel, Supabase, or production Clerk change was made.
**Scope:** the implemented Registry, Doctor Consultation, and Department Administration workspaces.

## 1. Required environment variables

Configure only these names:

| Name | Scope | Secret | Runtime use |
|---|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Browser, server | No (publishable) | Clerk provider/sign-in |
| `CLERK_SECRET_KEY` | Server | Yes | Server-side Clerk verification |
| `DATABASE_URL` | Server | Yes | Runtime PostgreSQL, restricted `dhoip_app` |
| `MIGRATION_DATABASE_URL` | Migration job/CI only | Yes | Controlled migrations; never Vercel runtime |

`TEST_DATABASE_URL`, `TEST_DATABASE_ADMIN_URL`, and `ALLOW_DESTRUCTIVE_DB_TESTS` are local test-only
and must not be set in Vercel Production or Preview.

`MIGRATION_DATABASE_URL` must use a separate identity from `DATABASE_URL`; the application fails if
the two are equal in migration tooling. The runtime must never receive the migration URL.

## 2. Prerequisites

1. A PostgreSQL 17 database with the role model and migrations applied through the approved
   procedure.
2. `dhoip_app` as the runtime login, `NOBYPASSRLS`, non-owner; `authenticated` as the scoped role;
   `dhoip_owner` as non-login owner; `dhoip_migrator` as migration-only login.
3. `dhoip` and `drizzle` schemas owned by `dhoip_owner`; migrations `0000`-`0004` applied.
4. A Clerk application with sign-up disabled, the production domain allowed, and the sign-in path
   `/sign-in`.
5. A verified initial administrator provisioned through the controlled CLI, not a public route.
6. The required deployment/privacy approvals for the target environment.

Do not use Supabase Data API keys as application credentials. The application uses Clerk for
identity and server-side SQL through `DATABASE_URL`.

## 3. Database migration procedure

Run migrations from a controlled operations shell or CI job, never from the Vercel build or runtime:

1. Set `MIGRATION_DATABASE_URL` in the approved migration secret store.
2. Confirm the target project, database, and PostgreSQL 17 version.
3. Open the approved timed migration window for the migration identity.
4. Apply the reviewed migrations (`0000_foundation`, `0001_foundation_security`,
   `0002_optimal_human_robot`, `0003_faulty_scorpion`, `0004_unknown_shotgun`) through the approved
runner.
5. Verify table ownership, RLS/FORCE RLS, grants, policies, roles, and the migration journal.
6. Close/revoke the migration window.
7. Only then configure the runtime `DATABASE_URL`.

Do not run unreviewed SQL against a managed database as part of this runbook.

## 4. Vercel project setup

1. Create/select the Vercel project and connect the correct repository branch.
2. Framework preset: Next.js.
3. Install command: `npm ci`.
4. Build command: `npm run build`.
5. Do not add a migration command to the build.
6. Add `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, and `DATABASE_URL` to the target
   Vercel environment only.
7. Use separate Preview and Production databases and Clerk instances where required. Never let
   Preview inherit the production runtime secret or production data.
8. Protect Preview deployments.

## 5. Deploy and verify

After an approved deployment:

1. Open `/sign-in` and sign in with a linked employee.
2. Confirm an unlinked Clerk account receives `/access-denied`.
3. Registry: register a test patient with synthetic local approval, search by hospital ID and name,
   open the profile, reload, and confirm persistence.
4. Registry: attempt a duplicate registration and confirm controlled duplicate review.
5. Doctor: find the patient, start an encounter, save a draft, reload, continue, finalize, and
   confirm the finalized record cannot be edited; verify addendum behavior and encounter close.
6. Department: view the authorized department, roster, edit permitted details, create a department
   only with hospital-level permission, and confirm cross-department denial.
7. Staff: provision only from an existing verified Clerk identity; assign a role/department; confirm
   duplicate linking and self-elevation are rejected; deactivate and confirm access denial.
8. Confirm no demo/synthetic patient records exist in Production.
9. Confirm logs contain no PHI, secrets, or connection strings.
10. Confirm the runtime database identity is restricted and migrations are not run at startup.

## 6. Rollback

- Roll back the Vercel deployment to the previous known-good build.
- Do not destroy or recreate the database.
- Use a reviewed forward-fix migration for schema issues.
- If a migration or data change is unsafe, stop traffic to the affected environment and follow the
  approved recovery process.

## 7. Bootstrap and staff provisioning

- Run `npm run bootstrap:admin` only from the controlled operations environment with
  `BOOTSTRAP_DATABASE_URL`, `BOOTSTRAP_CLERK_USER_ID`, `BOOTSTRAP_EMPLOYEE_NUMBER` and
  `CLERK_SECRET_KEY`.
- The script verifies Clerk identity, uses an advisory lock, refuses any existing system
  administrator, and audits the first-admin creation. There is no public bootstrap route.
- Use `/staff` only with an employee that has `employee.manage` and `role.manage`.
- Department administrators do not provision Clerk identities or assign system administrators.

## 8. Current limitations

- No deployment has been performed.
- External managed-database/platform administration and privacy approvals are outside this runbook.
- Autoscaling/pooler behavior under Vercel serverless concurrency has not been load-tested.
- Browser end-to-end sign-in depends on external Clerk configuration.







