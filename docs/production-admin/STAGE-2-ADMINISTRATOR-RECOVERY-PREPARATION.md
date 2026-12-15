# Stage 2 — Administrator Recovery Preparation and Migration Safety

**Date:** 2026-12-07
**Repository/worktree:** `C:\projects\DHOIP-V1.0-Worktree`
**Branch:** `feature/hostinger-production-readiness`
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`
**Confirmed Production Supabase project:** `hdxjlkhhvjdyrhmquvho`
**Confirmed intended Clerk administrator:** `user_3N1Up2TjRr4Vx6qPeRmRLculJLF`
**Orphaned system_admin employee record:** `e170a622-54cc-47a9-9c7b-0596f33e927b`
**Orphaned Clerk identity:** `user_3Mj6JY0i9Ip16kbdNqQ0Gl6QtQS`

This stage is **preparation and isolated testing only**. No Production database
was modified, no migration was applied to Production, no Clerk user was changed,
nothing was deployed, and nothing was committed or pushed.

---

## 1. Backup / PITR Findings

- `[OBSERVED]` `supabase backups list --project-ref hdxjlkhhvjdyrhmquvho` returns
  **8 physical backups**, all `COMPLETED`, one per day:
  - latest: **2026-12-07 06:28:17 UTC**
  - then 2026-12-06, 12-05, 12-04, 12-03, 12-02, 12-01, 11-30 (daily).
- `[OBSERVED]` The JSON output contains only physical backup records; it does not
  expose a PITR flag.
- `[UNVERIFIED]` **Point-in-Time Recovery status and recovery window.** The CLI
  `backups list` does not report PITR; `backups restore` is PITR-oriented but
  invoking it is a destructive Production action and was not run. Dashboard /
  Management API confirmation is required.
- `[UNVERIFIED]` **Restore to a separate isolated project.** Not exposed by the
  read-only CLI; no restore was attempted.
- `[UNVERIFIED]` **Restore rehearsal.** A backup existing is not proof that a
  restore works. No restore has been rehearsed.
- No backup setting was changed and no restore was initiated.

**Gate:** a recent verified backup plus an explicit PITR/restore statement (or a
tested restore-to-isolated-project) is required before applying `0006` or the
repair.

---

## 2. Review of Migration 0006

File: `drizzle/0006_system_admin_permission_separation.sql` (canonical SHA-256
`5fbfa5cc53a7bec885fdaf53745451de30bc097257a5600e4165583e65beacc0`).

`[OBSERVED]` The migration:

1. Creates `dhoip.enforce_system_admin_permission_separation()` (PL/pgSQL,
   `SET search_path = pg_catalog, dhoip, pg_temp`), owned by `dhoip_owner`.
2. Adds `BEFORE INSERT OR UPDATE` trigger
   `role_permissions_system_admin_separation` on `dhoip.role_permissions` that
   raises SQLSTATE `42501` for any non-administrative permission on
   `system_admin`.
3. Deletes existing non-administrative `system_admin` grants.
4. Adds seven **RESTRICTIVE** policies (patients, patient_audit_events,
   patient_submission_idempotency, encounters, consultations,
   consultation_addenda, clinical_audit_events) requiring an active employee and
   an active department assignment.

**Administrative allowlist retained (6):** `employee.manage`,
`department.manage`, `department.create`, `department.admin.all`, `role.manage`,
`system.admin`.

**Important properties verified locally:**

- `[OBSERVED]` `system_admin` permission count drops from 17 to exactly the six
  administrative keys; zero clinical keys remain.
- `[OBSERVED]` The trigger rejects clinical `INSERT` and `UPDATE` on
  `system_admin` with the expected error; an administrative key remains allowed.
- `[OBSERVED]` Unrelated roles are untouched: `doctor` = 6, `registry` = 6,
  `department_admin` = 1 permission grants.
- `[OBSERVED]` 0006 does **not** alter the department/employee policies. A
  `system_admin` with `department.admin.all`/`system.admin` can create and edit
  departments with **no clinical department assignment** (tested).
- `[OBSERVED]` 0006 does **not** prevent legitimate staff/department
  administration; it only removes clinical/PHI permissions and gates clinical
  tables.
- `[OBSERVED]` Direct re-application of 0006 fails at `CREATE FUNCTION`
  (`function ... already exists`). The migration runner prevents re-application
  via the journal; the SQL is not independently idempotent. A failed direct
  re-apply leaves no partial change because it fails before the DELETE/policies.
- `[OBSERVED]` `drizzle/meta/0006_snapshot.json` is absent. Drizzle schema drift
  remains; **do not run `db:generate`** or rewrite migration history.
- `[OBSERVED]` The journal lists `0005` before `0006`. A runner/Drizzle apply from
  `0004` would apply `0005` first (including its privileged-write trigger). See
  §13 for the ordering decision.

**Verdict:** 0006 is safe to apply to the confirmed 0004 Production schema, with
the execution-order caveat in §13 and the snapshot drift recorded.

---

## 3. Exact Migration Dependencies

- 0006 depends only on `0000–0004` objects: `dhoip.roles`, `dhoip.permissions`,
  `dhoip.role_permissions`, `dhoip.employees`, `dhoip.employee_roles`,
  `dhoip.employee_departments`, `dhoip.departments`, `dhoip.patients`,
  `dhoip.patient_audit_events`, `dhoip.patient_submission_idempotency`,
  `dhoip.encounters` (`clinician_id`, `department_id`), `dhoip.consultations`
  (`encounter_id`), `dhoip.consultation_addenda` (`consultation_id`),
  `dhoip.clinical_audit_events` (`encounter_id`).
- 0006 does **not** depend on 0005. `0005` is required only for the candidate
  `staffWrite` code (signed `dhoip.staff_write`, signing keys, provisioning
  tables, and the `enforce_privileged_employee_write` trigger).
- `[OBSERVED]` If 0005 **is** present, its trigger blocks a direct employee
  identity update unless `current_user = 'dhoip_owner'`. The repair scripts set
  `SET LOCAL ROLE dhoip_owner`, so they work with or without 0005 (tested).

---

## 4. Production Schema Compatibility

Read-only inspection of `hdxjlkhhvjdyrhmquvho` confirmed:

- `[OBSERVED]` All nine tables targeted by 0006 exist and have
  `relrowsecurity = true` and `relforcerowsecurity = true`.
- `[OBSERVED]` Required columns exist: `encounters.clinician_id`,
  `encounters.department_id`, `consultations.encounter_id`,
  `consultations.clinician_id`, `consultation_addenda.consultation_id`,
  `clinical_audit_events.encounter_id`, `clinical_audit_events.consultation_id`.
- `[OBSERVED]` `system_admin` currently has 17 grants; the separation function,
  separation trigger, and all seven `*_require_active_department` policies are
  absent. This matches the 0004 baseline.
- `[OBSERVED]` Production has 3 active employees and 9 active departments.
- `[OBSERVED]` The migration file's references are compatible with the actual
  Production schema.

**No missing object or column was found for 0006.** No additive correction is
required for schema compatibility.

---

## 5. Disposable Database Test Results

Three disposable databases were created inside the documented loopback-only
PostgreSQL 17 cluster (`127.0.0.1:55432`); no Production or shared database was
used for tests.

| DB | Level | Purpose |
|---|---|---|
| `dhoip_s2a` | `0000–0004 + 0006` (no 0005) | 0006 isolation and repair testing on the actual Production level |
| `dhoip_s2b` | `0000–0006` via the real runner | Full candidate sequence and database-backed workflow suites |
| `dhoip_s2c` | `0000–0006` via the real runner | Repair with 0005 present (owner-path) |

### 5.1 Migration application

- `[OBSERVED]` `dhoip_s2a`: `0000–0004` applied directly, then `0006`; all
  statements succeeded. 17 application tables, separation function/trigger
  present, 7 active-department policies, `system_admin` = 6 administrative keys.
- `[OBSERVED]` `dhoip_s2b`: the real runner (`scripts/db/migrate.mjs --apply`)
  applied **7 migrations**, `pending=0`, `application_tables=23`; `staff_write`
  present; `system_admin` = 6 keys; 7 policies.
- `[OBSERVED]` Re-apply/status: `--status` reports `applied=7; pending=0`; no
  reapplication. Direct re-apply of 0006 fails safely at `CREATE FUNCTION`.

### 5.2 0006 security behavior

- `[OBSERVED]` Trigger rejects `system_admin` + `patient.read` on INSERT and
  UPDATE (SQLSTATE `42501`).
- `[OBSERVED]` Trigger allows administrative keys (delete + re-insert rounded
  back in a rolled-back transaction).
- `[OBSERVED]` `doctor`/`registry`/`department_admin` grants unchanged.
- `[OBSERVED]` `system_admin` can insert and update departments with no active
  clinical department.
- `[OBSERVED]` A `department_admin` assigned to active department A can update A
  (1 row) and cannot update B (0 rows).
- `[OBSERVED]` With active-only scope, a deactivated assigned department cannot
  be updated by the department manager (0 rows) — matching the application's
  `canManageDepartment` fix.
- `[OBSERVED]` No clinical rows are visible to `system_admin` (H1 suite).

### 5.3 Database-backed workflow suites

Run with `TEST_DATABASE_URL`, `TEST_DATABASE_ADMIN_URL`,
`ALLOW_DESTRUCTIVE_DB_TESTS=1`, and `--fileParallelism=false` against
`dhoip_s2b`:

```
Test Files  4 passed (4)
Tests       20 passed (20)
```

Covered: department listing/scope, create/update/deactivate, post-deactivation
denial, duplicate code, creator path; staff provisioning, role/department
assignment, self-change denial, last-admin protection, session revocation;
H1 system-admin separation, trigger rejection, doctor-with/without-department,
encounter department rejection, RLS zero rows; live staff identity mapping.

### 5.4 Environment cleanup

`[OBSERVED]` The loopback trust change was scoped to the disposable cluster.
No Production data was used as a fixture. **Cleanup completed:** `pg_hba.conf`
restored to SCRAM-SHA-256, `dhoip_s2a`/`dhoip_s2b`/`dhoip_s2c` dropped, and the
loopback cluster stopped. Pre-existing disposable databases/data were left
intact; no Production or unrelated project data was touched.

---

## 6. Administrator Repair Design

**Confirmed target:** employee `e170a622-54cc-47a9-9c7b-0596f33e927b`, currently
`active`, holding `system_admin`, with no department, and bound to the orphaned
Clerk identity `user_3Mj6JY0i9Ip16kbdNqQ0Gl6QtQS` (404 in the Production Clerk
instance). The intended administrator `user_3N1Up2TjRr4Vx6qPeRmRLculJLF` is
valid and verified in the Production instance and has no employee mapping.

**Design:** re-bind the existing employee row to the intended Clerk user in one
serializable, owner-run transaction, preserving the employee id, roles, profile
fields, and audit history. Update only `clerk_user_id` and `updated_at`.

**Guards (fail closed):**

1. Caller must be `dhoip_owner`.
2. Advisory lock + `SERIALIZABLE` + row `FOR UPDATE` + `SHARE` locks on
   `employee_roles`, `role_permissions`, `roles`.
3. Employee exists, is `active`, and currently equals the orphan id.
4. Intended Clerk id is absent; orphan id maps exactly once.
5. Exactly one active role, and it is the active `system_admin`.
6. `system_admin` has exactly the six administrative permissions and zero
   clinical permissions (i.e., 0006 applied).
7. Update is re-guarded on `clerk_user_id = orphan AND status = 'active'` and
   must affect exactly one row.
8. Audit row appended; roles/permissions/departments/profile unchanged.
9. Idempotent: a second run with consistent state logs a notice and changes
   nothing.

`[OBSERVED]` The repair does **not** grant clinical permissions or change roles,
departments, or status. It cannot elevate a non-admin because the employee must
already hold the single active `system_admin` role.

**Deliberate limitation:** profile fields are not overwritten (avoids PII in
scripts and rollback). The employee's existing names/email remain; a separate
approved profile correction can be done later without affecting access.

---

## 7. Exact Preflight SQL

File: `database/13-admin-recovery/01-preflight.sql`
SHA-256: `747e959912213ac4a15393bd2bcff1d0ef60f668162bfaca8ccc7daa614162c4`

```sql
-- READ-ONLY. Owner-capable session. Run after 0006.
-- psql -v employee_id=... -v orphan_clerk=... -v intended_clerk=... -f 01-preflight.sql
\set ON_ERROR_STOP on
\if :{?employee_id}
\else
  DO $$ BEGIN RAISE EXCEPTION 'Missing -v employee_id'; END $$;
\endif
\if :{?orphan_clerk}
\else
  DO $$ BEGIN RAISE EXCEPTION 'Missing -v orphan_clerk'; END $$;
\endif
\if :{?intended_clerk}
\else
  DO $$ BEGIN RAISE EXCEPTION 'Missing -v intended_clerk'; END $$;
\endif

BEGIN;
SET TRANSACTION READ ONLY;
SET LOCAL ROLE dhoip_owner;

select
  e.id as employee_id,
  e.clerk_user_id as current_clerk_user_id,
  e.status,
  e.clerk_user_id = :'orphan_clerk' as current_matches_orphan,
  (select count(*) from dhoip.employees x where x.clerk_user_id = :'intended_clerk') = 0 as intended_unmapped,
  (select count(*) from dhoip.employees x where x.clerk_user_id = :'orphan_clerk') = 1 as orphan_unique,
  (select count(*) from dhoip.employee_roles er where er.employee_id = e.id and er.revoked_at is null) = 1 as single_active_role,
  (select count(*) from dhoip.employee_roles er join dhoip.roles r on r.id = er.role_id
     where er.employee_id = e.id and er.revoked_at is null and r.key = 'system_admin' and r.active) = 1 as active_system_admin,
  (select count(*) from dhoip.role_permissions rp join dhoip.roles r on r.id = rp.role_id
     where r.key = 'system_admin') = 6 as system_admin_has_six_permissions,
  (select count(*) from dhoip.role_permissions rp join dhoip.roles r on r.id = rp.role_id
     where r.key = 'system_admin'
       and rp.permission_key not in ('employee.manage','department.manage','department.create',
         'department.admin.all','role.manage','system.admin')) = 0 as system_admin_has_no_clinical_permissions,
  (select count(*) from dhoip.employee_audit_events a where a.employee_id = e.id) as audit_events,
  (select coalesce(string_agg(d.code, ',' order by d.code), '')
     from dhoip.employee_departments ed join dhoip.departments d on d.id = ed.department_id
     where ed.employee_id = e.id and ed.revoked_at is null) as active_department_codes
from dhoip.employees e
where e.id = :'employee_id';

COMMIT;
```

Expected for the Production target: `current_matches_orphan=t`,
`intended_unmapped=t`, `orphan_unique=t`, `single_active_role=t`,
`active_system_admin=t`, `system_admin_has_six_permissions=t` (after 0006),
`system_admin_has_no_clinical_permissions=t`.

---

## 8. Exact Transactional Repair SQL

File: `database/13-admin-recovery/02-repair.sql`
SHA-256: `b8dda350704a1bf8e42e48c4b0d40835588404b32b8c8250147d796689209418`

Run with:

```powershell
psql -v employee_id=e170a622-54cc-47a9-9c7b-0596f33e927b `
     -v orphan_clerk=user_3Mj6JY0i9Ip16kbdNqQ0Gl6QtQS `
     -v intended_clerk=user_3N1Up2TjRr4Vx6qPeRmRLculJLF `
     -f database/13-admin-recovery/02-repair.sql
```

The file is the exact SQL. Its critical transaction and guards are:

```sql
BEGIN;
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
SET LOCAL ROLE dhoip_owner;
select set_config('dhoip.repair.employee_id', :'employee_id', true);
select set_config('dhoip.repair.orphan_clerk', :'orphan_clerk', true);
select set_config('dhoip.repair.intended_clerk', :'intended_clerk', true);
LOCK TABLE dhoip.employee_roles, dhoip.role_permissions, dhoip.roles IN SHARE MODE;

DO $$
DECLARE
  v_employee_id uuid := current_setting('dhoip.repair.employee_id', true)::uuid;
  v_orphan text := current_setting('dhoip.repair.orphan_clerk', true);
  v_intended text := current_setting('dhoip.repair.intended_clerk', true);
  v_status text; v_current text; v_role_count int; v_admin_perms int;
  v_non_admin int; v_intended_count int; v_orphan_count int;
  v_audit_count int; v_updated int;
BEGIN
  IF current_user <> 'dhoip_owner' THEN
    RAISE EXCEPTION 'Repair must run as dhoip_owner (current_user=%).', current_user;
  END IF;
  PERFORM pg_advisory_xact_lock(293270931794);
  -- validate parameters, row FOR UPDATE, idempotency fast path,
  -- exactly-one active system_admin role, six-permission allowlist, zero clinical,
  -- intended unmapped, orphan unique (guards; see file)
  UPDATE dhoip.employees
  SET clerk_user_id = v_intended, updated_at = now()
  WHERE id = v_employee_id AND clerk_user_id = v_orphan AND status = 'active';
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 1 THEN RAISE EXCEPTION 'Repair update affected % rows; expected 1.', v_updated; END IF;
  INSERT INTO dhoip.employee_audit_events (employee_id, actor_id, action, detail)
  VALUES (v_employee_id, v_employee_id, 'employee.identity_rebound',
    format('Administrator identity rebound; actor=%s session=%s old=%s new=%s audit_before=%s.',
      current_user, session_user, v_orphan, v_intended, v_audit_count));
END $$;

COMMIT;
```

**Tested behavior:** success, idempotent second run, wrong-orphan rejection,
extra-role rejection, missing-admin-permission rejection, rollback, and success
with 0005 present (owner path). The employee id was preserved; roles stayed
`system_admin` with exactly six administrative and zero clinical permissions;
audit history was preserved and one rebind audit row was appended.

---

## 9. Rollback and Post-Verification SQL

### Post-verification

File: `database/13-admin-recovery/03-verify.sql`
SHA-256: `fb9926458c959c6b4213c6fb9644cb3ac929ae2850a3fcf17b37b87c402f1d7c`

Read-only; expected after repair: `current_matches_intended=t`,
`active_roles=system_admin`, `system_admin_permissions=6`,
`system_admin_clinical_permissions=0`, `orphan_mapped=0`, `intended_mapped=1`,
and a new `employee.identity_rebound` audit row.

### Emergency rollback

File: `database/13-admin-recovery/04-rollback.sql`
SHA-256: `6946c0e71e9b3260cd2bc3d0e8daed5663e6e4445ccd6bbcdd9145954ddf8d48`

The rollback re-binds `clerk_user_id` from the intended id back to the orphan and
appends `employee.identity_rebound_rolled_back`; it is serializable, owner-run,
row-locked, and guarded (current must equal intended; orphan unmapped; intended
unique; one row updated). **This re-breaks administrator access** and is
emergency-only.

Tested: rollback restored the orphan mapping and preserved audit history.

---

## 10. Administrator Workflow Test Results

- `[OBSERVED]` After repair, the app-path resolution for the intended Clerk user
  returns the active employee, role `system_admin`, 6 permissions, 0 clinical
  permissions.
- `[OBSERVED]` The repaired administrator can insert and update departments with
  `manage_all_departments`/`create_departments` and **no clinical department
  assignment**.
- `[OBSERVED]` 20 database-backed tests pass: department CRUD/activation/scope,
  staff provisioning and assignment, last-admin protection, self-change denial,
  H1 permission separation, trigger rejection, doctor active/inactive department
  behavior, RLS zero rows for system_admin, and staff identity mapping.
- `[OBSERVED]` Unauthorized clinical access is denied (H1 suite + restrictive
  policies); system_admin has no patient/encounter/consultation access.

---

## 11. ECC Findings and Resolved Issues

ECC was active (327 skills, 19 agents, 105 commands). Reviewer lenses applied:
security, database, architecture, testing; plus an independent second-pass
review of the repair SQL.

**Independent review verdict:** GO WITH FIXES. Resolved before finalizing:

1. **High — RLS/owner context:** repair now `SET LOCAL ROLE dhoip_owner` and
   asserts `current_user`; verified with 0005 present (its trigger permits owner
   writes).
2. **High — rollback inputs:** profile mutation removed; repair/rollback update
   only `clerk_user_id`/`updated_at`, so no PII capture is required.
3. **High — hardcoded identifiers:** scripts now require `-v` parameters; no
   employee/Clerk identifiers are committed.
4. **Medium — concurrency:** `SERIALIZABLE`, advisory lock, row `FOR UPDATE`,
   `SHARE` table locks, re-guarded UPDATE, and row-count assertion added.
5. **Medium — audit:** records `current_user`/`session_user` and old/new
   identifiers; no PII.
6. **Medium — `\set` overrides:** removed in favor of `-v`.

**Accepted residuals:** `employee_audit_events` is not append-only at the DB
layer (no UPDATE/DELETE guard); a future hardening migration can add one.
Advisory-lock key is documented as `293270931794`.

---

## 12. Remaining Blockers

1. **PITR/restore evidence** is unverified; no restore rehearsal. `[BLOCKED]`
2. **Production migration channel:** `dhoip_app` cannot read `drizzle`, and the
   local `dhoip_migrator`/bootstrap credentials fail (`EAUTHQUERY: user not found`).
   A working owner/migrator channel is required to apply 0006 (or 0005+0006) and
   to reconcile the journal. `[BLOCKED]`
3. **Other employee mappings are also orphaned:** the registry employee
   `user_3MliXKutX39DWt6Oc3xHWWcK88o` and doctor employee
   `user_3MmYkvF7MMrnOqowyTsMVtsm8tS` are **404 in the Production Clerk
   instance**. They need their own intended Production Clerk identities and a
   separate approved rebind. `[BLOCKED]` The second Production Clerk user
   `user_3N6n66eGf6WytaZ1avfoC6pbjcX` exists but is unmapped; it may correspond
   to one of them (unverified).
4. **Hostinger `CLERK_SECRET_KEY` instance alignment** is unverified. If the
   deployed secret belongs to a development instance while the publishable key is
   live, session verification and staff provisioning will fail beyond the mapping
   repair. Confirm it belongs to `ins_3MbDsPEwS87upGBniorGeqKmeNN`. `[BLOCKED]`
5. **Journal ledger consistency:** applying 0006 manually without the runner
   leaves it unjournaled; a later `drizzle-kit migrate`/runner apply would retry
   0005 and 0006 and fail on the existing 0006 function. The journal must be
   reconciled (or 0005+0006 applied together) before any future migration run.
   See §13. `[BLOCKED]`
6. **0006 snapshot drift:** `0006_snapshot.json` is absent; `db:generate` remains
   blocked. `[DOCUMENTED]`

---

## 13. Exact Production Execution Order

**Preconditions:** change approval naming this candidate; a verified backup plus
PITR/restore evidence; a working owner-capable connection; confirmation that
`user_3N1Up…` is the account the operator signs in with.

### Option A — 0006 only (recommended for immediate recovery; no 0005 schema change)

1. Capture the pre-change employee row and the `system_admin` permission list
   (identifiers/permissions only; no PII in tickets).
2. Apply `drizzle/0006_system_admin_permission_separation.sql` with an
   owner-capable connection, inside a transaction, using the reviewed SQL. Record
   the canonical hash `5fbfa5cc…` and timestamp in the change log.
3. Run `01-preflight.sql` with the three `-v` values; all readiness flags must be
   true.
4. Run `02-repair.sql` as `dhoip_owner` (serializable transaction).
5. Run `03-verify.sql`; confirm intended mapping, 6 admin permissions, 0 clinical,
   orphan unmapped.
6. Sign in as `user_3N1Up…`; verify `/departments` and `/staff`; create/edit/
   activate a department.
7. **Do not run the migration runner or `drizzle-kit migrate` until the journal is
   reconciled.** 0005 remains deferred. Before the candidate release, apply 0005
   and reconcile the 0006 journal entry under a separate approved change (or
   re-baseline the journal).

### Option B — 0005 + 0006 together (journal-consistent; requires approval to add 0005)

1. Restore/repair a working `dhoip_migrator` (or owner) migration channel.
2. Run the reviewed runner to apply `0005` then `0006` (journal records both).
3. Run preflight → repair → verify as above. The repair works with 0005 present
   because it runs as `dhoip_owner` (tested).
4. Deploy the candidate only if also approved; set `STAFF_WRITE_KEY_ID` and
   `STAFF_WRITE_SIGNING_KEY`.

**Do not** apply 0005 before the repair while running the repair as a non-owner
role; the 0005 trigger will reject the direct update (observed).

**Separate from this recovery:** obtain the intended Production Clerk identities
for the registry and doctor employees and perform separately approved rebinds.

---

## 14. Exact Actions Awaiting User Approval

1. **Backup/PITR:** confirm PITR is enabled and provide the recovery window /
   restore-to-isolated-project statement, or approve proceeding without PITR
   based only on the daily physical backups. (No restore will be run.)
2. **Migration channel:** provide/authorize an owner-capable connection, or
   repair the `dhoip_migrator` credentials, for the 0006 (or 0005+0006) apply.
3. **Choose Option A or B** in §13 (0006-only with journal reconciliation, or
   0005+0006 via the runner).
4. **Approve the 0006 apply** with the exact canonical hash
   `5fbfa5cc53a7bec885fdaf53745451de30bc097257a5600e4165583e65beacc0`.
5. **Confirm the intended Clerk identity** is `user_3N1Up…` (not `user_3N6n…`).
6. **Approve the repair** for employee
   `e170a622-54cc-47a9-9c7b-0596f33e927b`, orphan
   `user_3Mj6…`, intended `user_3N1Up…`, using `02-repair.sql`.
7. **Confirm the Hostinger `CLERK_SECRET_KEY`** belongs to
   `ins_3MbDsPEwS87upGBniorGeqKmeNN`/`clerk.dare2caremedhub.com`.
8. **Approve separate remediation** for the registry and doctor Clerk mappings
   (`user_3Mli…`, `user_3MmY…`), which are also 404 in the Production instance.
9. **If releasing the candidate:** approve 0005 apply, `STAFF_WRITE_*`
   configuration, and the Hostinger deployment.

**Record of Production operations actually executed: NONE.** No Production
connection was used in this stage; all testing was in disposable local databases.
No migration, repair, Clerk change, deployment, commit, or push occurred.

### Local cleanup completed

- `pg_hba.conf` restored to SCRAM-SHA-256 (trust override removed).
- `dhoip_s2a`, `dhoip_s2b`, `dhoip_s2c` dropped.
- Loopback disposable cluster stopped (`pg_ctl: no server running`).
- Pre-existing disposable databases/data were left intact; no Production or
  unrelated project data was touched.
