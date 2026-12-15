# Vercel Deployment Runbook

**Status:** preparation only. No Vercel project, deployment, domain, or environment variable was
created or changed.

## 1. Current application facts

- Next.js 16.4.6 App Router, React 19.3.1, TypeScript 5.9.3.
- Node.js range in `package.json`: `>=20.9.0`; local/CI evidence uses `24.22.3`.
- No custom server, worker, database migration at startup, or Vercel-specific output mode.
- Routes: `/`, `/patients`, `/patients/new`, `/patients/[patientId]`,
  `/patients/[patientId]/edit`, `/doctor`, `/doctor/patients/[patientId]`, `/departments`,
  `/departments/[departmentId]`, `/staff`, `/sign-in/[[...sign-in]]`, `/access-denied`.
- `npm run build` passes locally.
- `npm run test:e2e` currently verifies unauthenticated browser boundaries; it is not a live Clerk
  authenticated suite.
- Runtime database settings are bounded in `src/server/db/connection-options.ts`; managed pooler
  validation is still required. `maxDuration` is intentionally not declared yet because the Vercel
  plan and measured durations are not approved.

## 2. Vercel project creation

In Vercel Dashboard:

1. **Add New → Project**.
2. Import the approved GitHub repository and branch.
3. Root directory: repository root.
4. Framework preset: **Next.js**.
5. Install command: `npm ci`.
6. Build command: `npm run build`.
7. Output: Next.js default `.next`.
8. Do not add a migration command to the build.
9. Configure Node.js `24.22.3` if available; otherwise use the supported LTS version after
   compatibility review.

## 3. Environment scopes

- **Development:** local only; no Vercel deployment.
- **Preview:** dedicated non-production database and dedicated Clerk non-production instance.
- **Production:** separate production database and Clerk production instance.

Preview must never inherit Production `DATABASE_URL`, `CLERK_SECRET_KEY`, migration or bootstrap
credentials. Configure variables per scope in **Project → Settings → Environment Variables**.

Exact names are in `VERCEL_ENVIRONMENT_VARIABLES.md`.

## 4. Database readiness

Before Preview:
- managed PostgreSQL version and role model verified;
- migrations replayed and RLS verified;
- Data API excluded;
- backup/PITR and restore status recorded.

The application does not run migrations at startup. Apply migrations through the controlled
`npm run db:migrate:status` / `npm run db:migrate` procedure in `SUPABASE_MIGRATION_RUNBOOK.md`.
The migration manifest and checksums must be approved before applying.

## 5. Clerk readiness

Before Preview:
- approved Clerk instance keys configured for the Preview scope;
- public sign-up disabled;
- allowed origins and redirects configured for the Preview hostname;
- `/sign-in` path verified;
- active-employee mapping and unlinked/inactive denial verified.

See `CLERK_PRODUCTION_SETUP_RUNBOOK.md`.

## 6. Deployment procedure

1. Complete `PRODUCTION_RELEASE_CHECKLIST.md` and obtain approval.
2. Build locally with the actual candidate commit/worktree content.
3. Configure Preview environment variables in Vercel.
4. Deploy through the approved Vercel workflow.
5. Do not deploy automatically from an unapproved branch or worktree.
6. Record the deployment URL and environment scope only after the deployment.
7. Do not run managed migrations as part of the deployment.

## 7. Post-deployment verification

1. `/sign-in` loads over HTTPS.
2. Unauthenticated protected URLs redirect to sign-in.
3. An unlinked Clerk user reaches `/access-denied`.
4. An active employee reaches the dashboard.
5. Registry, Doctor and Department access is limited by effective permissions.
6. Patient registration and persistence work with synthetic data only.
7. No synthetic/demo patient records are seeded into Production.
8. No PHI, secrets, tokens, or connection strings appear in logs or error responses.
9. Migration status and database ownership are unchanged by the deployment.
10. Verify the deployed environment points at its own database, not another environment.

## 8. Health and error behavior

There is no dedicated `/api/health` endpoint. The current health signal is the sign-in page and an
authenticated dashboard request. Do not add a public health endpoint that leaks database identity or
secrets without a separate review.

Next.js production error pages do not expose stack traces to the browser by default. Server logs and
Vercel function logs still require a production redaction/retention policy.

## 9. Rollback

- Use Vercel's deployment promotion/rollback to the prior known-good build.
- Do not delete or recreate the database.
- Use a reviewed forward-fix migration for schema defects.
- Follow `PRODUCTION_ROLLBACK_AND_RECOVERY.md`.

## 10. Remaining blockers

- Managed database role feasibility, RLS and migrations are not verified.
- Production Clerk configuration is not verified.
- Backup/PITR and restore evidence are missing.
- Preview database isolation is not configured.
- Live authenticated browser/UAT is not executed.
- Privacy/legal and release approvals are outstanding.

