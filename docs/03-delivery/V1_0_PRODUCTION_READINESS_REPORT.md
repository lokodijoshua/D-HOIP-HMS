# D-HOIP V1.0 - Production Readiness Report

**Date:** 2026-11-28
**Branch:** `feature/v1.0-patient-registry-encounter`
**Status:** local release candidate prepared; **not production-ready**; no managed deployment.

## 1. Verdict

# NOT READY

The application is locally functional and passes its current automated checks. Controlled Vercel
Preview is still blocked by unverified managed database role feasibility, unconfigured production
Clerk/Preview settings, no backup/PITR or restore evidence, no live authenticated browser/UAT, and no
managed migration approval.

## 2. Completed local remediation

| Item | Evidence | Status |
|---|---|---|
| Doctor requires an active department | `requireClinicalDepartment`; Doctor page and staff validation | Verified locally |
| Trial Doctor D2C-002 assigned to OPD | `dhoip_trial` employee/role/department and audit query | Verified locally |
| Registration identity verification and audit | `patient.identity.verified`; verified status for new registrations; legacy verification action | Verified locally |
| Duplicate outcome wording | `registration-progress.ts` and tests; explicit unfinished/search state | Verified locally |
| Permission-filtered navigation and dashboard actions | `visibleNavigationGroups`; server-derived permission keys | Verified locally |
| Session revocation on employee deactivation | `src/server/auth/clerk-sessions.ts`; `setEmployeeStatus`; retry UI and tests | Verified locally |
| Deactivation remains effective if Clerk fails | Database status commits before Clerk call; warning and audit path tested | Verified locally |
| Reactivation cannot reuse sessions created while inactive | Reactivation revokes Clerk sessions again before activating | Verified locally |
| Safe client-visible errors | `src/app/error.tsx`, `src/app/global-error.tsx`; digest-only references | Verified locally |
| Corrupted UI text | Registration, search, and profile components corrected | Verified locally |

Unverified claims:

- Live Clerk-authenticated browser access for the trial Doctor after OPD assignment.
- Live authenticated verification of navigation, registration, or session revocation.
- Production logging behavior, log retention, and managed environment behavior.
- The 3 Playwright tests are unauthenticated boundary tests, not live Clerk E2E.

## 3. Session-revocation behavior

1. Deactivation commits `status = inactive` and `session_invalid_before`, then calls Clerk.
2. Active and pending Clerk sessions are revoked; ended sessions are ignored.
3. A Clerk failure does not reactivate access. The employee remains inactive, the administrator sees
   a warning, and a safe audit event is written.
4. Reactivation always revokes Clerk sessions again before setting the employee active. This prevents
   a session created while the employee was inactive from becoming valid.
5. If revocation fails, reactivation is rejected and the UI offers **Retry session revocation**.
6. Legacy inactive employees with no revocation evidence are treated as revocation-pending.

The production Clerk API behavior, pagination limits, and managed rate limits are not verified
against a production instance.

## 4. Security and release review

### Clerk

Ready in code: ClerkProvider, sign-in route, middleware/layout protection, server-side subject
verification, active employee mapping, role/permission checks, and post-deactivation session
revocation.

External blockers:

- production/Preview Clerk instance and keys are not configured;
- public sign-up must be disabled in Clerk; the app has no code-level sign-up route, but the Clerk
  UI can link to sign-up depending on instance settings;
- allowed origins and redirect URLs for the approved domain are not configured;
- no Clerk webhook exists, so no webhook-based lifecycle synchronization is claimed.

### Supabase/managed PostgreSQL

Local evidence exists for PostgreSQL 17.12, migrations `0000`-`0004`, RLS/FORCE RLS, grants,
transaction-scoped claims, and role-based tests.

Unresolved:

- `dhoip_app`, `dhoip_owner`, and `dhoip_migrator` feasibility on managed Supabase;
- the platform-admin channel for owner creation, schema ownership, and timed migration membership;
- implicit creator-ADMIN removal and `REVOKE ... GRANTED BY` behavior;
- managed RLS/FORCE RLS and policy behavior;
- runtime transaction-pooler compatibility with `SET LOCAL ROLE`;
- Data API exclusion for `dhoip` and `drizzle`;
- clean managed migration replay and migration-journal ownership;
- first-admin bootstrap through managed credentials;
- backup, PITR, and restore evidence.

### Vercel

Local build passes. Preview/Production environment scopes, managed pooler behavior, Vercel runtime
secret isolation, cold-start/connection lifecycle, and live authenticated deployment behavior are not
verified.

### Logging and privacy

The current application code does not log patient search terms or clinical details. The only
application `console.info` is the bounded Stage B diagnostic. Error boundaries expose only a short
digest, not exception text. Next.js/Vercel framework logs are not production logging evidence.
Patient/encounter UUIDs appear in route paths and may appear in access logs; production redaction and
retention are required.

## 5. Environment inventory

See `VERCEL_ENVIRONMENT_VARIABLES.md` for the complete table. Summary:

| Variable | Scope | Public? | Secret? | Vercel runtime |
|---|---|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Runtime | Yes | No | Yes |
| `CLERK_SECRET_KEY` | Runtime server | No | Yes | Yes (server only) |
| `DATABASE_URL` | Runtime server | No | Yes | Yes (server only) |
| `MIGRATION_DATABASE_URL` | Migration only | No | Yes | No |
| `BOOTSTRAP_DATABASE_URL` | Bootstrap only | No | Yes | No |
| `BOOTSTRAP_CLERK_USER_ID` | Bootstrap only | No | Sensitive identifier | No |
| `BOOTSTRAP_EMPLOYEE_NUMBER` | Bootstrap only | No | No | No |
| `TEST_DATABASE_URL` | Local/test | No | Yes | No |
| `TEST_DATABASE_ADMIN_URL` | Local/test | No | Yes | No |
| `ALLOW_DESTRUCTIVE_DB_TESTS` | Local/test | No | No | No |
| `STAGE_B_LIVE_TESTS` | Local/test | No | No | No |

## 6. Migration status

Local replay:

- `0000_foundation`
- `0001_foundation_security`
- `0002_optimal_human_robot`
- `0003_faulty_scorpion`
- `0004_unknown_shotgun`

The `0004` migration adds `employees.session_invalid_before` and
`employees.sessions_revoked_at`; it does not backfill existing rows.

A tracked controlled runner now exists at `scripts/db/migrate.mjs`, with
`npm run db:migrate:status` and `npm run db:migrate`. It verifies exact SHA-256 approvals in
`scripts/db/approved-migrations.json`, verifies the journal prefix, uses a database advisory lock,
applies pending migrations transactionally, and verifies final schema/journal/object ownership. The
five existing migrations are an explicit legacy baseline in the approval manifest; future migrations
must carry `-- DHOIP-REVIEWED-MIGRATION` and a new exact-checksum approval entry.

`0004_unknown_shotgun.sql` currently starts with a UTF-8 BOM. The tracked runner normalizes that
encoding marker while preserving the approved raw-file checksum; `drizzle-kit migrate` may not.
The file was not rewritten during this work.

Managed status: **not applied; not approved**. `dhoip_trial` is a known inconsistent trial state:
it has the `0004` columns but no Drizzle journal. It was not modified or repaired.

## 7. Actual local checks

| Check | Result |
|---|---|
| `npm run typecheck` | PASS |
| `npm test` with disposable live DB variables | **120 passed, 9 skipped, 0 failed**; 21 files passed, 1 skipped |
| `npm test` without live DB variables | **90 passed, 39 skipped, 0 failed**; 15 files passed, 7 skipped |
| `npm run build` | PASS |
| `npm run test:e2e` | **3 passed** (unauthenticated browser boundary) |
| `npm run lint` | **NOT AVAILABLE** (`Missing script: "lint"`) |
| `npx drizzle-kit check` | PASS |
| Fresh local migration run through tracked runner | PASS; 5 applied, 17 tables |
| Upgrade local migration run `0000`-`0003` -> `0004` | PASS; 4 applied then 5 applied |
| Migration journal tamper test | PASS (fail-closed checksum mismatch) |
| `git diff --check` | PASS (CRLF conversion warnings only) |

The 9 skipped tests in the live-enabled run are the intentionally gated Stage B synthetic probe
suite; 39 skips in the no-live run are all live-database suites plus the 9 Stage B tests. These local
checks do not establish managed database, production Clerk, Vercel, or production logging readiness.

## 8. Deployment package

- `VERCEL_DEPLOYMENT_RUNBOOK.md`
- `VERCEL_ENVIRONMENT_VARIABLES.md`
- `SUPABASE_PRODUCTION_SETUP_RUNBOOK.md`
- `SUPABASE_ROLE_AND_SECURITY_VALIDATION.md`
- `SUPABASE_MIGRATION_RUNBOOK.md`
- `SUPABASE_BACKUP_AND_RESTORE_RUNBOOK.md`
- `CLERK_PRODUCTION_SETUP_RUNBOOK.md`
- `CUSTOM_DOMAIN_SETUP_RUNBOOK.md`
- `FIRST_PRODUCTION_ADMIN_RUNBOOK.md`
- `AUTHENTICATED_HOSPITAL_UAT_RUNBOOK.md`
- `PRODUCTION_RELEASE_CHECKLIST.md`
- `PRODUCTION_ROLLBACK_AND_RECOVERY.md`
- `PRODUCTION_INCIDENT_RESPONSE.md`
- `MANUAL_PRODUCTION_ACTION_PLAN.md`
- `PRODUCTION_REMEDIATION_REPORT.md`
- `LOGGING_AND_PRIVACY_POLICY.md`
- `UI_TEXT_AND_BUTTON_AUDIT.md`
- `V1_0_PRODUCTION_READINESS_REPORT.md`

These are preparation documents. They do not authorize a deployment or managed SQL.

## 9. Human approvals required

1. Supabase/platform administrator for role, schema, ownership, and migration feasibility.
2. Database/security approval for RLS, grants, and the timed migration window.
3. Backup/PITR and successful restore-drill approval.
4. Data API exclusion approval and verification.
5. Clerk production/Preview instance and authentication-policy approval, including disabled sign-up,
   allowed origins, and session-revocation behavior.
6. Domain/DNS approval and change window.
7. Privacy/DPIA, retention, residency, processor, and real-data approval.
8. Vercel project ownership, environment-scope review, and deployment approval.
9. Named release approval after authenticated UAT.

## 10. Final statement

The application is a credible local release candidate. The production gate is not met. The next
action is a controlled, non-production managed environment review and migration/bootstrap approval,
not a production Preview deployment.

## 11. Vercel Deployment Readiness Investigation

**Investigation date:** 2026-11-28
**Mode:** read-only source, configuration, local database metadata, and local build inspection.
No code, remote infrastructure, secret, environment variable, Clerk setting, Supabase setting, or
deployment was changed.

### 11.1 Executive assessment

| Finding | Classification | Evidence |
|---|---|---|
| The application is a standard Next.js App Router project with no custom server, worker, or startup migration | VERIFIED | `package.json`, `next.config.ts`, `src/app/**` |
| `npm run build` succeeds locally with the current worktree | VERIFIED | Latest local build output; all workspace routes dynamic |
| The local application has functioning unit/integration coverage and live-DB coverage | VERIFIED | Live-DB run: 120 passed, 9 skipped; offline run: 90 passed, 39 skipped |
| The local disposable trial database has migration `0004` applied | VERIFIED | `dhoip_trial.employees.session_invalid_before` and `sessions_revoked_at` present; 17 tables, 16 FORCE RLS |
| The local trial database has no Drizzle migration journal | VERIFIED | `to_regclass('drizzle.__drizzle_migrations')` returned null; direct replay was used |
| Managed Supabase role, ownership, pooler, RLS and Data API behavior is proven | UNVERIFIED | No managed connection or SQL was permitted |
| A production Clerk instance, domains, sign-up policy, and revocation behavior is proven | UNVERIFIED | No Clerk production change or authenticated UAT |
| A controlled production migration runner is integrated in tracked source | BLOCKED / REQUIRED CHANGE | Only the Git-ignored local runner exists; historical migrations lack its review marker |
| The application can be described as production-ready | BLOCKED | See Section 11.4 and final verdict |

The local-to-Vercel direction is technically plausible because the app uses Next.js server routes,
server actions, a Node PostgreSQL driver, and request-scoped database identity. The local evidence
does not establish that Vercel's serverless lifecycle and managed Supabase's pooler preserve those
assumptions. A controlled Preview is still blocked by the database and identity gates below.

### 11.2 Verified current local state

| Item | Verified state | Classification |
|---|---|---|
| Branch / HEAD | `feature/v1.0-patient-registry-encounter` / `0a01240` | VERIFIED |
| Worktree | Large pre-existing uncommitted change set; no staging, commit, or reset performed | VERIFIED |
| Node / npm | Node `v24.22.3`, npm `11.19.1`; `engines.node >=20.9.0` | VERIFIED |
| Framework | Next.js `16.4.6`, React `19.3.1`, TypeScript `5.9.3` | VERIFIED |
| Database driver | `postgres` `4.1.1` with Drizzle `0.45.4` | VERIFIED |
| Authentication | `@clerk/nextjs` `7.10.6`, Clerk middleware in `src/proxy.ts`, root `ClerkProvider` | VERIFIED |
| Runtime DB construction | Module-level `postgres(...)` with `max: 1`, `prepare: false` in `src/server/db/client.ts` | VERIFIED |
| Transaction identity | `set_config(..., true)` claims followed by `SET LOCAL ROLE authenticated` in `src/server/db/transaction.ts` | VERIFIED |
| RLS | 16 of 17 `dhoip` tables have ENABLE and FORCE RLS locally; `hospital_id_sequences` is the intentional exception | VERIFIED |
| Migration set | `0000`-`0004` present; journal has five entries; `0004` adds two nullable employee timestamps | VERIFIED |
| Local migration application | `dhoip_trial` has `0004` columns but no Drizzle journal table | VERIFIED |
| Build routes | All workspace routes are dynamic; `/access-denied` and `/_not-found` are static; `/api/stage-b/probe` is dynamic and production-disabled | VERIFIED |
| Persistent local-server assumptions | No production code found using `fs`, `path`, `process.cwd`, child processes, or startup workers | VERIFIED |
| Server actions | Patient, clinical, department, and staff actions are server actions; no write API route was found | VERIFIED |
| Error boundaries | Root/global error boundaries expose only a short digest | VERIFIED |
| Logging | No application console logging of patient/clinical payloads found; Stage B diagnostic is development-only | VERIFIED |
| Lint | No `lint` script is defined | VERIFIED |
| Current non-live test run | 90 passed, 39 skipped; live DB suites skip without `TEST_DATABASE_URL` | VERIFIED |
| Current live-enabled run | 120 passed, 9 skipped, 0 failed | VERIFIED |

Implemented workflows that are ready for deployment testing, not production approval:

- sign-in/sign-out through Clerk;
- controlled first-administrator bootstrap CLI (local only; managed execution not run);
- employee provisioning and role/department assignment;
- department creation, update, deactivation, roster and audit;
- patient registration and hospital-ID allocation;
- patient search, duplicate review, identity verification and contact update;
- doctor workspace, encounter start, draft save, finalization, addendum and closure;
- patient encounter history;
- permission-filtered navigation and server-side direct URL checks;
- employee deactivation/reactivation and Clerk session revocation with retry;
- audit tables and audit views.

Incomplete or unverified functionality:

- managed first-admin bootstrap;
- production Clerk sign-in and session revocation;
- authenticated browser UAT in a deployed environment;
- managed database RLS/FORCE RLS and pooler behavior;
- backup/PITR restore;
- production logging/redaction policy;
- lint/format CI coverage.

### 11.3 Vercel compatibility findings

| Finding | Classification | Assessment |
|---|---|---|
| Next.js 16.4.6 is accepted by Vercel's current Next.js framework preset | UNVERIFIED | Local build is verified; Vercel's supported-version policy must be confirmed before deployment |
| Node.js `>=20.9.0` is compatible with the selected Vercel Node runtime | UNVERIFIED | Local and CI use 24.22.3; select and record a supported Vercel LTS |
| No custom server, filesystem dependency, or long-lived worker is required | VERIFIED | Source inspection found no production `fs`/`path`/child-process use |
| Middleware uses the Edge runtime and does not open a database connection | VERIFIED | `src/proxy.ts` imports Clerk middleware and environment checks only |
| Application pages and server actions use the Node.js runtime by default | VERIFIED | No conflicting route runtime declaration; `postgres` and `node:crypto` are server-only |
| Workspace routes are request-time dynamic and do not expose patient data in static output | VERIFIED | `export const dynamic = "force-dynamic"` on workspace pages; build route table |
| `/access-denied` is static and does not query the database | VERIFIED | Page source and build output |
| Server action payload size is within the default limit for current forms | UNVERIFIED | No explicit `serverActions.bodySizeLimit`; current forms are small, but no deployed test |
| Server action and route-handler duration fits the selected Vercel plan | UNVERIFIED / REQUIRED CHANGE | No `maxDuration` is set; Clerk session revocation can make multiple remote API calls |
| A warm module-level PostgreSQL client behaves correctly across Vercel freezes and cold starts | UNVERIFIED | `max: 1` limits per-instance concurrency; no idle/lifetime tuning is present |
| Multiple Vercel instances exhaust Supabase connections | UNVERIFIED | Requires transaction-pooler load test and connection observability |
| The instrumented build has no unexpected static-generation database access | VERIFIED | Build completed without a database connection; all data routes are dynamic |
| Public browser environment values are inlined at build time | VERIFIED | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` is consumed by client and server config |

Vercel-specific risks:

1. **Function duration:** no route declares `maxDuration`; `revokeAllClerkSessions` loops up to 50
   pages of Clerk API calls. A slow Clerk response combined with a cold start can approach a low-tier
   function limit. REQUIRED CHANGE: measure the worst-case path, then set an explicit route duration
   appropriate to the approved Vercel plan.
2. **Connection lifecycle:** `max: 1` is safe against per-instance connection multiplication but
   serializes database work. The client has no explicit idle timeout or maximum lifetime. REQUIRED
   CHANGE (after pooler validation): configure serverless-appropriate lifecycle settings and verify
   recovery after a frozen/dropped connection.
3. **Build-time configuration:** `isClerkConfigured()` is evaluated while rendering; the publishable
   key is a build-time public value and the secret must be available to the server/build scope
   selected by Vercel. The exact Vercel scope must be tested rather than inferred.
4. **Preview protection:** Vercel Deployment Protection can intercept Clerk redirects or `/__clerk`
   routes. Manual Preview verification is required; this is not a code defect.

### 11.4 Supabase managed-database blockers

| Area | Finding | Classification |
|---|---|---|
| Vercel network path | Vercel generally requires an IPv4-reachable pooler or an approved IPv4 add-on; direct Supabase database hosts may be IPv6-only | BLOCKED / UNVERIFIED |
| Connection mode | Use of the transaction pooler (typically port `6543`) is plausible because the code uses only transaction-local settings and disables prepared statements | UNVERIFIED |
| Session pooler / direct connection | Compatibility with `SET LOCAL ROLE` is not tested | UNVERIFIED |
| Transaction identity | `set_config(..., true)` and `SET LOCAL ROLE` are transaction-scoped; no cross-request identity leak was found by inspection | VERIFIED locally; UNVERIFIED managed |
| Pooler identity leak | Whether the managed pooler resets session state and role after every transaction | UNVERIFIED |
| Runtime role | `dhoip_app` must be a login role, a member of `authenticated`, non-superuser, non-`BYPASSRLS`; local membership exists | VERIFIED locally; UNVERIFIED managed |
| Owner role | `dhoip_owner` must be a non-login object owner; migrations do not create it | BLOCKED |
| Migrator role | `dhoip_migrator` needs a timed, non-admin, non-inherited, `SET`-capable `dhoip_owner` membership | BLOCKED |
| Schemas | `dhoip` and `drizzle` schemas and their ownership must be created before migrations; migrations do not create schemas | BLOCKED |
| Migration journal | Must be owned by `dhoip_owner`; local trial has no journal, so local replay is not managed evidence | VERIFIED locally / BLOCKED managed |
| RLS/FORCE RLS | Locally 16/17 tables enforce both; managed behavior and `authenticated` role semantics are unverified | UNVERIFIED |
| Data API | `dhoip` and `drizzle` must be excluded from PostgREST/Data API exposure; dashboard and network evidence are absent | BLOCKED |
| TLS | Managed endpoints require TLS; connection strings must be validated without exposing values | UNVERIFIED |
| Connection exhaustion | Pooler limits, per-instance `max: 1`, concurrency, and cold-start behavior are untested | UNVERIFIED |
| Backup/PITR | No managed backup, RPO/RTO, or restore evidence | BLOCKED |

The core Supabase risk is not the application SQL. It is whether the managed platform can provide the
exact three-role ownership model without excessive platform privileges, and whether the chosen pooler
preserves transaction-local role/claim isolation.

### 11.5 Clerk configuration blockers

| Finding | Classification | Assessment |
|---|---|---|
| Clerk development, Preview and Production instances are separated | UNVERIFIED | No production/Preview instance was inspected |
| Production/Preview keys are scoped to the correct Vercel environment | BLOCKED | Manual Vercel/Clerk work |
| Public sign-up is disabled | BLOCKED | Clerk Dashboard setting; the app has no code-level sign-up route |
| Allowed origins and redirect URLs cover the approved HTTPS hosts | BLOCKED | No domain/redirect evidence |
| `/sign-in` routing is explicit | VERIFIED | `src/app/sign-in/[[...sign-in]]/page.tsx` uses `routing="path"` |
| Middleware and workspace layout both require authentication | VERIFIED | `src/proxy.ts`, `src/app/(workspace)/layout.tsx` |
| Unlinked or inactive Clerk users are denied | VERIFIED | Employee mapping and inactive checks; unauthenticated boundary tests |
| Deactivation revokes Clerk sessions | VERIFIED locally | `src/server/auth/clerk-sessions.ts`, service tests |
| Revocation failure remains safe and retryable | VERIFIED locally, with an action-layer gap below | Service tests; UI retry path |
| Production Clerk API pagination, rate limits, and token behavior | UNVERIFIED | No production instance test |
| A webhook is required for employee lifecycle | NOT REQUIRED by current design | Database employee mapping is authoritative; no webhook route exists |
| Webhook-based reconciliation is implemented | NOT IMPLEMENTED | Do not claim it exists |
| A live authenticated browser session has been tested | UNVERIFIED | Playwright suite is unauthenticated only |

Required Clerk work is configuration-first; no Clerk production setting was changed during this
investigation.

### 11.6 Environment-variable inventory

Values are intentionally omitted.

| Name | Purpose | Classification | Development | Preview | Production | Vercel runtime |
|---|---|---|---|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk browser/public configuration | Public build-time value | Yes | Dedicated non-prod | Production instance | Yes |
| `CLERK_SECRET_KEY` | Clerk server/backend API authentication | Secret server runtime | Yes | Dedicated non-prod | Production instance | Yes; never public |
| `DATABASE_URL` | Restricted `dhoip_app` runtime connection through the approved pooler | Secret server runtime | Local disposable | Dedicated Preview DB | Production DB | Yes |
| `MIGRATION_DATABASE_URL` | `dhoip_migrator` migration-only connection | Secret migration-only | Local/controlled shell | Controlled migration job | Controlled migration job | Never |
| `BOOTSTRAP_DATABASE_URL` | One-time first-admin bootstrap channel | Secret migration/bootstrap-only | Local disposable | Controlled bootstrap only | Controlled bootstrap only | Never |
| `BOOTSTRAP_CLERK_USER_ID` | Verified Clerk identity for first admin | Sensitive operational identifier | Optional local | One-time | One-time | Never |
| `BOOTSTRAP_EMPLOYEE_NUMBER` | Hospital employee number for first admin | Operational value | Optional local | One-time | One-time | Never |
| `NODE_ENV` | Runtime mode | Platform-managed | Local | Vercel | Vercel | Platform-managed |
| `TEST_DATABASE_URL` | Restricted test database | Secret test-only | Yes | No | No | Never |
| `TEST_DATABASE_ADMIN_URL` | Disposable test setup/truncate | Secret test-only | Yes | No | No | Never |
| `ALLOW_DESTRUCTIVE_DB_TESTS` | Explicit destructive-test opt-in | Test-only flag | `0`/`1` | No | No | Never |
| `STAGE_B_LIVE_TESTS` | Gated Stage B probe tests | Test-only flag | `0`/`1` | No | No | Never |

No Supabase anon key, service-role key, or Supabase URL is an application runtime dependency. The
application uses direct PostgreSQL with Clerk authentication.

### 11.7 Required code changes by priority

#### P0 - before any Vercel Preview

**Post-implementation status:** the staff action-layer gap and tracked migration-runner gap were
addressed locally in Section 12. Managed validation items below remain open.

| File | Change | Classification |
|---|---|---|
| `src/modules/staff/server/actions.ts` | Preserve and return `StaffStatusResult.warning` from `setEmployeeStatusAction`; map `SessionRevocationRequiredError` to a clear conflict/denied result | REQUIRED CHANGE |
| `scripts/db/migrate.mjs` (new tracked entry point) | Implement a reviewed controlled migration runner or formally approve and adapt the existing local runner without editing historical hashes | REQUIRED CHANGE |
| `package.json` | Add the approved migration command; keep it out of Vercel build/runtime | REQUIRED CHANGE |
| `src/server/db/client.ts` | After managed pooler testing, add/verify serverless-appropriate idle/lifetime settings and fail-closed configuration validation | REQUIRED CHANGE (conditional on tests) |
| `src/app/(workspace)/staff/page.tsx`, `src/app/(workspace)/doctor/patients/[patientId]/page.tsx` | Measure and declare an approved `maxDuration` for Clerk revocation and clinical transactions | REQUIRED CHANGE (plan-dependent) |
| `tests/e2e/authenticated-vercel.spec.ts` (new) | Add a gated authenticated UAT harness that runs only with explicitly supplied non-production Credentials | REQUIRED CHANGE (test infrastructure) |

#### P1 - before production configuration approval

| File | Change | Classification |
|---|---|---|
| `src/server/db/transaction.ts` | Add a post-`SET LOCAL ROLE` assertion/preflight helper that fails closed if the active role is not `authenticated`; verify against the chosen pooler | REQUIRED CHANGE (security verification) |
| `next.config.ts` or route config | Explicitly declare runtime/duration only where measurements justify it; do not add speculative settings | REQUIRED CHANGE (only if tests show need) |
| `docs/03-delivery/VERCEL_ENVIRONMENT_VARIABLES.md` | Reconcile with the final variable/scope decision | REQUIRED CHANGE (documentation) |
| `database/` | Mark or remove the stale untracked manual package from the release artifact after approval; it contains only an older migration mirror and is not source of truth | REQUIRED CHANGE (repository hygiene) |

#### P2 - operational hardening

| Change | Classification |
|---|---|
| Configure Vercel log redaction, retention, and alerting | REQUIRED CHANGE (platform configuration) |
| Establish backup/PITR and a restore drill | BLOCKED |
| Complete authenticated hospital UAT | BLOCKED |
| Add lint/format checks if the project owner approves | REQUIRED CHANGE (quality gate) |

#### Ordered next-phase implementation plan

1. Fix `src/modules/staff/server/actions.ts` so the deactivation warning and
   `SessionRevocationRequiredError` reach the UI; rerun the staff lifecycle tests.
2. Design and obtain review for the tracked migration runner, including the legacy-marker policy and
   journal/schema ownership checks; do not edit applied migration hashes.
3. In an isolated managed Preview, validate the three-role model, transaction pooler, `SET LOCAL ROLE`,
   RLS/FORCE RLS, Data API exclusion, and connection behavior.
4. Measure Clerk revocation and clinical request durations; then configure route duration and
   serverless connection lifecycle settings based on evidence.
5. Add the gated authenticated UAT harness and run the identity/workflow matrix with synthetic data.
6. Configure backup/PITR and perform the isolated restore drill.
7. Complete the Vercel Preview deployment and authenticated UAT sign-off.
8. Obtain privacy, clinical, database, and release approvals before any Production promotion.

### 11.8 Required manual dashboard/configuration actions

1. Create or approve the managed Supabase project and region. Do not use it until the owner approves.
2. Provision `dhoip_owner`, `dhoip_migrator`, and `dhoip_app` with the exact attributes in
   `SUPABASE_PRODUCTION_SETUP_RUNBOOK.md`; remove implicit creator admin grants.
3. Create `dhoip` and `drizzle` schemas owned by `dhoip_owner`.
4. Exclude `dhoip` and `drizzle` from the Supabase Data API; verify with an approved ephemeral test.
5. Configure backups/PITR and record RPO/RTO and restore ownership.
6. Create the production Clerk instance; disable public sign-up; configure allowed origins,
   redirects, and `/sign-in` for the approved domains.
7. Create the Preview Clerk instance or explicitly approve a non-production instance; never share
   production keys with Preview.
8. Create/configure Vercel projects and environment scopes; enable Preview protection.
9. Configure only the named variables in Section 11.6; keep migration/bootstrap secrets out of
   Vercel runtime scopes.
10. Approve the responsible owner for migrations, restore, incident response, and production release.

### 11.9 Controlled migration-runner design

The required design is a migration-only process, not an application startup task and not a Vercel
build step.

1. Use `MIGRATION_DATABASE_URL` for `dhoip_migrator`; never use `DATABASE_URL`.
2. Preflight: verify database name/region, PostgreSQL version, `session_user`, `current_user`,
   non-superuser/non-`BYPASSRLS`, exact `dhoip_owner` membership (`ADMIN FALSE`, `INHERIT FALSE`,
   `SET TRUE`), schema ownership, and journal ownership.
3. Acquire a fixed transaction advisory lock.
4. Execute `SET LOCAL ROLE dhoip_owner` and verify both identities.
5. Apply pending Drizzle entries in one controlled transaction per migration using the approved
   runner; do not use `drizzle-kit migrate` directly on a managed instance.
6. Verify the journal hash/order, 17 tables, 16 FORCE-RLS tables, the two `0004` columns, grants,
   Data API exclusion, and schema/journal ownership.
7. `RESET ROLE`, release the advisory lock, close the connection, and record redacted evidence.
8. On failure, roll back the migration transaction, preserve the journal, and require a reviewed
   forward fix. Do not delete journal rows or edit applied migration files.
9. The existing local runner has a hardening marker rule that historical `0000`-`0003` files do not
   satisfy. A production runner must handle legacy migrations through an approved policy without
   changing historical file hashes. This is currently BLOCKED.

`0004_unknown_shotgun.sql` is additive and safe in content: two nullable timestamp columns, no
backfill, no new grants. Its generated name is non-descriptive but must not be renamed after local
application without a coordinated journal update. It has been applied directly to `dhoip_trial`, but
that database has no Drizzle journal; direct local replay is not managed-migration evidence.

### 11.10 Preview deployment procedure

1. Obtain approval for the exact candidate worktree/commit and environment.
2. Confirm managed role/schema/RLS/pooler preflight and migration journal state.
3. Apply migrations through the controlled runner; verify post-migration SQL.
4. Configure the dedicated Preview Clerk instance and Preview Vercel environment variables.
5. Deploy with the Vercel Next.js preset and `npm ci` / `npm run build`; do not run migrations in the
   build.
6. Verify `/sign-in`, protected-route redirects, unlinked/inactive denial, active dashboard access,
   one synthetic registration, one clinical workflow, and no PHI in logs/URLs/errors.
7. Run the authenticated UAT in Section 11.11.
8. Record the deployment URL, environment scope, and evidence; do not promote to Production until all
   gates pass.

### 11.11 Authenticated Vercel UAT plan

Use disposable test identities and synthetic records only. Required identities:

- System Administrator;
- Registry Officer;
- Doctor assigned to one active department;
- Doctor in a different department;
- Department Administrator;
- unlinked Clerk user;
- inactive employee.

Required scenarios:

1. Sign-in, sign-out, protected-route redirect, and access-denied behavior.
2. First-admin bootstrap in a controlled Preview, followed by a second provisioning test.
3. Employee provisioning, role/department assignment, self-elevation denial, and last-admin
   protection.
4. Patient registration, hospital ID allocation, duplicate review, verification, and search.
5. Encounter start, draft reload, finalization, addendum, closure, and history.
6. Cross-department and direct-URL denial.
7. Deactivation: next request denied; Clerk revocation success and failure warning/retry tested.
8. Privacy: no patient data in URLs, browser console, network error text, or logs; screenshots use
   synthetic data only.
9. Pooler behavior: repeated requests, cold/warm starts, and concurrent sessions remain correctly
   scoped.
10. Evidence retained with secrets and patient identifiers redacted.

### 11.12 Backup and restore acceptance criteria

- Approved RPO/RTO and retention are recorded.
- Automated backups and required PITR window are enabled.
- A restore into an isolated project completes within RTO.
- Restored schema, 17 tables, 16 FORCE-RLS tables, grants, roles, journal, and both `0004` columns
  are verified.
- A disposable application instance can sign in and perform a synthetic read/write workflow against
  the restored database.
- The drill does not overwrite or point Production at the restored target.
- Restore operator and approver are named; evidence contains no secrets or patient data.

### 11.13 Production release checklist

- [ ] P0 code changes approved, implemented, reviewed, and tested.
- [ ] Managed role/schema/journal/RLS/pooler preflight passed.
- [ ] Controlled migrations applied and verified.
- [ ] Data API exclusion verified.
- [ ] Production Clerk instance, sign-up disabled, domains/redirects verified.
- [ ] Vercel Preview/Production scopes separated and secrets scoped correctly.
- [ ] Authenticated Vercel UAT signed by clinical and release owners.
- [ ] Backup/PITR and restore drill accepted.
- [ ] Logging/privacy/retention approvals recorded.
- [ ] Rollback and incident owners recorded.
- [ ] Named release approval recorded.

### 11.14 Rollback and incident response

Security, privacy, and operations findings:

- Authentication and authorization boundaries are enforced in middleware, layout, server actions, and
  RLS; managed enforcement is unverified.
- Patient and encounter UUIDs appear in route paths and may appear in Vercel access logs. Configure
  access-log retention/redaction and never place clinical free text in URLs. UNVERIFIED / REQUIRED
  CONFIGURATION.
- Audit tables are append-only by grants/policy locally; tamper evidence, retention, and managed audit
  access are not proven. UNVERIFIED.
- Session revocation is implemented locally; production rate limits, pagination, and failure
  observability are unverified. The staff action-layer warning gap in Section 11.7 is a REQUIRED
  CHANGE.
- Backup/PITR and a restore drill are absent. BLOCKED.
- A named incident owner, log retention period, and restore approver are absent. BLOCKED.
- Vercel Deployment Protection and Preview secret isolation must be configured and tested. BLOCKED.

- Application rollback: promote the previous known-good Vercel deployment; do not change the
  database during that rollback.
- Schema defect: use a reviewed forward fix; never edit an applied migration or delete journal rows.
- Data incident: stop writes, preserve redacted evidence, restore to an isolated target first, and
  obtain the named approver before switching Production.
- Identity incident: deactivate the employee, verify session revocation or use retry, rotate exposed
  credentials, and preserve audit records.
- Incident roles, communication, and post-incident review follow
  `PRODUCTION_INCIDENT_RESPONSE.md`.

### 11.15 Final readiness verdict

**NOT READY** for a controlled Vercel Preview or Production release.

The application build is locally credible and the architecture is compatible in principle with
Vercel serverless execution. The following are release blockers:

1. managed Supabase role/ownership/pooler/RLS/Data API feasibility is unverified;
2. managed migrations have not been applied through the new tracked runner;
3. Vercel function duration and managed pooler connection lifecycle are unmeasured;
4. production Clerk configuration and authenticated UAT are not completed;
5. backup/PITR, restore drill, logging/retention, and incident ownership are absent.

No remote infrastructure, secrets, environment variables, or deployments were modified during the
read-only investigation. The approved local implementation is recorded in Section 12.

## 12. Approved Local Engineering Work Packages

**Date:** 2026-11-28
**Scope:** local implementation, tests and documentation only. No managed connection, deployment,
Clerk setting, Vercel setting or production data change was performed.

### 12.1 Work Package A - staff session-revocation UX

Implemented:

- `setEmployeeStatusAction` now returns the service outcome and warning instead of discarding it.
- Deactivation messages distinguish database status change from Clerk session revocation.
- `SessionRevocationRequiredError` maps to an actionable conflict message.
- Retry success and retry failure remain distinct.
- The staff UI uses the server action's returned message as the success text and displays warnings.
- Existing authorization checks and audit events were not weakened.

Files:

- `src/modules/staff/server/actions.ts`
- `src/components/staff/StaffAdmin.tsx`
- `src/modules/staff/server/actions.test.ts` (new)
- `src/modules/staff/server/service.live.test.ts`

Evidence:

- action tests: 7 passed;
- staff action + live lifecycle tests: 16 passed;
- live-enabled full suite: 120 passed, 9 skipped;
- live test confirms retry failure leaves the employee inactive and later successful reactivation
  revokes sessions.

### 12.2 Work Package B - controlled migration runner

Implemented:

- `scripts/db/migrate.mjs` with `--status`, `--apply`, and `--print-hashes` modes.
- Exact SHA-256 approval manifest: `scripts/db/approved-migrations.json`.
- Explicit legacy-baseline approval for the five existing unmarked migrations; future migrations
  require `-- DHOIP-REVIEWED-MIGRATION` and an exact approval entry.
- Journal prefix/hash/timestamp verification and refusal to guess when tables exist without a
  journal.
- Advisory lock, `SET ROLE dhoip_owner`, transactionally applied pending migrations, journal insertion
  after statements, final ownership/schema/journal verification, role reset and lock release.
- Fresh database schema initialization when `dhoip_owner` has database `CREATE` privilege.
- Package commands `db:migrate` and `db:migrate:status`.

Evidence:

- fresh database: 0 applied/5 pending/0 tables -> 5 applied/0 pending/17 tables;
- second apply: no-op, 5 applied/0 pending/17 tables;
- upgrade: 4 applied baseline -> 1 pending -> 5 applied;
- journal tamper: fail-closed checksum mismatch;
- tables without journal: fail-closed inconsistent-history message;
- `dhoip_trial`: not modified or repaired; known inconsistent trial state.

`0004_unknown_shotgun.sql` is additive and semantically safe, but has a UTF-8 BOM. The tracked runner
normalizes the BOM while preserving the approved raw checksum. It was not renamed or rewritten.

### 12.3 Work Package C - serverless PostgreSQL lifecycle preparation

Implemented:

- `src/server/db/connection-options.ts` centralizes `max: 1`, `prepare: false`, connect timeout,
  idle timeout, and maximum lifetime.
- Bounded optional environment overrides: `DATABASE_IDLE_TIMEOUT_SECONDS`,
  `DATABASE_MAX_LIFETIME_SECONDS`, `DATABASE_CONNECT_TIMEOUT_SECONDS`.
- `src/server/db/client.ts` uses the bounded options; transaction-scoped claims and
  `SET LOCAL ROLE authenticated` are unchanged.
- Existing live tests exercise the client and transaction identity path.

Not implemented:

- `maxDuration` was not added. The Vercel plan and measured Clerk/clinical durations are not yet
  approved; adding a value now would be guesswork.
- No Edge runtime switch was made.
- Managed pooler idle/lifetime behavior remains unverified.

### 12.4 Test-count reconciliation

| Run | Files | Tests |
|---|---|---|
| Offline/no live DB | 15 passed, 7 skipped | 90 passed, 39 skipped |
| Disposable live DB | 21 passed, 1 skipped | 120 passed, 9 skipped |

The 39 no-live skips are:

- 9 Stage B synthetic probe tests, requiring `DATABASE_URL`, `STAGE_B_LIVE_TESTS=1` and probe tables;
- 9 staff administration live tests;
- 4 staff identity live tests;
- 8 patient registry repository live tests;
- 3 clinical workflow live tests;
- 3 department administration live tests;
- 3 first-administrator bootstrap live tests.

All 30 non-Stage-B live tests ran with disposable local database variables; the 9 Stage B tests remain
skipped because the probe schema was not enabled. No skipped test was counted as passed.

### 12.5 Remaining blockers

- Managed Supabase roles, schema ownership, pooler, RLS and Data API exclusion remain unverified.
- Vercel Preview/Production environment scopes and `maxDuration` selection remain unapproved.
- Managed Clerk production/Preview configuration and authenticated UAT remain unverified.
- Backup/PITR restore drill and operational ownership remain absent.
- `npm run lint` remains unavailable.

No remote infrastructure, secrets, deployments or Git history were modified.

## 13. Configured Managed PostgreSQL Target Review

**Date:** 2026-11-28
**Mode:** read-only inspection using the existing local environment configuration. No application
code, database object, role, deployment or secret was changed.

### 13.1 Target identity

The only configured PostgreSQL URL is `DATABASE_URL` in `.env.local`.

- Connection type: Supabase session pooler (AWS `eu-west-1`), TLS `sslmode=require`.
- Database: `postgres`.
- Runtime login: `dhoip_app`; current and session user both resolve to `dhoip_app`.
- Server version: PostgreSQL 17.12 (aarch64 Linux).
- Server is not superuser; `dhoip_app` has `BYPASSRLS = false`.

### 13.2 Current target state

| Observation | Result | Classification |
|---|---|---|
| `dhoip` schema exists | Yes; owned by `postgres` | VERIFIED |
| Application tables in `dhoip` | No; only `stage_b_employee_link` and `stage_b_probe_resource` | VERIFIED |
| Application table count | 0 | VERIFIED |
| RLS/FORCE RLS on existing tables | 2 tables, both forced | VERIFIED |
| Drizzle journal table | Missing | VERIFIED |
| `employees.session_invalid_before` / `sessions_revoked_at` | Missing | VERIFIED |
| Departments / roles / permissions | No application tables or records | VERIFIED |
| `dhoip_owner` role | Missing | VERIFIED |
| `dhoip_migrator` role | Missing | VERIFIED |
| `dhoip_app` database CREATE privilege | False | VERIFIED |
| `dhoip_app` schema CREATE/USAGE privilege | False / false | VERIFIED |
| `MIGRATION_DATABASE_URL` in local environment | Absent | VERIFIED |
| Bootstrap database/Clerk variables in local environment | Absent | VERIFIED |

The configured target is therefore **not** the working D-HOIP application database. It is a Stage B
probe database with a `postgres`-owned `dhoip` schema and no application schema, migration journal,
roles, departments, employees, or RLS application policies.

### 13.3 Local working reference

The disposable local `dhoip_trial` database is the working functional reference:

- 3 employees, all active;
- 9 departments: Administration, Billing, Doctor, Laboratory, Nursing, General Outpatient (OPD),
  Pharmacy, Radiology, Registry;
- 4 roles: Department Administrator, Doctor, Registry Officer, System Administrator;
- 17 permissions and 30 role-permission mappings;
- 3 employee-role assignments and 2 employee-department assignments;
- 4 employee audit events.

It is not reachable from Vercel and must not be presented as a deployed target. The requested
department catalogue includes specialties not present in `dhoip_trial` (Maternity, Surgery,
Ophthalmology, Emergency, Inpatient/Ward, ICU). Creating those records requires an owner decision;
they must not be invented silently.

### 13.4 Vercel state

Vercel CLI is installed (`63.1.2`). No `.vercel/project.json` exists in the worktree. `vercel whoami`
and `vercel project ls` did not complete within the inspection window, so project identity,
authentication and team scope are **UNVERIFIED/BLOCKED**. No project was created, linked or modified.

### 13.5 Stop condition

Implementation and deployment were stopped because:

1. the configured database is a Stage B probe database, not the working D-HOIP database;
2. it lacks `dhoip_owner`, `dhoip_migrator`, application tables and the Drizzle journal;
3. `dhoip_app` cannot create or use the `dhoip` schema and there is no migration/bootstrap credential;
4. initializing the target would create or alter objects in a populated Stage B project and requires
   owner approval plus an approved platform-admin/bootstrap channel;
5. the local working department catalogue differs from the requested catalogue;
6. the Vercel project is not linked or confirmed.

No database migration, schema initialization, Vercel configuration, deployment or secret change was
performed.

### 13.6 Owner decision required

Choose one of the following before implementation continues:

- **A:** Confirm this Supabase project is the intended D-HOIP target and provide an approved
  platform-admin/bootstrap path to create `dhoip_owner`/`dhoip_migrator`, establish schema ownership,
  and apply the reviewed migrations without deleting the Stage B objects.
- **B:** Provide the correct D-HOIP PostgreSQL target (with application data or an approved empty
  application database) and its migration-only credential.
- **C:** Approve a documented seed/import plan for the missing department catalogue and specify
  whether `dhoip_trial` records are authoritative.

Vercel cannot be deployed until the database target and Vercel project identity are confirmed.










