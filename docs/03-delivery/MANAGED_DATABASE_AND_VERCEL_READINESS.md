> **HISTORICAL PHASE 2 SNAPSHOT.** Some application-state statements below predate the implemented V1.0 local application. The current production gate is V1_0_PRODUCTION_READINESS_REPORT.md.

# Managed Database and Vercel Readiness

**Status:** READINESS INVESTIGATION AND PREPARATION ONLY. No Supabase project, Vercel project,
production database, or production deployment has been created or contacted. This document does not
approve Gate 5, production use, or any deployment.
**Evidence date:** 2026-11-27.
**Scope:** Phase 2 of the D-HOIP MVP implementation programme.

## 1. Current application facts

Verified from the repository and local build:

| Fact | Evidence |
|---|---|
| Next.js | `16.4.6` (`package.json:19`) |
| React / React DOM | `19.3.1` (`package.json:21-22`) |
| TypeScript | `5.9.3` |
| Drizzle ORM / Kit | `0.45.4` / `0.31.11` |
| PostgreSQL driver | `postgres` `4.1.1` |
| Clerk SDK | `@clerk/nextjs` `7.10.6` |
| Declared Node.js range | `>=20.9.0` (`package.json:14`) |
| CI Node.js | `24.22.3` (`.github/workflows/ci.yml:69`) |
| Local Node.js observed | `v24.22.3` |
| Next.js configuration | Minimal `reactStrictMode` only (`next.config.ts:3-5`) |
| Middleware | `src/proxy.ts` uses `clerkMiddleware()` and standard matcher |
| Build | `npm run build` passed locally on 2026-11-27 |
| Typecheck | `npm run typecheck` passed locally on 2026-11-27 |
| Tests | `83 passed`, `9 skipped`, `0 failed` with the local PostgreSQL live suites enabled |

The application is a standard Next.js App Router deployment. It has no custom server, no separate
worker, and no required Vercel-specific output mode. Vercel can use the default Next.js framework
preset with `npm ci` and `npm run build`.

Current build routes:

```text
/                         dynamic
/_not-found               static
/access-denied            static
/api/stage-b/probe        dynamic, production-disabled
/patients                 dynamic
/patients/[patientId]     dynamic
/patients/new             dynamic
/sign-in/[[...sign-in]]   dynamic
Proxy (Middleware)
```

## 2. Exact environment-variable matrix

Only names that exist in the repository or are explicitly documented for the Clerk SDK are listed.
â€œConsumedâ€ means the current project code reads the variable directly. A variable marked â€œnot
consumedâ€ must not be treated as mandatory or added to production merely because another design
document mentions it.

| Variable | Purpose | Environment | Secret? | Value obtained from | Consumed by current code? | Mandatory? |
|---|---|---|---|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk browser/public key | Local, Preview, Production | No; public | Clerk Dashboard, selected instance | Yes: `src/server/auth/clerk-config.ts:3`, `src/components/auth/UserMenu.tsx:6` | Yes for authentication |
| `CLERK_SECRET_KEY` | Clerk server secret | Local, Preview, Production server only | Yes | Clerk Dashboard, selected instance | Yes: `src/server/auth/clerk-config.ts:4` | Yes for authentication |
| `DATABASE_URL` | Runtime PostgreSQL connection | Local, Preview, Production server only | Yes | Managed database runtime/pooler connection | Yes: `src/server/db/client.ts:11` | Yes for database-backed features |
| `MIGRATION_DATABASE_URL` | Migration-only PostgreSQL connection | Controlled CI/operations shell; never Vercel runtime | Yes | Managed database direct/migration connection | Yes: `drizzle.config.ts:3` | Yes for migrations; no for application runtime |
| `NODE_ENV` | Runtime mode | All environments | No | Next.js / Vercel platform | Yes: `src/modules/patient-registry/server/preview-guard.ts:12` | Platform-managed |
| `TEST_DATABASE_URL` | Restricted disposable test database | Local/test only | Yes | Local test cluster or isolated test project | Yes: live test files | No; required only for live DB tests |
| `TEST_DATABASE_ADMIN_URL` | Disposable test setup/truncate identity | Local/test only | Yes | Local test cluster or isolated test project | Yes: live test files | No; required only for live DB tests |
| `ALLOW_DESTRUCTIVE_DB_TESTS` | Explicit truncation opt-in | Local/test only | No | Test operator | Yes: live test files | No; must be `1` only for isolated test databases |
| `STAGE_B_LIVE_TESTS` | Enables synthetic Stage B live probe | Local/test only | No | Test operator | Yes: `src/server/db/stage-b-live.test.ts:14` | No |
| `PATIENT_PREVIEW_ENABLED` | Obsolete test switch | Test only | No | Test code | Only `preview-guard.test.ts`; no runtime effect | No; do not set in deployed environments |
| `PATIENT_PREVIEW_MODE` | Obsolete test switch | Test only | No | Test code | Only `preview-guard.test.ts`; no runtime effect | No; do not set in deployed environments |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | Clerk sign-in path convention | Local, Preview, Production | No; public | Clerk SDK configuration | Not directly referenced in project code; routing is explicit via `<SignIn routing="path" path="/sign-in" />` | Optional |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | Clerk post-sign-in fallback | Local, Preview, Production | No; public | Clerk SDK configuration | Not directly referenced in project code | Optional |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | Clerk post-sign-up fallback | Local, Preview, Production | No; public | Clerk SDK configuration | Not directly referenced in project code | Optional |
| `NEXT_PUBLIC_APP_URL` | Application URL helper | Not currently used | No; public | Would require application code support | No | Do not set until code consumes it |
| Supabase project URL / anon key | Supabase Data API only | Not an application dependency | Anon key is public but still not an app credential | Supabase project settings | No | Not used by D-HOIP; keep Data API closed |
| Supabase service-role key | Supabase administrative bypass | Never in application | Yes | Supabase project settings | No | Prohibited |
| Vercel system variables | Platform metadata | Vercel | Platform-defined | Vercel | No application dependency identified | Platform-managed |

### 2.1 Public-variable audit

Only `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` is a `NEXT_PUBLIC_` value in application code. It is the
Clerk publishable key and is intended to be public.

No server secret is prefixed `NEXT_PUBLIC_`. `CLERK_SECRET_KEY`, `DATABASE_URL`, and
`MIGRATION_DATABASE_URL` are server-only. `MIGRATION_DATABASE_URL` is referenced only by
`drizzle.config.ts`, not by the Next.js runtime.

## 3. Managed PostgreSQL readiness

### 3.1 Project separation

Use separate managed PostgreSQL projects for:

1. Non-production development/preview.
2. Production.

Do not let Preview deployments use the production database. Do not share the unrestricted
production runtime credential with Preview.

### 3.2 Connection model

| Purpose | Connection | Identity | Pooling |
|---|---|---|---|
| Next.js runtime | Managed PostgreSQL runtime URL | `dhoip_app` | Transaction pooler where supported; `prepare: false` already set in `src/server/db/client.ts:18` |
| Migrations | Direct/session connection only; `session_user=dhoip_migrator`; no `authenticator` or application pooler | `dhoip_migrator` | Direct connection kept outside the application runtime |
| Bootstrap | Restricted platform/administrator session | Approved bootstrap identity | One-time bootstrap only |
| Tests | Disposable test database | `dhoip_app` plus separate admin identity | Local/isolated only |

`src/server/db/client.ts` opens one pooled client per application process with `max: 1` and
`prepare: false`. This is compatible with a transaction-pooled runtime connection in principle, but
the following must be verified against the selected managed database:

- pooler mode and port;
- TLS requirement and certificate behaviour;
- maximum connections per app instance and expected Vercel concurrency;
- transaction semantics with `SET LOCAL ROLE authenticated`;
- cold-start and connection-reuse behavior;
- whether the pooler preserves transaction-local settings.

### 3.3 Required database properties

- PostgreSQL major version must be recorded for each project before applying PG17-specific SQL.
- SSL/TLS must be required for all non-local connections.
- The runtime role must be `dhoip_app`, with `NOBYPASSRLS`, `NOSUPERUSER`, `NOCREATEDB`,
  `NOCREATEROLE`, and no ownership of application objects.
- The runtime role may `SET ROLE authenticated`; it must not `SET ROLE dhoip_owner`.
- `MIGRATION_DATABASE_URL` must use a separate identity and must never be available to the Next.js
  runtime or Preview deployments.
- The Supabase Data API must not expose the `dhoip` or `drizzle` schemas.
- No Supabase Auth identity, `auth.uid()`, anon key, or service-role key is used for application
  authorization.
- Backups, point-in-time recovery, and restore drills must be approved and evidenced before
  production data is accepted.

### 3.4 Deployment sequence

1. Confirm the target project ID, region, environment, and PostgreSQL version.
2. Run the read-only preflight from `database/00-preflight/`.
3. Create or verify `authenticated`, `anon`, `dhoip_owner`, `dhoip_app`, and `dhoip_migrator`.
4. Pre-create `dhoip` and `drizzle` schemas owned by `dhoip_owner`.
5. Open a timed migration window for `dhoip_migrator` to `SET ROLE dhoip_owner`.
6. Apply the reviewed Drizzle migrations or the equivalent manual package.
7. Run `database/09-verification/` read-only.
8. Revoke the timed owner membership.
9. Verify Data API exclusion and runtime-role restrictions.
10. Set `DATABASE_URL` in Vercel only after verification.

Do not run migrations in the Vercel build command or application runtime.

## 4. Vercel readiness

### 4.1 Project configuration

| Setting | Recommended value | Evidence / note |
|---|---|---|
| Framework preset | Next.js | Standard App Router project |
| Install command | `npm ci` | Matches CI |
| Build command | `npm run build` | Passed locally; CI uses the same |
| Output | Next.js default `.next` | No custom output directory |
| Node.js | `24.22.3` to match CI, after confirming the runtime is available in Vercel | CI pins `24.22.3`; `package.json` allows `>=20.9.0` |
| Root directory | Repository root | No monorepo nesting detected |
| Environment variables | Separate Production, Preview, Development scopes | See matrix |
| Deployment protection | Enable for Preview and any non-production deployment | Prevent unauthenticated access |

### 4.2 Environment scopes

| Environment | Database | Clerk | Data | Secrets |
|---|---|---|---|---|
| Local | Disposable PG17.12 | Clerk development | Synthetic only | Ignored local environment |
| Preview | Dedicated non-production managed database | Clerk development | Synthetic only | No production secrets |
| Production | Separate production managed database | Clerk production | Real data only after approvals | Production-scoped secrets only |

Preview deployments must not inherit production `DATABASE_URL`, `CLERK_SECRET_KEY`, or
`MIGRATION_DATABASE_URL`. Vercel environment-variable scoping must be verified in the project
settings before the first deployment.

### 4.3 GitHub integration

1. Connect the GitHub repository to a new Vercel project after approval.
2. Keep the production branch restricted; use pull requests and reviewed merges.
3. Configure Preview deployments for non-production branches.
4. Add environment variables per scope; never paste secret values into source, documentation, or
   build logs.
5. Confirm the build uses `npm ci` and `npm run build`.
6. Confirm the deployment does not run migrations.
7. Record the deployment URL and environment inventory only after an approved deployment.

No deployment has been performed.

## 5. Current production blockers

These are verified code and process gaps, not speculative concerns:

1. **Patient routes and actions are disabled in production.**
   `src/modules/patient-registry/server/actions.ts:44,62` calls
   `assertPatientPreviewEnabled()`; `src/modules/patient-registry/server/preview-guard.ts:14`
   returns false when `NODE_ENV === "production"`. The `/patients`, `/patients/new`, and
   `/patients/[patientId]` pages also call `isPatientPreviewEnabled()` and return `notFound()` in
   production. The persistent database-backed registry therefore cannot be used in production
   until this preview guard is removed or replaced with an appropriate real-data eligibility check.

2. **Synthetic UI and data remain.**
   `src/components/patients/SyntheticNotice.tsx`, `src/lib/demo-data.ts`, the dashboard synthetic
   metrics, and the in-memory `SyntheticPatientRepository` in
   `src/modules/patient-registry/server/repository.ts` are still present. They must be separated
   from operational production paths in Phase 6.

3. **Authorization is still broad.**
   Patient RLS currently allows any active employee to read and write patient rows. Per-patient,
   per-department, and per-encounter authorization is not implemented. This is not production-ready
   for clinical data.

4. **Staff administration is not a UI module.**
   Employees, roles, permissions, and departments still require controlled SQL provisioning. Phase 4
   is not implemented.

5. **Clinical encounters are not implemented.**
   Phase 5 is not started. The current `/patients/[patientId]` page is a registry profile, not a
   longitudinal clinical workspace.

6. **Production Clerk configuration is not verified.**
   Phase 3 is not started. Development Clerk readiness and production key separation remain to be
   evidenced.

7. **No managed environment exists.**
   No Supabase or Vercel project has been created or contacted. The matrix above is preparation, not
   deployment evidence.

8. **Preview isolation remains unresolved.**
   The exact preview database mechanism must be selected and verified; Preview must not share
   unrestricted mutable data with staging or production.

## 6. Verification checklist before any deployment

- [ ] Target environment and project identity confirmed in writing.
- [ ] PostgreSQL version, role attributes, and RLS behavior recorded.
- [ ] `DATABASE_URL` uses `dhoip_app`, not an owner, superuser, `service_role`, or `BYPASSRLS` role.
- [ ] `MIGRATION_DATABASE_URL` absent from Vercel runtime and Preview.
- [ ] No secret is exposed through `NEXT_PUBLIC_`.
- [ ] `npm ci`, `npm run typecheck`, `npm test`, and `npm run build` pass in CI.
- [ ] Production patient preview guard removed or replaced with an approved real-data control.
- [ ] Synthetic fixtures and demo data excluded from production.
- [ ] Per-patient/department/encounter authorization evidenced.
- [ ] Clerk production instance, allowed origins, redirect URLs, and disabled sign-up verified.
- [ ] Backup and restore drill completed for the target database.
- [ ] Deployment reviewed and explicitly approved by the project owner.

## 7. Exact next action

Obtain approval and access for a **non-production** managed PostgreSQL project, record its PostgreSQL
version and role capabilities read-only, then repeat the local bootstrap and verification sequence
against that project. Do not create the production project, set production secrets, or deploy until
the production blockers in Section 5 are closed and deployment is explicitly approved.

## 8. Phase 3A preflight status â€” 2026-11-27

**Status:** BLOCKED BEFORE BOOTSTRAP. No roles, schemas, ownership changes, migrations, or SQL writes
were executed.

Verified read-only against the configured non-production project:

- The runtime URL and the Supabase project URL resolve to the same project reference.
- PostgreSQL is `17.12` on `aarch64-unknown-linux-gnu`.
- The runtime identity is `dhoip_app`, with login, `noinherit`, and `nobypassrls`.
- `dhoip_app` is a member of `authenticated` but not `dhoip_owner`.
- The `dhoip` schema exists and is owned by `postgres`.
- The Stage B tables, indexes, policies, grants, RLS, and forced RLS remain present.
- No patient or staff tables exist; the `drizzle` schema is absent.
- `dhoip_owner` and `dhoip_migrator` do not exist.
- `MIGRATION_DATABASE_URL` is absent from `.env.local`.
- No project-administrator credential was found in `.env.local`, local `pgpass`, or the available
  Supabase CLI session. The CLI session is authenticated to a different project and cannot manage
  the configured target.

Required unblocking input: a secure local project-administrator connection for the configured
target, or equivalent access to its SQL Editor, so the approved roles and ownership changes can be
created. `MIGRATION_DATABASE_URL` must be added only after the migration identity is created and its
connection is verified.



