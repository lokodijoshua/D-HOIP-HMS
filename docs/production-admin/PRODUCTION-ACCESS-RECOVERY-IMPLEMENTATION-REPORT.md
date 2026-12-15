# Production Access Recovery and Department Authorization — Implementation Report

**Date:** 2026-12-07
**Repository/worktree:** `C:\projects\DHOIP-V1.0-Worktree` (worktree of `lokodijoshua/D-HOIP-HMS`)
**Branch:** `feature/hostinger-production-readiness`
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`
**Production application:** `https://dare2caremedhub.com/`
**Clerk Production instance:** `ins_3MbDsPEwS87upGBniorGeqKmeNN` (app `app_3MOMLreG0oWttCFFTd3NT9jYCrB`)
**Known GitHub main:** `7e234a6a2127f59fe4815fb8f8456fc7ea65d96d`

Evidence labels: `[OBSERVED]`, `[DOCUMENTED]`, `[INFERRED]`, `[UNVERIFIED]`, `[BLOCKED]`.

> **Update (2026-12-07):** Read-only Production diagnosis is complete. The administrator access failure is a **Clerk↔employee mapping mismatch in the Production database**, not a local code defect. See **PRODUCTION READ-ONLY DIAGNOSIS** at the end of this report.

---

## 1. Executive Status

**PARTIAL — local correction implemented and verified; Production recovery remains BLOCKED.**

- Two concrete, code-level authorization defects were fixed locally with tests.
- `typecheck`, the full unit suite, and the production build pass.
- **No Production database was connected, no SQL was executed, no migration was applied, and no Clerk/Hostinger/Supabase/Vercel configuration was changed.**
- The Production Supabase project reference and the existing administrator's mapped role remain **`[BLOCKED]`**: the live Hostinger environment is not readable and no authorized read-only database channel exists.
- This is **not** a claim that anything is deployed. The deployed commit `7e234a6` does not contain this work.

First verified defect corrected: staff provisioning verified a Clerk user with the server secret but never proved that secret's instance matched the deployed live publishable key.
Second verified defect corrected: department edit/activation authorization used all assignments while RLS uses active-only scope, so a manager of a deactivated department got a silent zero-row UPDATE.

---

## 2. ECC Activation and Reviewer Participation

- `[OBSERVED]` ECC present: `.opencode/instructions/INSTRUCTIONS.md`, `.opencode/ecc-install-state.json`, `.opencode/opencode.json`; 327 skill directories, 19 agent files, 105 command files.
- `[OBSERVED]` Skills loaded/applied: `security-review`, `database-migrations`, `postgres-patterns`, `healthcare-emr-patterns`, `healthcare-phi-compliance`, `hipaa-compliance`, `typescript-patterns`, `tdd-workflow`, `verification-loop`, `backend-patterns`, `api-design`, `production-audit`, `deployment-patterns`.
- `[OBSERVED]` Reviewer runtimes available in this session are `explore` and `general`, not the ECC persona files. A separate `general` reviewer was run against the diff as an independent second pass (different context); its findings are in §13. I do **not** claim that the ECC `security-reviewer`/`database-reviewer` personas executed as separate agents.

---

## 3. Current Repository and Working-Tree Baseline

| Metric | Before | After this stage |
|---|---|---|
| HEAD | `686f025220e8a25d0539b071920762004ee620c1` | unchanged |
| Branch | `feature/hostinger-production-readiness` | unchanged |
| Porcelain entries | 104 | 109 |
| Modified tracked | 31 | 34 |
| Untracked | 73 | 75 |
| Deleted | 0 | 0 |
| `git diff --check` | OK | OK |

`[OBSERVED]` No reset, clean, stash, checkout, commit, push, merge, or deploy was performed. Existing modified, untracked, and ignored work was preserved. The +3 modified files and +2 untracked files are exactly this stage's units (§10); the report lives under the already-untracked `docs/production-admin/`.

---

## 4. Supabase Access and Production Target Evidence

- `[OBSERVED]` Supabase CLI `2.119.0`, authenticated; Supabase MCP not active in this session.
- `[OBSERVED]` Visible projects:
  - `hdxjlkhhvjdyrhmquvho` — org `pxvkdzzkljgosiznplxr`, `ACTIVE_HEALTHY`, `eu-west-1`, created 2026-11-20, not linked.
  - `rrlfkcemzecazkxqleei` — org `ibzjsynsingajreysyuf` (`dare2caredev`), `ACTIVE_HEALTHY`, `eu-west-1`, created 2026-11-25, not linked.
  - `kzdnjygxwmmndkkqfbfp` — no longer visible.
- `[BLOCKED]` No Hostinger MCP/CLI; `https://hpanel.hostinger.com/` → `net::ERR_BLOCKED_BY_CLIENT`.
- `[OBSERVED]` The live `dare2caremedhub.com` bundle contains **no** Supabase reference (server-side `DATABASE_URL` design), so the configured ref is not derivable from the app surface.

**Production Supabase project reference: `[BLOCKED]` — matches neither candidate; cannot be determined without Hostinger environment read (ref only) or an owner statement.** Do not select a project by name/presence. No PostgreSQL connection was made.

---

## 5. Clerk Production Access Evidence

- `[OBSERVED]` Clerk MCP management tools return `Unauthorized`; Clerk CLI `4.4.0` is authenticated and linked.
- `[OBSERVED]` Application `Dare2care HMS` (`app_3MOMLreG0oWttCFFTd3NT9jYCrB`); production `ins_3MbDsPEwS87upGBniorGeqKmeNN`, development `ins_3MOMLsH5T13L8dayr2xlRYIAxJE`.
- `[OBSERVED]` Production custom domain host `clerk.dare2caremedhub.com`; Account Portal `accounts.dare2caremedhub.com`.
- `[OBSERVED]` Production instance has **2** users; neither carries public/unsafe role metadata; no Clerk organizations. Stable IDs and timestamps are recorded in §6 without personal data.
- `[OBSERVED]` (Stage 1C) the live Hostinger build embeds a `pk_live_` key decoding to `clerk.dare2caremedhub.com`.

No Clerk user, role, session, metadata, or setting was changed.

---

## 6. Existing Administrator Identity and Authorization Diagnosis

### Where authorization actually lives `[OBSERVED from source/migrations]`

- Identity: `dhoip.employees.clerk_user_id` (UNIQUE) equals the Clerk JWT subject.
- Active gate: `dhoip.employees.status = 'active'`.
- Role: `dhoip.employee_roles` (revoked_at null) → `dhoip.roles.key`.
- Permissions: `dhoip.role_permissions`.
- Administrator key: **`system_admin`** ("System Administrator"), seeded in `drizzle/0002_optimal_human_robot.sql` (inside `7e234a6`), which currently grants **all** seeded permissions (the historical 17-permission baseline). `0006` (not deployed) trims it to six administrative permissions.

Clerk metadata is **not** an authorization source here, so a Clerk dashboard label alone cannot prove authority.

### Known Production Clerk users `[OBSERVED]`

| Clerk user ID | Created (UTC) | Last active (UTC) | Role metadata |
|---|---|---|---|
| `user_3N1Up2TjRr4Vx6qPeRmRLculJLF` | 2026-12-04T19:57:26Z | 2026-12-06T17:02:52Z | none |
| `user_3N6n66eGf6WytaZ1avfoC6pbjcX` | 2026-12-06T16:56:45Z | 2026-12-06T16:56:45Z | none |

`[INFERRED]` The 2026-12-04 user predates the deploy and is the more likely *existing* administrator; the 2026-12-06 user postdates it. This ordering is **not** proof of role assignment.

### Ranked candidate root causes for "signs in but no admin access" `[INFERRED]` unless marked

1. `[INFERRED]` Clerk user exists but has **no `dhoip.employees` row** for that `clerk_user_id` (sign-in succeeds, `getCurrentEmployee()` returns null → `/access-denied`).
2. `[INFERRED]` Employee row exists but `status != 'active'`.
3. `[INFERRED]` No active `system_admin` assignment (or role `active=false`).
4. `[INFERRED]` A different/old Clerk identity owns the employee row after a relink.
5. `[OBSERVED code]` Clerk secret/publishable instance mismatch would break **provisioning verification**, not sign-in.
6. `[INFERRED]` Stale session after a status change.

**Administrator identity/authorization: `[UNVERIFIED]` / `[BLOCKED]`.** Confirm with the read-only queries in §16-A; do not modify rows.

---

## 7. Department Management Diagnosis

`[OBSERVED]` Path: `listDepartments`/`getDepartmentDetail`/`createDepartment`/`updateDepartment`/`setDepartmentActive` → `withCurrentEmployee` → DB role `authenticated` with GUC scope. RLS `departments_insert_authorized` / `departments_update_managed` gate writes; `departments.code` has a unique index; app validation uppercases/trims code and maps `23505` to a duplicate-code error; historical rows are preserved (no delete path).

**Verified defect (fixed):** `canManage` used `employee.departmentIds` (all assignments) while `request.dhoip.department_ids` is `activeDepartmentIds`. A per-department manager assigned to a deactivated department passed the app check, then RLS filtered the UPDATE to zero rows and the service threw a misleading "did not return a row". `[OBSERVED]`

Residual (documented, not changed): `departments_select_authenticated` is `USING (true)`, so authenticated staff can read department configuration at the DB layer; the app scopes the page. Read/roster visibility for inactive departments also differs from write scope (RLS-active), which is a UX/defense-in-depth item, not a silent write.

---

## 8. Staff Provisioning Diagnosis

`[OBSERVED]` Path: `provisionEmployee` → `verifyClerkUser` → role/department validation → signed `staffWrite` (`dhoip.staff_write`, SECURITY DEFINER, HMAC + nonce + actor/permission checks + audit) → optional department assignment. Provisioning links an **existing verified Clerk identity**; it does not invite/create Clerk users.

Release dependencies `[OBSERVED]`:
- The candidate `staffWrite` path requires migration `0005` (`dhoip.staff_write`) and `STAFF_WRITE_KEY_ID` + `STAFF_WRITE_SIGNING_KEY` in the runtime environment.
- The deployed commit `7e234a6` uses direct inserts guarded by `0003` GUC policies; it does **not** contain `0005` or `staff-write.ts`.

**Verified defect (fixed):** `verifyClerkUser` fetched the user with the server secret but never bound it to the deployed live instance. A secret from a different instance could resolve a different user domain, and there was no fail-closed instance check. `[OBSERVED]`

Residual gaps `[OBSERVED]` (documented, not changed): the DB `staff_write` enforces an active department for `doctor` but not `registry` at provision (the app enforces both); `scripts/bootstrap-admin-core.mjs` still lacks the publishable-key instance binding; the new app check trusts `NODE_ENV` to distinguish development from production.

---

## 9. Root Causes with Evidence

| # | Root cause | Label |
|---|---|---|
| RC1 | Department management app scope (all assignments) diverged from RLS (active assignments) → silent zero-row update | `[OBSERVED]` (code); **fixed** |
| RC2 | Staff provisioning Clerk verification was not bound to the deployed live instance | `[OBSERVED]` (code); **fixed** |
| RC3 | Existing Production administrator's employee/role mapping is not verifiable read-only | `[BLOCKED]` |
| RC4 | Candidate code depends on unapplied `0005` and new staff-write env vars; `7e234a6` does not contain them | `[DOCUMENTED]` / `[INFERRED]` |
| RC5 | `0002` grants `system_admin` all clinical permissions; `0006` separation is local-only | `[DOCUMENTED]` |
| RC6 | Department read policy (`USING true`) is broader than the app's scoping | `[OBSERVED]`; residual |

---

## 10. Implementation Units and Changed Files

### Unit 1 — Bind staff provisioning to the live Clerk instance

- `src/server/auth/clerk-instance.ts` **new** — decode `pk_live_`/`pk_test_` frontend API host; validate instance environment and (for production) that the host belongs to the authenticated instance's domains; reads both `frontendApiUrl` and the real Backend API `frontend_api_url`; fetch `/v1/instance` and `/v1/domains`.
- `src/server/auth/clerk-admin.ts` **modified** — `verifyClerkUser` gains optional dependency injection, keeps existing behavior for callers, and fails closed when a live key cannot be bound to the authenticated production instance (or when `NODE_ENV=production` uses a test key). Instance-evidence failures become `ClerkVerificationError`.
- `src/server/auth/clerk-admin.test.ts` **new** — key decoding, binding accept/reject, dev behavior, production test-key rejection, failure wrapping, and the real snake_case `/v1/domains` shape.

### Unit 2 — Align department management scope with RLS

- `src/server/auth/staff.ts` **modified** — added `canManageDepartment` (system.admin / department.admin.all / department.manage + active assignment), using `PERMISSIONS` constants; existing `staff.ts` H1 work preserved.
- `src/modules/departments/server/service.ts` **modified** — `canManage` delegates to `canManageDepartment`.
- `src/app/(workspace)/departments/[departmentId]/page.tsx` **modified** — settings form gated by `canManageDepartment`.
- `src/server/auth/staff.test.ts` **modified** — added scope matrix tests.
- `src/modules/departments/server/service.live.test.ts` **modified** — added post-deactivation write-denial assertion.

No Production file, environment, or database was changed.

---

## 11. Database Migration Details

`[OBSERVED]` **No new migration was created.** `0005`/`0006` remain the existing, uncommitted candidate and are **not applied**.

| File | Canonical SHA-256 | Raw SHA-256 | Journal `when` |
|---|---|---|---|
| `drizzle/0005_second_admin_provisioning.sql` | `ef4cfb7ecce5df04dde0f828a10dcfecbc59759ac80e0aae144cdc081e3eb5ac` | `ef4cfb7ecce5df04dde0f828a10dcfecbc59759ac80e0aae144cdc081e3eb5ac` | 1796614980676 |
| `drizzle/0006_system_admin_permission_separation.sql` | `5fbfa5cc53a7bec885fdaf53745451de30bc097257a5600e4165583e65beacc0` | `c9fe4e0b6cc2b1c15d25c1a13a65b68018c61711974124a2429da601978c8c5c` | 1796615100000 |

`0000`–`0004` are inside `7e234a6`; `0005`/`0006` are not. `drizzle/meta/0006_snapshot.json` is absent; do not run `db:generate` or rewrite migration history.

---

## 12. Test Results

| Check | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` | **PASS** (exit 0) |
| Full unit suite | `npm test` | **PASS** — 18 files passed, 9 skipped; 110 tests passed, 52 skipped |
| Targeted new tests | `npx vitest run src/server/auth/staff.test.ts src/server/auth/clerk-admin.test.ts` | **PASS** — 18 tests |
| Production build | `npm run build` | **PASS** — Next.js 16.4.6 (webpack), 3/3 static pages |
| Whitespace | `git diff --check` | **PASS** |
| Live DB suites | (not run this session) | **NOT PERFORMED** — no disposable cluster started; see below |

**Live DB verification was not re-run in this session.** The prior H1/C1 stages ran the disposable-PostgreSQL suites; this stage's unit tests cover the new branch logic, and the added live assertion is unverified here. To verify locally, in an isolated PostgreSQL with `0000`–`0006` applied:

```powershell
$env:TEST_DATABASE_URL = "postgres://<runtime-role>@127.0.0.1:<port>/<db>"
$env:TEST_DATABASE_ADMIN_URL = "postgres://<owner-role>@127.0.0.1:<port>/<db>"
$env:ALLOW_DESTRUCTIVE_DB_TESTS = "1"
npx vitest run src/modules/departments/server/service.live.test.ts
```

No Production or shared database URL was used.

---

## 13. ECC Independent Review Findings

Independent second-pass review verdict: **GO WITH FIXES** (then fixed).

- **High (fixed):** the first implementation read `frontendApiUrl` from the raw `/v1/domains` response, but the Backend API returns snake_case `frontend_api_url`; production binding would have failed for every call. Fixed to read both and covered by a test using the real snake_case shape.
- **Medium (recorded):** development bypass trusts `NODE_ENV`; if the runtime is not exactly `production`, a test key skips instance binding. Production `next start` sets `NODE_ENV=production`; the standalone production-env verifier is not wired into CI/deploy.
- **Medium (recorded):** `scripts/bootstrap-admin-core.mjs` (first-admin path) still does not bind the secret to the publishable-key instance.
- **Low (fixed):** uncaught instance-evidence errors now map to `ClerkVerificationError`; key-host normalization now lowercases/strips trailing dots; `canManageDepartment` uses `PERMISSIONS` constants.
- **Low (recorded):** read/manage inconsistency for inactive-assigned departments; live test ordering shares mutable state.
- No secrets or PII were found exposed in code, errors, or logs.

---

## 14. Remaining Blockers

1. `[BLOCKED]` **Production Supabase ref** for the Hostinger app — needs Hostinger env evidence (project ref from the URL host, no value) or an owner statement.
2. `[BLOCKED]` **Existing administrator mapping/role** — needs an approved read-only database query (§16-A).
3. `[BLOCKED]` **Hostinger deployed commit/branch/version** — hPanel/API unavailable.
4. `[BLOCKED]` **Production apply of `0005`/`0006` and env `STAFF_WRITE_*`** — requires approval, backup/PITR evidence, and change window.
5. `[UNVERIFIED]` Live DB suite for the new assertion in this session.
6. `[OBSERVED]` Residual Medium/Low hardening items in §13.

---

## 15. Exact Manual Git Release Instructions

Do not commit, push, merge, or deploy automatically. A maintainer performs this.

**Stage A — create the commit (not done here).** Include the Unit files above plus the existing H1/`0005`/`0006` candidate documented in `H1-GOVERNANCE-INVESTIGATION-AND-REMEDIATION.md`. The complete working-tree set is visible with `git status --porcelain`; the unit-specific set is:

```
src/server/auth/clerk-instance.ts                (new)
src/server/auth/clerk-admin.ts                   (modified)
src/server/auth/clerk-admin.test.ts              (new)
src/server/auth/staff.ts                         (modified)
src/server/auth/staff.test.ts                    (modified)
src/modules/departments/server/service.ts        (modified)
src/modules/departments/server/service.live.test.ts (modified)
src/app/(workspace)/departments/[departmentId]/page.tsx (modified)
drizzle/0005_second_admin_provisioning.sql       (candidate)
drizzle/0006_system_admin_permission_separation.sql (candidate)
drizzle/meta/_journal.json                       (candidate)
scripts/db/approved-migrations.json              (candidate)
```

**Stage B — back up and verify the target.** Confirm the intended Supabase project, take a verified backup/PITR point, and record the pre-change admin/role snapshot (read-only).

**Stage C — apply migrations in order (requires approval):**
`0000`…`0004` are already present at `7e234a6`. Then `0005` → `0006`, then verify the trigger, six `system_admin` administrative grants, and seven `require_active_department` restrictive policies. Commands: `npm run db:migrate:status`, then `node scripts/db/migrate.mjs --apply` with the approved `MIGRATION_DATABASE_URL`.

**Stage D — set runtime environment (names only):** `DATABASE_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` (live), `CLERK_SECRET_KEY` (the **same** production instance), `STAFF_WRITE_KEY_ID`, `STAFF_WRITE_SIGNING_KEY`. Never paste values into chat or source.

**Stage E — deploy the app to Hostinger** (not the separate Vercel project). Order matters: migrations before the code that calls `dhoip.staff_write`.

**Stage F — verify:** sign in as the existing administrator; open `/departments` and `/staff`; create/edit/activate a department; provision a non-admin staff user into a department; confirm the user sees only that department; confirm a denied action is denied by both app and RLS. Do not relink/replace the existing administrator.

**Clerk dashboard actions (separate):** none required by this code change; confirm the production secret belongs to the live instance/domain (the new check enforces this).

**Never claim local changes are deployed.** Local test/build success is not Production acceptance.

---

## 16. Exact Production Actions Awaiting Approval

**Record of Production operations actually executed: NONE.**

### A. Read-only diagnosis (approval required to obtain a read-only channel)

```sql
-- Administrator mapping and authorization for each candidate Clerk user.
select e.id as employee_id, e.clerk_user_id, e.status,
       r.key as role_key, er.revoked_at
from dhoip.employees e
left join dhoip.employee_roles er on er.employee_id = e.id
left join dhoip.roles r on r.id = er.role_id
where e.clerk_user_id in
  ('user_3N1Up2TjRr4Vx6qPeRmRLculJLF',
   'user_3N6n66eGf6WytaZ1avfoC6pbjcX');

-- Effective permissions for any employee that maps to system_admin.
select e.clerk_user_id, p.key
from dhoip.employees e
join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
join dhoip.roles r on r.id = er.role_id and r.key = 'system_admin'
join dhoip.role_permissions rp on rp.role_id = r.id
join dhoip.permissions p on p.key = rp.permission_key
order by e.clerk_user_id, p.key;

-- Migration journal state (which migrations are actually applied).
select id, hash, created_at from drizzle.__drizzle_migrations order by id;
```

Output must be captured with emails/names excluded; no values may be printed to chat.

### B. Administrator recovery (only after A establishes the cause)

- If **no** `system_admin` exists: controlled `npm run bootstrap:admin` with the existing Clerk user ID (preserves identity; creates the employee+role+audit atomically).
- If an employee exists but is **inactive/misassigned**: a separately reviewed, additive correction that reactivates the existing row or repairs the role mapping — never delete history or create a replacement identity.
- If the mapped Clerk identity is **wrong**: a controlled relink requires explicit approval and must preserve the existing administrator; do not silently recreate.

### C. Migration apply

Apply `0005` then `0006` only after backup/PITR evidence and approval; verify the trigger, six administrative grants, and seven restrictive policies.

### D. Runtime configuration

Confirm the Hostinger Clerk secret belongs to `ins_3MbDsPEwS87upGBniorGeqKmeNN`/`clerk.dare2caremedhub.com`, and provision `STAFF_WRITE_KEY_ID`/`STAFF_WRITE_SIGNING_KEY` in the Hostinger environment (names only recorded here).

---

## PRODUCTION READ-ONLY DIAGNOSIS

**Executed 2026-12-07. Read-only. No Production write, DDL, migration, Clerk mutation, or deployment occurred.**

### 1. Confirmed Supabase Production project

- `[OBSERVED]` Worktree ignored `.env.local` resolves `DATABASE_URL`, `MIGRATION_DATABASE_URL`, and `NEXT_PUBLIC_SUPABASE_URL` to **`hdxjlkhhvjdyrhmquvho`**. Only the project reference was extracted; no URL, password, or key was printed.
- `[OBSERVED]` Connected as `dhoip_app` (PostgreSQL 17.12), `transaction_read_only=on`, `pg_has_role(current_user,'authenticated','MEMBER')=true`, `SET LOCAL ROLE authenticated` succeeded.
- `[OBSERVED]` Discrepancy: the separate Desktop `DHOIP Production` checkout `.env.local` points `DATABASE_URL` at **`rrlfkcemzecazkxqleei`**, a different project. It was **not** inspected. The confirmed target (`hdxj…`) is the one diagnosed here.
- `[OBSERVED]` `MIGRATION_DATABASE_URL` and `BOOTSTRAP_DATABASE_URL` pooler identities fail with `(EAUTHQUERY) user not found in the database`; the migration journal could not be read through them.

### 2. Confirmed Clerk Production instance

- `[OBSERVED]` `GET /v1/instance` → `ins_3MbDsPEwS87upGBniorGeqKmeNN`, `environment_type: production`.
- `[OBSERVED]` `GET /v1/domains` → `https://clerk.dare2caremedhub.com`.
- `[OBSERVED]` Expected admin from local Production config: `user_3N1Up2TjRr4Vx6qPeRmRLculJLF` — valid, verified primary email, not banned/locked/deprovisioned; created 2026-12-04, last active 2026-12-06.
- `[OBSERVED]` Second user `user_3N6n66eGf6WytaZ1avfoC6pbjcX` — valid, created 2026-12-06.
- `[OBSERVED]` The database's only `system_admin` Clerk ID, `user_3Mj6JY0i9Ip16kbdNqQ0Gl6QtQS`, returns **HTTP 404** from the Production Clerk instance — it is not a member of this Production instance.

### 3. Applied migration history

- `[OBSERVED]` Journal unreadable: `dhoip_app` lacks `drizzle` schema access, and the migrator/bootstrap credentials fail auth. No journal rows were returned.
- `[OBSERVED]` `dhoip.employees` has `session_invalid_before` and `sessions_revoked_at` → **0004 applied**.
- `[OBSERVED]` No `0005` objects: no `signing_keys`, `staff_write_nonces`, `provisioning_audit_events`, `system_admin_provisioning_receipts`, `protected_employees`, or `deployment_identity` tables; no `staff_write`, `employee_has_permission`, `provision_system_admin`, or `issue_system_admin_receipt` functions.
- `[OBSERVED]` No `0006` objects: no `role_permissions_system_admin_separation` trigger, no `*_require_active_department` policies.
- `[OBSERVED]` `system_admin` has **17** permission grants (0002 baseline), not the 6-permission administrative allowlist.
- `[INFERRED]` Schema level is `0004`; `0005` and `0006` are absent.

### 4. Existing administrator identity and employee mapping

`[OBSERVED]` Employees in `hdxj` (3, all `active`):

| Employee ID | Clerk user ID | Role | Active departments |
|---|---|---|---|
| `e170a622-54cc-47a9-9c7b-0596f33e927b` | `user_3Mj6JY0i9Ip16kbdNqQ0Gl6QtQS` | `system_admin` | none |
| `f88d9012-89c6-4872-8d13-7cc58fd06fb9` | `user_3MliXKutX39DWt6Oc3xHWWcK88o` | `registry` | REG |
| `9f1d42da-9408-4fd4-a84d-041c1a8f0891` | `user_3MmYkvF7MMrnOqowyTsMVtsm8tS` | `doctor` | DOC |

- `[OBSERVED]` The expected Production administrator `user_3N1Up…` has **no employee row**.
- `[OBSERVED]` Second Production Clerk user `user_3N6n…` also has no employee row.
- `[OBSERVED]` App-path resolution (`SET ROLE authenticated`, subject = Clerk user): `user_3N1Up…` → employee `null`; `user_3N6n…` → employee `null`; `user_3Mj6…` → employee `e170a…` with 17 permissions.

### 5. Existing role and permission assignments

- `[OBSERVED]` Roles: `department_admin`, `doctor`, `registry`, `system_admin` (all active).
- `[OBSERVED]` `system_admin` grants: `consultation.amend`, `department.admin.all`, `department.create`, `department.manage`, `employee.manage`, `encounter.create`, `encounter.finalize`, `encounter.read`, `encounter.read.all`, `patient.duplicate.override`, `patient.duplicate.review`, `patient.read`, `patient.register`, `patient.search`, `patient.update`, `role.manage`, `system.admin`.
- `[OBSERVED]` `doctor` and `registry` hold their 0002-era clinical/registry permissions; both are linked to an active department.

### 6. Department records and assignments

- `[OBSERVED]` 9 active departments: ADM, BIL, DOC, LAB, NUR, OPD, PHA, RAD, REG.
- `[OBSERVED]` 2 active staff assignments: doctor → DOC, registry → REG.
- `[OBSERVED]` The `system_admin` employee has no department assignment (not required while `department.admin.all`/`system.admin` are present).

### 7. Relevant RLS policy findings

- `[OBSERVED]` `departments_select_authenticated` is `USING (true)` — any authenticated employee can read all department configuration at the DB layer.
- `[OBSERVED]` Department INSERT/UPDATE are gated by the application-set GUCs `request.dhoip.create_departments`, `manage_departments`, `manage_all_departments`, `department_ids`.
- `[OBSERVED]` Employee/role/department INSERT/UPDATE are gated by `manage_employees`/`manage_roles`; SELECT has own/admin/managed policies.
- `[OBSERVED]` No restrictive active-department policies exist on patients/encounters/consultations (0006 absent).
- `[OBSERVED]` RLS trusts application-set GUCs; the app derives them from DB roles, but any `authenticated` session can set custom GUCs. This is the previously recorded Medium residual.
- `[OBSERVED]` No `staff_write` SECURITY DEFINER function exists in Production.

### 8. Root cause of the access failure

**The signed-in Production administrator is not mapped to any employee record.**

- `[OBSERVED]` `user_3N1Up…` (the configured expected admin) resolves to no `dhoip.employees` row → `getCurrentEmployee()` returns null → `/departments`, `/staff`, and all workspace admin routes redirect to access-denied. Department access fails for the same reason.
- `[OBSERVED]` The only `system_admin` row is bound to `user_3Mj6…`, which does not exist in the Production Clerk instance (404); that admin cannot sign in.
- `[OBSERVED]` This is **not** a missing permission on the intended user, **not** an RLS rejection of an existing row, and **not** caused by this stage's local code changes. The lookup returns no row before permission checks run.
- `[OBSERVED]` The earlier Stage-1 "development/Stage B" classification of `hdxj…` is superseded: it contains the real D-HOIP schema with 3 employees and 9 departments.

### 9. Staff provisioning findings

- `[INFERRED]` Deployed `7e234a6` uses direct INSERT/UPDATE guarded by the existing `0003` GUC policies; a mapped `system_admin` could provision staff today.
- `[OBSERVED]` The candidate `staffWrite`/`0005` path is absent; deploying the candidate code without applying `0005` would break staff mutations.
- `[DOCUMENTED]` `employees.clerk_user_id` and `employee_number` are unique (duplicate prevention).
- `[INFERRED]` The orphaned `user_3Mj6…` mapping is exactly the wrong-instance class the new Unit 1 check rejects.

### 10. Issues that can safely be deferred

- Inactive-department read/manage UX consistency (Unit 2 residual).
- `departments_select_authenticated USING true` (department metadata only, not PHI).
- Bootstrap-path instance binding, `NODE_ENV` trust, and CI enforcement of live suites.
- The 0005 two-admin/provisioning lifecycle, unless the candidate `staffWrite` code is released.

### 11. Issues that must be fixed before release / restoring admin

1. **Critical — sequencing:** Do **not** grant `system_admin` to the intended admin while `0006` is absent; `system_admin` currently carries 17 permissions including patient/clinical PHI. Apply `0006` (or otherwise trim to the six administrative permissions) before or with restoring admin access.
2. **High:** Bind the intended Production Clerk identity (`user_3N1Up…`, pending confirmation) to an active employee with `system_admin` — a Production data repair requiring approval.
3. **High:** Apply `0005` if the candidate `staffWrite` code is deployed; otherwise staff mutations fail.
4. **High:** Confirm which Clerk account the operator actually signs in with (`user_3N1Up…` vs `user_3N6n…`).
5. **Medium:** Decide the disposition of the orphaned `user_3Mj6…` employee row; preserve audit/history and do not silently delete.
6. **Medium:** For a candidate deploy, provide `STAFF_WRITE_KEY_ID`/`STAFF_WRITE_SIGNING_KEY` and confirm the Hostinger Clerk secret belongs to the Production instance.

### 12. Recommended exact repair plan (awaiting approval; NOT executed)

Preconditions: verified backup/PITR, confirmed intended Clerk user (default `user_3N1Up…`), and approval naming the exact operation.

1. Apply `0006` first (six administrative grants; separation trigger; active-department RLS). Optionally apply `0005` if the candidate code is released.
2. One controlled transaction, one of:
   - **Option A — re-bind the orphaned admin row (preserves row/audit):** update `dhoip.employees` `e170a622-…` to `clerk_user_id = user_3N1Up…`, keep `status='active'`, refresh names/email from the verified Clerk user, retain the `system_admin` role.
   - **Option B — additive mapping:** insert a new active employee for `user_3N1Up…` and assign `system_admin`; leave the orphan row unchanged (creates a second admin row; lifecycle policy needed).
   - **Option C:** if the operator actually uses `user_3N6n…`, bind that ID instead.
3. Verify read-only: employee active, `system_admin` has exactly six administrative permissions and no clinical/PHI keys; sign in; `/departments` and `/staff` load; create/edit/activate a department; provision a non-admin staff member into a department.

### 13. ECC review findings (this diagnosis)

- **Security:** `system_admin` holding 17 permissions including PHI is a High latent exposure if admin access is restored before `0006`. `departments_select_authenticated USING true` is Low. GUC-trust remains Medium.
- **Database:** `0005`/`0006` absent confirmed by object evidence; journal unreadable due to invalid migrator credentials; schema consistent with `0004`.
- **Architecture:** the failure is data-level identity mapping, not an application defect; the two local units remain correct but cannot repair the mapping.

### 14. Operations performed and read-only nature

- Read ignored `.env.local` **variable names** and derived project refs only; no secret values, connection strings, or keys were printed.
- Supabase CLI metadata only.
- PostgreSQL: one connection as `dhoip_app`; `SET TRANSACTION READ ONLY`; `SET LOCAL ROLE authenticated`; session-local `set_config` GUCs; **SELECT-only**; no INSERT/UPDATE/DELETE/ALTER/DROP/TRUNCATE/CREATE; no migration; no bootstrap/repair.
- Clerk: **GET only** (`/v1/instance`, `/v1/domains`, `/v1/users/{id}`); no invitations, metadata, session, or role changes.
- No Git commit/push, no deployment, no Hostinger/Vercel/Supabase configuration change.
- The `drizzle` journal and migrator/bootstrap credentials were not usable; no attempt was made to repair them.

**No Stage 2, migration, provisioning, relink, or deployment is authorized by this report.** Provide approval and the read-only evidence in §16-A to proceed.
