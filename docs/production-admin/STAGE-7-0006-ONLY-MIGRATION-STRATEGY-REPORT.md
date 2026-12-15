# Stage 7 - 0006-Only Migration Strategy Investigation

**Date:** 2026-12-07  
**Repository:** `C:\Projects\DHOIP-V1.0-Worktree`  
**Branch:** `feature/hostinger-production-readiness`  
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`  
**Scope:** read-only investigation and disposable PostgreSQL testing  
**Production project named by the task:** `hdxjlkhhvjdyrhmquvho`  
**Production changes:** none

## 1. Executive Decision

**NO-GO - no safe 0006-only execution and journal reconciliation strategy proven.**

Migration `0006` is independently executable at schema state `0004`: a disposable PostgreSQL 17.12 database accepted it, produced exactly six administrative permissions for `system_admin`, zero clinical/PHI permissions, the separation trigger, and seven restrictive policies. It has no SQL object dependency on `0005`.

However, the existing runner cannot represent a 0006-only state:

- It computes pending migrations as `catalog.slice(journalRows.length)`.
- It requires the journal to be a contiguous prefix of the catalog.
- It has no migration selector.
- Applying the true 0006 journal row after five rows fails the prefix check against 0005.
- Inserting a false 0005 row makes the runner report success while 0005 objects are absent; this is fabricated history.
- After an out-of-band 0006 apply, the normal runner attempts 0005 and then fails on 0006's non-idempotent `CREATE FUNCTION`, rolling back 0005.

The SQL is therefore not the blocker; the truthful migration-history mechanism is. No tested, truthful, runner-compatible 0006-only mechanism exists. Production should remain unchanged until an authorized, reviewed path is chosen.

## 2. ECC Activation and Reviewer Evidence

ECC was active before investigation:

- `.opencode/ecc-install-state.json`: `schemaVersion: ecc.install.v1`, installed `2026-11-27T08:43:43.832Z`, target `opencode`.
- 327 skill directories, 19 agent files, and 105 command files.
- Skills loaded: `database-migrations`, `security-review`, `verification-loop`, `production-audit`, `deployment-patterns`.
- Reviewers used: `database-reviewer`, `security-reviewer`, `architect`.

### Independent reviewer outcomes

**`database-reviewer`: NO-GO.**

- Critical C1: 0006-only is structurally unrepresentable by the positional-prefix runner.
- Critical C2: the only runner-satisfying journal workaround is a false 0005 applied row; `verifyFinalState` does not verify 0005 objects, so it can report success with 0005 missing.
- High: 0006 is non-idempotent; all pending migrations share one transaction; a later normal run applies 0005, fails on 0006, and rolls back 0005.
- High: re-baselining by removing 0005 is a history rewrite and is not portable.
- High: 0005 prerequisites (provisioner roles and pgcrypto) are external and not preflighted.
- High: the final runner verification does not prove the 0006 security effects.

**`security-reviewer`: NO-GO for a durable or release path.**

- Critical: 0006-only cannot be journaled truthfully; the controlled migration path becomes permanently blocked.
- High: 0006 guards `role_permissions` but not direct clinical role assignment. Without 0005, `authenticated` retains INSERT/UPDATE on `employee_roles` from 0003, allowing an explicit clinical role to be attached to a `system_admin` employee. This was reproduced in the disposable 0006-only database.
- High: 0005 supplies the controlled staff-write guard, protected employees, append-only provisioning audit, and deployment/signing controls. The candidate application depends on those objects.
- Verified: 0006 itself grants no permissions; it retains all department-management permissions; it only tightens RLS; the identity repair remains separate.

**`architect`: NO-GO.**

- Critical: any 0006-only journal state that satisfies the runner either fails or records false 0005 history.
- High: the advisory lock is acquired after the journal snapshot and pending computation, leaving a TOCTOU window.
- High: the positional-prefix model cannot represent an out-of-band migration.
- High: one transaction couples 0005 and 0006.
- High: final verification does not assert 0006's six-permission, trigger, or policy postconditions.
- High: 0005 prerequisites are not preflighted.

No reviewer was unavailable. No reviewer recommendation was implemented.

## 3. Migration Runner Source Analysis

Primary files:

- `scripts/db/migrate.mjs`
- `scripts/db/migration-integrity.mjs`
- `scripts/db/migration-policy.mjs`
- `drizzle/meta/_journal.json`
- `scripts/db/approved-migrations.json`

### Discovery and execution

- `loadCatalog()` reads `_journal.json`, requires an approval entry for every tag, hashes each SQL file, checks the review marker or legacy baseline, and applies forbidden-SQL checks.
- The catalog is ordered by journal entry order. Duplicate tags and nonnumeric `when` values are rejected.
- `verifyJournalPrefix(rows, catalog)` requires row `i` to match `catalog[i]` by canonical hash or approved alias and exact `created_at`.
- Pending migrations are exactly:

```js
const pending = catalog.slice(before.rows.length);
```

- If the journal has five rows, pending is `[0005, 0006]` regardless of which schema objects already exist.
- There is no `--only`, `--to`, or tag selector. `parseArgs()` accepts exactly one of `--apply`, `--status`, or `--print-hashes`.
- `applyPending()` executes all pending migrations and their journal inserts inside one `sql.begin()` transaction.
- The journal table is created with `create table if not exists`; the runner does not validate an existing journal table's columns beyond later owner checks.
- The advisory lock is acquired **after** the snapshot, prefix verification, and pending computation. This is a concurrency/TOCTOU gap.
- `verifyFinalState()` checks journal length/prefix, schema ownership, generic object ownership, and approved legacy tables. It does not assert 0005 objects, 0006 permissions, the trigger, or the seven policies.
- Hash verification uses normalization of CRLF to LF. `0006` raw hash is `c9fe4e0b...`; canonical hash is `5fbfa5cc...`.

### Safeguards present and absent

| Risk | Safeguard | Result |
|---|---|---|
| Missing journal entry | Positional hash/timestamp validation | Usually caught; no explicit tag check |
| Out-of-order entry | Positional hash/timestamp validation | Caught |
| Hash mismatch | Approval manifest + canonical hash/aliases | Caught |
| Duplicate execution | No unique journal hash constraint; advisory lock after pending | Not fully guarded |
| Concurrent execution | `pg_try_advisory_lock` | Reduces concurrency but lock is acquired late |
| Partial execution | Single transaction for all pending | Atomic; post-commit verification failure requires manual reconciliation |
| 0006-only selection | No selector | Unsupported |
| Fabricated history | Journal length/prefix only; no object postconditions | False 0005 row can pass |
| Empty journal with existing app tables | Guard runs only when journal table is absent | Gap if journal exists but is empty |

## 4. Migration 0005 Dependency Analysis

`0005_second_admin_provisioning.sql` is 1,967 lines and creates a second-admin provisioning subsystem.

### Objects and changes

New tables:

1. `dhoip.deployment_identity`
2. `dhoip.protected_employees`
3. `dhoip.provisioning_audit_events`
4. `dhoip.signing_keys`
5. `dhoip.staff_write_nonces`
6. `dhoip.system_admin_provisioning_receipts`

Also created:

- Six owner-provision policies and ENABLE/FORCE RLS on the new tables.
- Foreign keys and indexes for the new tables.
- Functions:
  - `hmac_sha256`
  - `pgp_encrypt`
  - `pgp_decrypt`
  - `ensure_signing_key`
  - `verify_signed_payload`
  - `employee_has_permission`
  - `is_protected_employee`
  - `employee_has_active_system_admin`
  - `append_provisioning_audit`
  - `expire_matching_receipts`
  - `enforce_privileged_employee_write`
  - `block_provisioning_audit_mutation`
  - `enforce_receipt_lifecycle`
  - `issue_system_admin_receipt`
  - `provision_system_admin`
  - `void_system_admin_receipt`
  - `provisioning_receipt_status`
  - `staff_write`
- Triggers on `employees`, `employee_roles`, `employee_departments`, and `protected_employees` enforcing owner-only controlled writes.
- Append-only triggers on `provisioning_audit_events`.
- Receipt lifecycle trigger.
- Revokes of direct INSERT/UPDATE on `employees`, `employee_roles`, `employee_departments`, and INSERT on `employee_audit_events` from `authenticated`.
- Schema USAGE and function EXECUTE grants for `dhoip_provisioning_issuer` and `dhoip_provisioner`; `staff_write` EXECUTE to `authenticated`.
- A strict verification DO block checking role attributes, memberships, grants, RLS/FORCE RLS, function ownership, search path, and append-only triggers.

### Prerequisites

- `dhoip_provisioning_issuer` and `dhoip_provisioner` must exist before the migration; it raises if either is missing.
- The roles must have no memberships and the expected login/no-inherit/no-bypass attributes.
- pgcrypto HMAC/PGP functions must be available in `extensions` or `public`, with schema USAGE for `dhoip_owner`.
- The runtime roles `anon`, `authenticated`, `dhoip_app`, `service_role`, and `authenticator` must satisfy the migration's membership checks where present.
- The migration does not create roles; the runner forbids role DDL.

### Dependency relationship to 0006

- 0006 contains no reference to any 0005-created table, function, trigger, role, or schema object.
- Applying 0006 at 0004 succeeded with zero 0005 provisioning tables and no `provision_system_admin` function.
- Therefore 0006 has no **SQL object dependency** on 0005.
- 0005 is not necessary for the H1 permission deletion, separation trigger, or restrictive policies.
- 0005 **is** necessary for the broader security posture: controlled staff writes, protected administrator records, provisioning audit, and the missing database-level guard against assigning clinical roles to a System Administrator.
- Applying 0005 is outside the requested 0006-only recovery scope and introduces substantial additional schema, function, role, and privilege changes.

## 5. Migration 0006 Prerequisite and Effect Analysis

`0006_system_admin_permission_separation.sql` has 475 lines.

### Prerequisites found by tracing SQL

- `dhoip.roles`, `dhoip.permissions`, `dhoip.role_permissions` (created by 0000/0002)
- `dhoip.employees`, `dhoip.employee_roles`, `dhoip.employee_departments`, `dhoip.departments`
- `dhoip.patients`, `dhoip.patient_audit_events`, `dhoip.patient_submission_idempotency`
- `dhoip.encounters`, `dhoip.consultations`, `dhoip.consultation_addenda`, `dhoip.clinical_audit_events`
- `authenticated` role and existing permission-backed permissive policies

All are present at 0004. No 0005 object is referenced.

### Effects

- Creates `dhoip.enforce_system_admin_permission_separation()`.
- Adds a `BEFORE INSERT OR UPDATE` trigger on `dhoip.role_permissions` rejecting any non-administrative permission for `system_admin` with SQLSTATE `42501`.
- Deletes every current non-administrative `system_admin` permission. In the disposable 0004 state this removed 11 rows and left exactly:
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
- Does not grant any table or function permission.
- Does not change `department.manage`, `department.create`, `department.admin.all`, or `system.admin`; department management remains available.
- Does not change administrator identity mappings.
- Is not idempotent: `CREATE FUNCTION` has no `OR REPLACE`; a second execution fails before reaching the trigger/policy drops.
- Has no down migration. Rollback would require a reviewed forward migration; the trigger prevents restoring clinical permissions without first removing/changing the trigger.

## 6. Disposable-Database Test Evidence

Environment:

- Disposable PostgreSQL 17.12 cluster at `%TEMP%\opencode\dhoip-stage7-pg` on port 55435.
- Test roles matched runner requirements; pgcrypto was installed in `extensions` for the 0005 test.
- No Production database was used for test execution.

### Test A - Normal sequential 0000-0006

Setup required pgcrypto and provisioning roles because 0005 checks them.

`node scripts/db/migrate.mjs --apply` on `stage7_seq`:

- First attempts failed before 0005 because pgcrypto was absent and schema USAGE was not granted.
- After installing `pgcrypto` in `extensions` and granting USAGE, the sequential apply succeeded.
- Final: `applied=7, pending=0, application_tables=23`.
- `system_admin`: 6 administrative permissions, 0 clinical/PHI.
- Trigger: 1.
- Restrictive policies: 7.
- 0005 provisioning tables: 6.
- `staff_write`: present.

### Test B - 0006 alone at 0004

Setup: a temporary catalog containing only 0000-0004 was applied to `stage7_0004` with the runner.

- At 0004: journal 5, application tables 17, `system_admin` 17 permissions, trigger 0.
- Applied 0006 in a single `SET LOCAL ROLE dhoip_owner` transaction.
- 0006 returned success; `DELETE 11`.
- After: journal still 5; application tables 17; `system_admin` exactly 6, clinical/PHI 0; trigger 1; policies 7.
- 0005 provisioning tables: 0; `provision_system_admin`: absent.
- Department keys present: `department.admin.all`, `department.create`, `department.manage`.

### Test C - 0005 dependency

Test B itself establishes that 0006 can execute without any 0005 object. The 0006 SQL contains no reference to 0005 objects, and the successful run had zero 0005 tables/functions. There is no SQL schema dependency.

This does not prove a complete security posture; the 0006-only database lacks 0005's controlled-write, protected-admin, provisioning audit, and role-assignment safeguards.

### Test D - Journal integrity

On the 0006-applied, 5-row journal:

`node scripts/db/migrate.mjs --status`

```text
database=stage7_0004; applied=5; pending=2; application_tables=17; legacy_tables=0
pending 0005_second_admin_provisioning
pending 0006_system_admin_permission_separation
```

Inserting the true 0006 journal row at the end (`hash=5fbfa5cc...`, `created_at=1796615100000`) then running status failed:

```text
Migration journal checksum mismatch at 0005_second_admin_provisioning.
```

A normal `--apply` after 0006-only ran 0005 and then failed on 0006:

```text
migration transaction failed before commit; function "enforce_system_admin_permission_separation" already exists with same argument types; journal_rows_after_failure=5
```

After that failure: journal 5; 0005 tables 0; `system_admin` 6. The 0005 changes rolled back with 0006's failure.

### Test E - Failure and retry

On a separate 0004 database, 0006 was executed in a transaction followed by a deliberate `SELECT 1/0`.

- Transaction aborted; after failure: journal 5, `system_admin` 17, trigger 0, policies 0, function 0.
- Retrying 0006 without the injected error succeeded: `system_admin` 6, trigger 1, policies 7.
- This proves the SQL statements are transactional under a single transaction.
- It does not make 0006 idempotent or journal-compatible after an out-of-band apply.

### Additional security test

On the 0006-only database, 0003's direct grants to `authenticated` on `employee_roles` remained. Using `authenticated`, `request.dhoip.manage_roles=true`, and `request.dhoip.employee_id` set, a direct insert attached the `doctor` role to an employee who also held `system_admin`.

Observed: `INSERT 0 1`, active doctor assignment 1.

This demonstrates that 0006-only does not enforce the separation against explicit clinical role assignment; 0005's controlled-write/revoke controls are absent.

## 7. Journal Integrity Analysis

The runner's model is strictly positional:

- Five journal rows mean `0000` through `0004`.
- Pending is `catalog.slice(5)`, which is `[0005, 0006]`.
- A true 0006 row in position 5 is compared against 0005's hash and timestamp and is rejected.
- A false 0005 row plus a true 0006 row can pass prefix/length checks; `verifyFinalState` does not assert that 0005's six tables, functions, and triggers exist. This would record false history and permanently hide the missing 0005 subsystem from the runner.
- Removing 0005 from the catalog/journal is a re-baseline, not a truthful history; it breaks any environment that recorded 0005 and abandons the second-admin subsystem.
- There is no per-tag applied/skipped model, no dependency metadata, and no postcondition check for 0006.
- The advisory lock is acquired after pending is computed, so it does not serialize the decision.

**Conclusion:** No truthful, runner-compatible journal representation of a 0006-only state was found or proven.

## 8. Strategy Comparison

| Strategy | Result | Reason |
|---|---|---|
| A - Normal sequential 0005 then 0006 | **Conditionally viable, not approved here** | It is the only current mechanism that yields a truthful 7-row journal and complete schema/security posture. It applies 0005's much larger provisioning subsystem, requires pre-existing provisioning roles and pgcrypto, and is outside the requested 0006-only scope. Requires separate review/approval, backup/PITR, prerequisite verification, and post-apply 0006 assertions. |
| B - Dedicated 0006-only executor with truthful journal | **NO-GO / not proven** | 0006 SQL succeeds at 0004, but the current runner has no truthful journal representation. A true 0006 row fails prefix validation; a fabricated 0005 row is false history. |
| C - Runner enhancement / skip-aware journal | **NO-GO today** | Potentially the only safe 0006-only design, but it is unimplemented and untested. It would require explicit skipped/deferred records, dependency validation, postconditions, and disposable tests. No source change was made or authorized. |
| D - Re-baselining or reconciliation | **NO-GO** | Removing 0005 or fabricating journal rows rewrites history, breaks existing environments, and can hide missing 0005 controls. |
| E - Defer 0006 | **Mechanically safe, but does not remediate H1** | Leaves Production at 0004 with the over-broad `system_admin` permission set and no separation trigger/restrictive H1 policies. Acceptable only as a documented temporary hold with compensating controls and a follow-up. |

No "GO - 0006-only strategy proven safe" is possible from this evidence.

## 9. Security Impact Assessment

### Confirmed safe effects of 0006 SQL

- No `GRANT` or `REVOKE` statements.
- Removes exactly 11 non-administrative permissions from `system_admin`.
- Retains all six administrative permissions, including department management.
- Adds a trigger blocking non-administrative permissions for `system_admin`.
- Adds restrictive policies that only narrow access; they do not grant.
- Existing permissive policies remain; RLS/FORCE RLS is not disabled.
- Administrator identity repair is separate in `database/13-admin-recovery/`; 0006 is a prerequisite for its six-permission assertion, not the repair itself.
- Deferred registry and doctor identity mappings are not touched by 0006.

### Security gaps in the 0006-only state

- Direct clinical role assignment: 0003 grants `authenticated` INSERT/UPDATE on `employee_roles`; 0006 only guards `role_permissions`. Without 0005's write guard/revokes, an explicit `doctor` role can be assigned to a `system_admin` employee. Reproduced in the disposable database.
- 0005's controlled-write, protected-admin, signing-key, provisioning-audit, and deployment-identity controls are absent.
- The candidate application's staff-write path depends on 0005's `staff_write` function, so a 0006-only database is not release-complete.
- The trigger is invoker-security and fails open if the role row is not visible; current roles can read it, but this is fragile.
- 0006 has no function `REVOKE ALL ... FROM PUBLIC`; it relies on the runner/owner and default privileges.
- 0006's consultation/addenda/audit policies bind to the treating clinician, which can restrict future `encounter.read.all` oversight.
- The runner reports a generic "migration ok"; it does not verify the six-permission allowlist, trigger, or seven policies.

The SQL's separation effect is real, but 0006-only is not a complete security boundary.

## 10. Recommended Next Step

**Do not apply 0006 alone, do not insert a 0006 journal row, and do not fabricate a 0005 row.**

Choose one of these separately authorized paths:

1. **Preferred:** authorize and preflight a normal 0005 + 0006 apply through the existing runner, after confirming:
   - Production journal is exactly 0000-0004;
   - `dhoip_provisioning_issuer` and `dhoip_provisioner` exist with the required attributes and no memberships;
   - pgcrypto is installed and accessible;
   - backup/PITR/restore evidence and a change window exist;
   - the runner lock race is addressed or a strict single-runner discipline is enforced;
   - post-apply checks assert six admin permissions, zero clinical/PHI, the trigger, and seven policies.
2. **Safe temporary hold:** defer 0006 and document the residual H1 risk and compensating controls. This does not fix the over-broad administrator permission set.
3. **Future 0006-only option:** commission a reviewed runner/journal enhancement with an explicit skipped/deferred record, dependency validation, postconditions, and disposable tests. This is not proven today.

## 11. Files Inspected

- `scripts/db/migrate.mjs`
- `scripts/db/migration-integrity.mjs`
- `scripts/db/migration-policy.mjs`
- `scripts/db/approved-migrations.json`
- `drizzle/meta/_journal.json`
- `drizzle/0000_foundation.sql`
- `drizzle/0001_foundation_security.sql`
- `drizzle/0002_optimal_human_robot.sql`
- `drizzle/0003_faulty_scorpion.sql`
- `drizzle/0004_unknown_shotgun.sql`
- `drizzle/0005_second_admin_provisioning.sql`
- `drizzle/0006_system_admin_permission_separation.sql`
- `database/13-admin-recovery/01-preflight.sql`
- `database/13-admin-recovery/02-repair.sql`
- `database/13-admin-recovery/03-verify.sql`
- `database/13-admin-recovery/04-rollback.sql`
- `src/server/db/schema/provisioning.ts`
- `src/modules/staff/server/staff-write.ts`
- `docs/production-admin/H1-GOVERNANCE-INVESTIGATION-AND-REMEDIATION.md`
- Existing Stage 1 access/identity report

## 12. Commands Executed and Test Results

Commands were run only against disposable databases and local source. Connection strings and secrets are omitted.

- `node scripts/db/migrate.mjs --apply` on `stage7_seq`: final 7 applied, 23 tables.
- `node scripts/db/migrate.mjs --apply` with a temporary 0000-0004 catalog on `stage7_0004`: 5 applied, 17 tables.
- `psql` transaction: `BEGIN; SET LOCAL ROLE dhoip_owner; \i 0006...; COMMIT;` on `stage7_0004`: success; journal remained 5; 6 admin, 0 clinical, trigger 1, policies 7.
- `node scripts/db/migrate.mjs --status` on `stage7_0004`: applied 5, pending 2 (`0005`, `0006`).
- Insert true 0006 journal row at end; `--status`: failed prefix checksum at 0005; row removed afterward.
- `node scripts/db/migrate.mjs --apply` after 0006-only: 0005 applied then failed at 0006 `CREATE FUNCTION`; journal remained 5; 0005 objects 0.
- Failure injection: 0006 plus `SELECT 1/0` rolled back to journal 5, 17 admin permissions, no trigger/policies/function; retry succeeded.
- Direct-role test: authenticated insert of `doctor` role to a `system_admin` employee succeeded under 0006-only.
- Production read-only attempt: failed authentication for the configured temporary migrator; no Production query executed.
- `git diff --check`: exit 0.

## 13. Production Access Performed

A read-only Production catalog/journal inspection was attempted using the configured temporary `dhoip_migrator` connection and `SET LOCAL ROLE dhoip_owner`.

Result:

```text
password authentication failed for user "dhoip_migrator"
```

No Production query, catalog read, journal read, or migration was completed. The operator-provided five-entry journal state (`0000`-`0004`) is accepted as the investigation input and is not independently verified here.

No credentials or connection strings were printed.

## 14. Confirmation of No Production Writes

- No Production migration was applied.
- No Production schema, data, role, grant, permission, or journal row was changed.
- No administrator identity mapping or recovery SQL was executed.
- No Clerk or Hostinger configuration was changed.
- No dependency was installed or updated.
- No commit, push, deploy, reset, clean, stash, or checkout was performed.
- No secret was printed.
- No 0005 or 0006 journal row was inserted into Production.
- No migration file or runner was modified.

The only workspace file created is this report.

## 15. Worktree Integrity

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
- The existing dirty worktree was not cleaned, reset, stashed, or overwritten.
- The disposable PostgreSQL cluster and temporary catalog were outside the repository and were stopped/removed after testing.
