# Stage 8 - Combined Migrations 0005 + 0006 Security Investigation

**Date:** 2026-12-08  
**Repository:** `C:\Projects\DHOIP-V1.0-Worktree`  
**Branch:** `feature/hostinger-production-readiness`  
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`  
**Production project named by the task:** `hdxjlkhhvjdyrhmquvho`  
**Scope:** read-only investigation and disposable PostgreSQL testing  
**Production changes:** none

## 1. Executive Decision

**GO - combined 0005 + 0006 sequence proven safe for a separately approved Production execution.**

The combined sequence works through the existing runner:

- Starting from a disposable schema at migration 0004 (5 journal rows, 17 tables), normal `migrate.mjs --apply` applied 0005 and 0006 in order in one transaction.
- Final state: 7 truthful journal rows, 23 application tables, six administrative permissions and zero clinical/PHI permissions for `system_admin`, one separation trigger, seven restrictive policies, six provisioning tables, and the controlled `staff_write` path.
- An injected 0006 failure rolled back both 0005 and 0006 completely: journal remained at 5 rows, provisioning tables remained absent, and `system_admin` retained its pre-migration 17 permissions. Retrying with the unchanged catalog then succeeded with 7 rows and 23 tables.
- Direct `authenticated` writes to `employee_roles` are blocked by 0005's revokes and guard triggers.
- Controlled provisioning works: a valid HMAC-authenticated `staff_write` assigned the Doctor role to a target employee.
- The controlled path rejects assigning a clinical role to an active `system_admin`; direct assignment is also blocked.
- RLS keeps `system_admin` at 0 patients and 0 encounters; an active-department Doctor sees 1 and 1; a Doctor with only an inactive department sees 0 and 0.

This GO is technical only. It does not authorize Production execution. It is conditional on the preflight, postcondition, backup/PITR, and governance gates in sections 5, 11, and 12. In particular, the combined posture still permits a `system_admin` to provision a separate clinical identity for another person; that is a governance/dual-control decision, not a migration-execution defect.

## 2. ECC Activation Evidence

ECC was active before investigation:

- `.opencode/ecc-install-state.json`: `schemaVersion: ecc.install.v1`, installed `2026-11-27T08:43:43.832Z`, target `opencode`.
- 327 skill directories, 19 agent files, and 105 command files.
- Skills loaded: `database-migrations`, `security-review`, `verification-loop`, `production-audit`, `deployment-patterns`.
- Reviewers used: `database-reviewer`, `security-reviewer`, `architect`.

No reviewer was unavailable. No reviewer recommendation was implemented.

## 3. Reviewer Findings and Verdicts

### database-reviewer - GO (conditional)

- No Critical migration defect.
- High: the `dhoip_owner` membership set is the load-bearing trust boundary. The migration and runner audit only a fixed role list, not every member of `dhoip_owner`; Production preflight must enumerate and approve all owner members.
- High: 0005 prerequisites are external and not preflighted by the runner: provisioning roles, pgcrypto, signing keys, deployment identity, app key configuration.
- High: the runner's final verification does not assert 0005/0006 postconditions. The runner's exit code alone is not proof of the H1 security outcome.
- Medium: no `0006_snapshot.json`; non-idempotent 0006 with no down migration; signing keys stored in the database; oversight policy limits; GUC coupling; raw UUID casts; restrictive-policy query cost; function ACLs.
- Verdict: combined sequence is coherent and materially safer than 0006-only; remaining gaps are verification and preflight, not a Critical code defect.

### security-reviewer - GO (conditional)

- No Critical direct bypass found.
- High H1: `system_admin` can provision a separate employee with a clinical role (including Doctor) and therefore can create a PHI-capable identity. This is a dual-control/governance gap if malicious administrators are in the threat model. The administrator's own identity remains non-clinical.
- High H2: RLS and department authorization depend on `request.dhoip.*` and `request.jwt.claim.sub` GUCs. The application sets these server-side, but Production must ensure no untrusted SQL/RPC surface can set them.
- Verified PASS: direct staff-table writes blocked; controlled `staff_write` works; six admin/zero clinical permissions; separation trigger; department management retained; admin 0/0; active Doctor 1/1; inactive-department Doctor 0/0; append-only provisioning audit; nonce replay protection; protected-admin controls; identity repair separate.
- Medium: plaintext signing-key material in the DB; no DB-level invariant forbidding an active `system_admin` plus a clinical role outside controlled functions; patient registry is not department-scoped; owner-identity guard is broad; 0006 trigger visibility depends on roles SELECT; oversight policy limitations.
- Verdict: technical posture GO conditional; H1 clinical-identity provisioning must be accepted with monitoring or closed with dual control.

### architect - GO (conditional)

- No Critical migration implementation defect.
- Critical verification gap C1: the runner's "migration ok" does not prove the six-admin/zero-clinical keys, trigger, seven policies, or 0005 provisioning objects. A mandatory postcondition gate is required.
- High: post-commit verification failure leaves a committed-but-unverified state; backup/PITR and reconciliation are mandatory.
- High: 0005 prerequisites are not preflighted; PGP is not exercised by the runner.
- High: advisory lock is acquired after pending computation; strict single-runner discipline is required.
- High: deploying the app after migration requires signing keys and deployment identity to exist; otherwise staff writes fail closed.
- High: no 0006 snapshot; non-idempotent migrations.
- Verdict: GO conditional for combined 0005 + 0006 through the existing runner; NO-GO for split 0005, 0006-only, or fabricated journal rows.

## 4. Complete 0005 Analysis

`drizzle/0005_second_admin_provisioning.sql` is 1,967 lines.

### Created tables

1. `dhoip.deployment_identity`
2. `dhoip.protected_employees`
3. `dhoip.provisioning_audit_events`
4. `dhoip.signing_keys`
5. `dhoip.staff_write_nonces`
6. `dhoip.system_admin_provisioning_receipts`

Each has ENABLE and FORCE ROW LEVEL SECURITY, owner-provision policies, constraints, and indexes.

### Functions introduced

`hmac_sha256`, `pgp_encrypt`, `pgp_decrypt`, `ensure_signing_key`, `verify_signed_payload`, `employee_has_permission`, `is_protected_employee`, `employee_has_active_system_admin`, `append_provisioning_audit`, `expire_matching_receipts`, `enforce_privileged_employee_write`, `block_provisioning_audit_mutation`, `enforce_receipt_lifecycle`, `issue_system_admin_receipt`, `provision_system_admin`, `void_system_admin_receipt`, `provisioning_receipt_status`, and `staff_write`.

### Triggers and controls

- Owner-only write guards on `employees`, `employee_roles`, `employee_departments`, and `protected_employees`.
- Append-only guards on `provisioning_audit_events`.
- Receipt lifecycle trigger on `system_admin_provisioning_receipts`.
- Revokes of direct INSERT/UPDATE on `employees`, `employee_roles`, and `employee_departments`, and INSERT on `employee_audit_events`, from `authenticated`.
- Controlled `staff_write` with HMAC signature, nonce replay protection, actor identity, active-employee check, and permission checks.
- Provisioning and PII functions are SECURITY DEFINER, owner-owned, with pinned search paths and explicit function ACLs.
- Role/permission effects: no `role_permissions` insert/update; no role creation by the migration. Pre-existing `dhoip_provisioning_issuer` and `dhoip_provisioner` roles are required.
- It does not modify patient, clinical, billing, laboratory, or pharmacy data. Its behavioral impact is on staff provisioning and staff-table writes.
- It changes no existing rows. It does change authority: direct staff writes are revoked, and provisioning requires controlled functions.

### Dependencies

- Depends on `employees`, `employee_roles`, `employee_departments`, `roles`, `permissions`, and `role_permissions` from 0000-0004.
- Requires the two provisioning roles, pgcrypto HMAC/PGP functions, and schema USAGE.
- 0006 does not require any 0005-created object, but the complete security posture relies on 0005's controlled-write and provisioning controls.

### Bypasses and limitations

- Any role that can `SET ROLE dhoip_owner`, or any superuser/BYPASSRLS role, can bypass the guard and RLS. Production must audit all owner members.
- Owner-owned SECURITY DEFINER functions can write protected tables; the trusted computing base is the owner and the reviewed definer functions.
- `signing_keys.key_hex` stores key material in the database. This is protected from runtime roles but is exposed to owner/backup compromise.

## 5. Complete 0006 Analysis

`drizzle/0006_system_admin_permission_separation.sql` has 475 lines.

- Creates `dhoip.enforce_system_admin_permission_separation()`.
- Adds a BEFORE INSERT OR UPDATE trigger on `role_permissions` rejecting non-administrative permissions for `system_admin` with SQLSTATE `42501`.
- Deletes every non-administrative `system_admin` permission; in the disposable 0004 state this removed 11 rows.
- Retains exactly six permissions:
  - `employee.manage`
  - `department.manage`
  - `department.create`
  - `department.admin.all`
  - `role.manage`
  - `system.admin`
- Creates seven restrictive active-department policies:
  - `patients`
  - `patient_audit_events`
  - `patient_submission_idempotency`
  - `encounters`
  - `consultations`
  - `consultation_addenda`
  - `clinical_audit_events`
- Does not grant permissions, remove department management, disable RLS, or alter role assignments.
- Does not depend on any 0005-created object.
- Combined with 0005, the direct and controlled role-assignment paths prevent making an active `system_admin` a clinician. Controlled provisioning can still create a separate clinical identity; this is the security H1 governance gap.
- 0006 has no down migration; rollback requires backup/PITR or a reviewed forward fix. The trigger prevents restoring clinical permissions without first changing/removing the trigger.
- 0006 is not idempotent: the function uses `CREATE FUNCTION` without `OR REPLACE`.

## 6. Combined Security Invariant Matrix

| Invariant | Enforcement | Positive test | Negative/adversarial test | Remaining limitation |
|---|---|---|---|---|
| A. System administrator separation | 0005 direct grants/revokes + owner-only guard triggers + controlled `staff_write`; 0006 role-permission trigger | Controlled `staff_write` assigned Doctor to target; direct/controlled admin assignment denied | Direct `authenticated` insert: `permission denied for table employee_roles`; controlled assignment to active admin: `DENIED 42501 Active administrators are owner-managed` | Owner/superuser/BYPASSRLS bypass; admin may provision a separate clinical identity (security H1) |
| B. Administrative capability | 0006 allowlist; 0005 controlled roles | Six keys present; `department.manage`, `department.create`, `employee.manage`, `role.manage` all true; controlled staff write succeeded | No clinical keys; no automatic admin clinical access | Department writes remain direct RLS writes, not `staff_write` |
| C. Clinical separation | 0006 permission deletion + trigger + restrictive policies; 0002/0005 base policies | `system_admin` patient/encounter counts 0/0; permission checks false | Active Doctor 1/1; permission checks true | GUC trust and owner bypass are deployment/authority concerns |
| D. Controlled provisioning | 0005 direct DML revokes, guard triggers, `staff_write` HMAC/nonce/actor/permission checks | Valid HMAC `staff_write` assigned Doctor | Direct table insert blocked; active-admin role assignment denied | Owner-capable callers and reviewed definer functions can bypass; signing key DB compromise |
| E. Department isolation | 0006 restrictive active-department policies | Active Doctor sees 1 patient/1 encounter; inactive-department Doctor sees 0/0 | Inactive department cannot grant access | Patient registry requires only some active department, not patient-department binding |
| F. Existing clinical workflows | Existing 0002 clinical policies remain; 0006 only tightens | Active Doctor retains clinical access 1/1 | System Administrator has no clinical access | Consultation/addenda/audit oversight is narrower than `encounter.read.all` implies |

## 7. Disposable Database Test Evidence

Environment: disposable PostgreSQL 17.12, database `stage8_combined`, test roles, pgcrypto in `extensions`.

### Test A - Sequential migration from 0004

- Applied 0000-0004 with a temporary catalog: 5 journal rows, 17 tables, `system_admin` 17 permissions.
- Ran normal `node scripts/db/migrate.mjs --apply` with the full repository catalog.
- Result: `migration ok; database=stage8_combined; applied=7; pending=0; application_tables=23; legacy_tables=0`.
- No journal manipulation was needed.

### Test B - Full migration state

- Journal: 7 rows with hashes and timestamps matching 0000-0006.
- Tables: 23.
- `system_admin`: exactly six administrative permissions, zero clinical/PHI.
- Separation trigger: 1.
- Restrictive active-department policies: 7.
- 0005 provisioning tables: 6.
- `staff_write`: present.
- Journal rows:
  - 0005 hash `ef4cfb7e...`, when `1796614980676`
  - 0006 hash `5fbfa5cc...`, when `1796615100000`

### Test C - Direct doctor-role assignment

As `authenticated` with `request.dhoip.manage_roles=true`, attempting to insert the Doctor role for the system administrator failed:

```text
ERROR: permission denied for table employee_roles
```

Active Doctor assignments for the administrator: 0.

### Test D - Controlled provisioning

Created a `staff-write` signing key and called `dhoip.staff_write` as `authenticated` with a valid HMAC payload.

Positive result:

```text
staff_write_result={"roleKey":"doctor","employeeId":"..."}
target_doctor=1
```

Negative result: controlled assignment of Doctor to an active `system_admin` was denied:

```text
DENIED code=42501 message=Active administrators are owner-managed.
admin_doctor_assignments=0
```

### Test E - Administrative permissions

- `department.manage`: true
- `department.create`: true
- `employee.manage`: true
- `role.manage`: true
- `staff_write` actor succeeded in the controlled assignment.
- Department management remains available; no administrative key was removed.

### Test F - Clinical isolation

As authenticated roles with request claims:

| Identity | Patients | Encounters |
|---|---:|---:|
| `system_admin` | 0 | 0 |
| Active-department Doctor | 1 | 1 |
| Inactive-department Doctor | 0 | 0 |

`employee_has_permission`:

- Admin `patient.read`: false
- Admin `encounter.read`: false
- Doctor `patient.read`: true
- Doctor `encounter.read`: true

### Test G - Department isolation

- Active Doctor sees the active-department encounter only: 1.
- Inactive-department Doctor sees 0 patients and 0 encounters.
- 0006 policies only narrow; no RLS weakening was observed.

### Test H - Failure and runner retry

A temporary catalog copy of 0006 appended `SELECT 1/0` and used a matching temporary approval hash. Normal runner on a 0004 database:

```text
migration failed: migration transaction failed before commit; division by zero; journal_rows_after_failure=5
```

After failure:

- Journal: 5
- 0005 provisioning tables: 0
- `system_admin`: 17 permissions

Retrying with the unchanged repository catalog:

```text
migration ok; database=stage8_retry; applied=7; pending=0; application_tables=23; legacy_tables=0
```

After retry: journal 7, provisioning tables 6, six admin permissions, trigger 1.

### Test I - Rollback

The failed combined apply rolled back all 0005 and 0006 effects in one transaction. This is atomic but rollback is not a down migration: recovery after a committed post-verification failure requires backup/PITR or a reviewed forward fix. 0005 and 0006 are not idempotent.

## 8. Application Integration and Bypass Analysis

- `src/modules/staff/server/service.ts` routes employee provisioning, updates, status changes, session revocation, role assignment/revocation, and department assignment/revocation through `staffWrite`.
- `src/modules/staff/server/staff-write.ts` builds the HMAC payload and calls `dhoip.staff_write`.
- `src/modules/staff/server/actions.ts` calls those service functions for provisioning, role, and department operations.
- `src/modules/departments/server/service.ts` writes `departments` directly under authenticated RLS; it does not write `employees`, `employee_roles`, or `role_permissions`. Department creation/update therefore remains a direct RLS path, not a controlled `staff_write` path.
- No application insert/update path to `role_permissions` was found. `staffWrite` is the only employee/role-assignment path.
- Direct `employee_roles` writes from `authenticated` are blocked by 0005.
- The controlled provisioning path can create a new employee with any non-system-admin role, including Doctor. This is the security H1 residual: an administrator can provision a separate clinical identity and then use that identity, unless dual control or monitoring is added.
- Owner-capable callers and reviewed SECURITY DEFINER functions can bypass table guards by design; this is why owner membership must be controlled.

## 9. Migration Runner and Journal Analysis

- `loadCatalog()` reads all seven entries, verifies approval hashes, review markers, and static policy.
- `verifyJournalPrefix()` requires contiguous hash/timestamp matches.
- Pending is `catalog.slice(before.rows.length)`; with 5 rows it is 0005 and 0006.
- `applyPending()` executes both in one `sql.begin()` transaction and inserts journal rows after each.
- `verifyFinalState()` checks journal length/prefix, schema/object ownership, and generic table counts, but not migration-specific 0005/0006 postconditions.
- The advisory lock is acquired after pending computation; strict single-runner discipline is required until the lock/read order is hardened.
- There is no migration selector and no skip/deferred journal model.
- The combined sequence is runner-compatible; 0006-only is not.

## 10. Failure, Retry, and Rollback Analysis

- A failure during either migration rolls back the entire pending batch, including 0005 and both journal inserts.
- Retry after a pre-commit failure is safe because the database is back at 0004.
- A failure after commit is not automatically recoverable; the runner labels it operator reconciliation required. Backup/PITR and a reviewed reconciliation plan are mandatory.
- 0005 and 0006 are non-idempotent; applying either twice without rollback fails.
- No down migration exists. Rollback is restore/PITR or a new reviewed migration.

## 11. Strategy Comparison

| Strategy | Assessment |
|---|---|
| Apply 0005 then 0006 through existing runner | **GO conditional.** Only path that produces a truthful 7-row journal and complete database posture. Requires preflight, backup/PITR, postcondition verification, and single-runner discipline. |
| Split or redesign 0005 | **NO-GO in this stage.** The runner has no selector; splitting requires unsafe journal changes or undeployed runner changes. Atomic apply is safer. |
| Improve migration/provisioning safeguards | **Recommended prerequisite/follow-up.** Add owner-membership audit, prerequisite preflight, 0006 postcondition gate, lock ordering, and idempotence hardening. |
| Defer administrator recovery | **Mechanically safe but incomplete.** Leaves Production at 0004 with over-broad `system_admin` clinical access and no H1 trigger/policies. Only acceptable as a documented temporary hold with compensating controls. |

## 12. Recommended Next Step

Do not execute Production changes in this stage.

Before a separately approved Production execution:

1. Confirm Production journal is exactly 0000-0004 with matching hashes/timestamps and 17 application tables.
2. Enumerate all `dhoip_owner` members and assert the approved set.
3. Verify `dhoip_provisioning_issuer` and `dhoip_provisioner` exist with exact attributes and no memberships.
4. Verify pgcrypto HMAC and PGP functions and schema USAGE.
5. Verify backup/PITR/restore evidence and a change window.
6. Confirm all active clinical/registry staff have active department assignments.
7. Apply 0005 + 0006 through the existing runner as one transaction.
8. Run the mandatory postcondition gate: 7 journal rows, 23 tables, six admin/zero clinical permissions, trigger 1, seven policies, six provisioning tables, `staff_write`; admin 0/0, active Doctor 1/1, inactive Doctor 0/0; direct write denied; controlled write succeeds.
9. Seed signing keys and deployment identity before enabling the new staff-write application build.
10. Obtain an explicit governance decision on the security H1 residual (administrator can provision a separate clinical identity), with dual control or accepted monitoring.

If any condition cannot be evidenced, the decision reverts to NO-GO or defer.

## 13. Exact Files Inspected

- `scripts/db/migrate.mjs`
- `scripts/db/migration-integrity.mjs`
- `scripts/db/migration-policy.mjs`
- `scripts/db/approved-migrations.json`
- `drizzle/meta/_journal.json`
- `drizzle/0000_foundation.sql` through `drizzle/0006_system_admin_permission_separation.sql`
- `src/modules/staff/server/staff-write.ts`
- `src/modules/staff/server/service.ts`
- `src/modules/staff/server/actions.ts`
- `src/modules/departments/server/service.ts`
- `src/server/auth/staff.ts`
- `src/server/db/transaction.ts`
- `src/server/db/schema/staff.ts`
- `database/12-second-admin-provisioning` preparation files referenced by 0005
- `database/13-admin-recovery/01-preflight.sql`
- `database/13-admin-recovery/02-repair.sql`
- `database/13-admin-recovery/03-verify.sql`
- `database/13-admin-recovery/04-rollback.sql`
- Prior Stage 7 report and H1 report

## 14. Commands and Test Results

Disposable PostgreSQL 17.12 on port 55436; no Production connection. Exact connection URLs and secrets are omitted.

- `node scripts/db/migrate.mjs --apply` on `stage8_combined` after 0004: 7 applied, 23 tables.
- `node scripts/db/migrate.mjs --status`: applied 7, pending 0.
- Direct authenticated `employee_roles` insert: `ERROR: permission denied for table employee_roles`.
- Controlled `staff_write` positive: Doctor assigned to target.
- Controlled `staff_write` negative against active admin: `42501 Active administrators are owner-managed`.
- Admin permission checks: department.manage/create, employee.manage, role.manage all true.
- RLS counts: admin 0/0, active Doctor 1/1, inactive-department Doctor 0/0.
- Injected 0006 failure: `division by zero`, journal 5, provisioning tables 0, admin permissions 17.
- Retry with unchanged catalog: 7 applied, 23 tables, 6 provisioning tables, 6 admin permissions, trigger 1.
- Journal hashes/times verified for 0000-0006.
- `git diff --check`: exit 0.

## 15. Production Access and Write Statement

No Production connection was made for this stage. No Production schema, data, role, grant, permission, journal row, employee mapping, Clerk configuration, Hostinger configuration, or application code was changed.

No migration 0005 or 0006 was applied to Production. No administrator recovery SQL was executed. No dependencies were installed or updated. No commit, push, deploy, reset, clean, stash, or checkout was performed.

## 16. Worktree Integrity Report

Before investigation:

- Branch: `feature/hostinger-production-readiness`
- HEAD: `686f025220e8a25d0539b071920762004ee620c1`
- Entries: 110
- Modified: 34
- Untracked: 76
- Deleted: 0
- `git diff --check`: exit 0

After investigation and report creation:

- Branch: `feature/hostinger-production-readiness`
- HEAD: `686f025220e8a25d0539b071920762004ee620c1`
- Entries: 110
- Modified: 34
- Untracked: 76
- Deleted: 0
- `git diff --check`: exit 0
- Only new workspace artifact: this report.
- Existing dirty worktree preserved. Disposable PostgreSQL cluster and temporary catalogs were outside the repository and were removed after testing.
