# H1 Governance Investigation and Remediation

**Date:** 2026-12-07  
**Repository:** `C:\Projects\DHOIP-V1.0-Worktree`  
**Branch:** `feature/hostinger-production-readiness`  
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`  
**Scope:** local H1 role-model correction and read-only external investigation  
**Production changes:** none performed

## 1. Decision Summary

| Area | Decision | Basis |
|---|---|---|
| H1 local implementation | **PASS** | Migration `0006`, app authorization, RLS, and tests are present and passing locally. |
| Local security review | **PASS (no Critical/High)** | Independent review found no bypass; Medium follow-ups addressed or explicitly gated. |
| Actual Production investigation | **BLOCKED** | No authenticated Hostinger, Vercel, Supabase target-project, or Clerk Production access. |
| Production migration | **NOT PERFORMED / NO-GO** | `0006` is uncommitted and has not been applied outside disposable local PostgreSQL. |
| Production provisioning | **NO-GO** | Depends on authorized `0006` apply, Production verification, backup evidence, and candidate freeze. |
| Overall | **NO-GO for Production** | Local remediation does not establish Production state. |

The approved governance direction is that System Administrator must not automatically receive clinical/PHI or financial access. The local correction implements that direction without removing legitimate hospital administration, the Doctor role, Registry registration, or multi-admin/Admin A preservation.

## 2. Evidence Labels

- **[O]** Observed directly in the local repository or disposable local PostgreSQL 17.12 database.
- **[D]** Documented in an existing repository report.
- **[I]** Inferred from code or database design; not a Production observation.
- **[B]** Blocked; the required external system was not accessible or not authorized.

No Production permission inventory is claimed. Production state is unknown until an authorized read-only operator runs the verification queries in §12.

## 3. Constraints Preserved

- No commit, push, merge, deploy, reset, clean, stash, or checkout was performed.
- No Production database, Hostinger, Vercel, Supabase Production, or Clerk Production write was attempted.
- Existing working-tree changes were preserved. The candidate is intentionally uncommitted.
- No secret, connection string, API key, or password is recorded in this report.
- Disposable local test data only was used. The disposable PostgreSQL 17.12 cluster used for verification has been stopped and its temporary directory removed.

## 4. Actual Production Investigation

| Target | Attempted evidence | Result | Conclusion |
|---|---|---|---|
| Hostinger | Repository deployment report and local CLI/browser availability | **[D]** `docs/03-delivery/DHOIP-HOSTINGER-PRODUCTION-IMPLEMENTATION-REPORT.txt` records `Hostinger deployed: NO`, `Production database writes: NONE`, `Production DDL applied: NONE`. **[B]** No authenticated Hostinger access was available for a current read-only check. | Current Hostinger runtime/database state is **not verified**. |
| Vercel | CLI identity check | **[B]** Vercel CLI was logged out; no project/env/runtime access. | Production deployment identity is **not verified**. |
| Supabase | CLI project listing | **[B]** CLI listed accessible project `kzdnjygxwmmndkkqfbfp`; repository/local refs do not establish that this is the intended D.H.O.I.P. Production project. No read-only Production DB connection was made. | Do not inspect an unrelated project. Production DB and permission inventory are **not verified**. |
| Clerk Production | Credential/API access | **[B]** No Production Clerk credentials or authorized session. | Production identity/user state is **not verified**. |
| Backups / PITR / restore | Hosting/Supabase evidence | **[B]** No current backup, PITR, restore, or recovery-point evidence. | Production change remains blocked. |

**Important:** The local code and migration prove the intended control. They do **not** prove that any Production row currently has the corrected permission set, RLS policies, or trigger.

## 5. Root Cause

**[O]** Historical migration `0002_optimal_human_robot.sql` seeded `system_admin` with every seeded permission, including patient, encounter, consultation, and audit permissions.

**[O]** The application then relied on broad permission checks and did not consistently require an active department for:
- patient registry access;
- clinical workspace access;
- encounter creation in a selected department;
- role assignment for Registry users.

**[I]** This produced automatic clinical/PHI access for System Administrator and a mismatch with the approved governance direction. The database was the last line of defense; a missing department predicate could allow access where the app check was absent.

## 6. Permission Inventory

### Before H1 (intended model, local source)

| Class | Count | Keys |
|---|---:|---|
| Administrative | 6 | `employee.manage`, `department.manage`, `department.create`, `department.admin.all`, `role.manage`, `system.admin` |
| Clinical/PHI | 11 | `patient.search`, `patient.read`, `patient.register`, `patient.update`, `patient.duplicate.review`, `patient.duplicate.override`, `encounter.read`, `encounter.create`, `encounter.read.all`, `encounter.finalize`, `consultation.amend` |
| Financial | 0 | No financial permissions are seeded in the reviewed permission model. |
| Unclassified | 0 | All seeded keys are classified. |

### After H1 (local target)

| Role | Administrative | Clinical/PHI | Financial |
|---|---:|---:|---:|
| `system_admin` | 6 | **0** | **0** |
| `doctor` | 0 | Clinical permissions as seeded/assigned | 0 |
| `registry` | 0 | Registry registration permissions as seeded/assigned | 0 |

`system_admin` remains able to manage staff, departments, roles, and system administration. It cannot read patient records, encounters, consultations, addenda, or clinical audit events merely because it is System Administrator.

## 7. Local Remediation

### 7.1 Migration

**File:** `drizzle/0006_system_admin_permission_separation.sql`  
**Canonical SHA-256:** `5fbfa5cc53a7bec885fdaf53745451de30bc097257a5600e4165583e65beacc0`  
**Journal:** `drizzle/meta/_journal.json`, index `6`, `when=1796615100000`  
**Approval:** `scripts/db/approved-migrations.json`

The migration:
1. Creates `dhoip.enforce_system_admin_permission_separation()`.
2. Adds a `BEFORE INSERT OR UPDATE` trigger on `dhoip.role_permissions`.
3. Rejects any non-administrative permission for `system_admin` with SQLSTATE `42501`.
4. Deletes existing non-administrative `system_admin` grants, including clinical/PHI permissions.
5. Adds restrictive active-department RLS policies for:
   - `patients`
   - `patient_audit_events`
   - `patient_submission_idempotency`
   - `encounters`
   - `consultations`
   - `consultation_addenda`
   - `clinical_audit_events`

The migration is additive, forward-only, and does not rewrite `0000`–`0005`. Restrictive policies only combine with existing permissive policies and cannot broaden access.

### 7.2 Application authorization

- `src/server/auth/permissions.ts` classifies administrative, clinical/PHI, and financial permissions.
- `src/server/auth/staff.ts` exposes `activeDepartmentIds`; administrative GUC scope now uses active departments only.
- `src/modules/clinical/server/service.ts`:
  - requires clinical workspace permission and an active department;
  - limits the department picker to the employee’s active assigned departments;
  - rejects encounter creation in a department the employee is not actively assigned to.
- `src/modules/patient-registry/server/access.ts` now requires an explicit permission and an active department.
- `src/modules/staff/server/service.ts` requires an active department for both `doctor` and `registry` role assignment.
- Workspace pages and navigation hide or redirect clinical/registry routes when permission or department scope is absent.
- `system_admin` no longer receives a clinical bypass.

### 7.3 Tests

- `src/server/auth/h1-permission-separation.live.test.ts` asserts:
  - `system_admin` has exactly the administrative allowlist;
  - re-granting a clinical permission to `system_admin` fails with `42501`;
  - System Administrator can use staff/department administration but cannot use registry/clinical services;
  - a Doctor with an active assigned department can use clinical/registry services;
  - a Doctor without a department is denied;
  - a Doctor cannot create an encounter in an unassigned department;
  - database RLS returns zero patients for System Administrator and the no-department Doctor, and one for the assigned Doctor.
- `src/server/auth/permissions.test.ts` and `staff.test.ts` cover static classification and active-department behavior.
- Existing clinical, staff, departments, second-admin provisioning, and patient-registry live suites remain green.

## 8. Verification Evidence

| Check | Command | Result | Evidence |
|---|---|---|---|
| TypeScript | `npm run typecheck` | **PASS** | Exit 0, no diagnostics. **[O]** |
| Production build | `npm run build` | **PASS** | Next.js 16.4.6 compiled, TypeScript finished, 3/3 static pages generated. **[O]** |
| Unit suite | `npm test` | **PASS** | 17 files passed, 9 skipped; 95 tests passed, 52 skipped. **[O]** |
| H1 live suite | `npx vitest run src/server/auth/h1-permission-separation.live.test.ts` | **PASS** | 4/4 tests passed on disposable PG17.12. **[O]** |
| Clinical live workflow | `npx vitest run src/modules/clinical/server/service.live.test.ts` | **PASS** | 3/3 tests passed. **[O]** |
| Sequential live set | `npx vitest run --fileParallelism=false` over clinical, departments, staff, H1, second-admin, and registry | **PASS** | 5 files passed, 1 skipped; 27 tests passed, 9 skipped. **[O]** |
| Migration apply | `node scripts/db/migrate.mjs --apply` on `dhoip_h1c` | **PASS** | 7 applied, 0 pending, 23 application tables. **[O]** |
| Migration re-apply/status | `node scripts/db/migrate.mjs --apply` again | **PASS** | 7 applied, 0 pending, 23 application tables; idempotent runner state. **[O]** |
| Migration integrity | `--print-hashes` / manifest comparison | **PASS** | `0005` = `ef4cfb7...`; `0006` = `5fbfa5cc...`. **[O]** |
| Whitespace/diff | `git diff --check` | **PASS** | Exit 0. **[O]** |
| Candidate state | `git status --porcelain` | **Uncommitted** | 104 entries: 31 modified, 73 untracked, 0 deleted. **[O]** |

**Aborted scratch check:** A separate blank `dhoip_h1d` database was created to repeat the apply, but migration failed before journal creation because that blank database lacked the expected `pgcrypto` extension setup. No repository or Production change occurred. The verified `dhoip_h1c` disposable database was used for the evidence above.

## 9. Independent Reviews

### Security review

**Verdict:** No Critical or High findings; local runtime risk LOW.  
**Medium findings and disposition:**

1. **Drizzle schema/snapshot drift.** The hand-authored `0006` trigger and restrictive policies are not represented in the Drizzle schema/snapshot; a future `db:generate` could silently regress the hardening. **Open, release-gated:** do not run `db:generate` or accept generated schema migrations until the snapshot is reconciled. This does not affect applying `0006` through the reviewed SQL runner.
2. **Clinical oversight read scope.** Consultation/addendum/audit restrictive policies bind to the treating clinician, so a future `encounter.read.all` oversight role may not see other clinicians’ rows. **Open policy decision:** no seeded role currently holds `encounter.read.all`; the behavior fails closed. Documented for follow-up.
3. **Deactivated department in administrative scope.** Administrative GUC scope previously included inactive departments. **Fixed locally:** `setEmployeeScope` now uses `activeDepartmentIds`; H1 tests and typecheck pass.

Low findings were addressed where practical: registry access now requires an explicit permission; Registry role assignment now requires an active department. Clinical addendum ownership and test coverage of UPDATE escalation remain follow-ups.

### Database review

**Verdict:** No Critical findings; one High functional finding was addressed.  
**Findings and disposition:**

1. **High: encounter department picker vs RLS.** The app offered all active departments, but restrictive RLS required active assignment to the encounter department. **Fixed locally:** the picker now lists assigned active departments, `startEncounter` rejects unassigned departments, and the H1 live test covers the rejection.
2. **Medium: missing `0006_snapshot.json`.** Journaled migration has no Drizzle snapshot. **Open, release-gated:** the custom SQL runner is safe; schema generation is blocked until reconciled.
3. **Medium: child-table oversight semantics.** Same clinician-binding observation as security Medium 2. **Open policy decision; no current seeded role uses it.**

Migration hash, journal order, review marker, transaction safety, owner scope, and RLS posture were verified.

### Architecture review

**Verdict:** No Critical or High findings in the local correction.  
**Findings and disposition:**

1. **Medium: governance docs contradicted implementation.** Stage C1 and the second-admin runbook still described H1 as unresolved. **Fixed locally:** both now point to `0006` and require authorized Production apply/verification.
2. **Medium: Registry role assignment lacked department enforcement.** **Fixed locally:** `assignRole` now requires an active department for `registry` as well as `doctor`.
3. **Medium: tightened clinical read semantics.** Same oversight decision as above. **Open policy decision**, currently fail-closed.

**Residual architectural note:** Explicitly assigning a clinical role to a System Administrator employee would still grant clinical access through that explicit role. The automatic inheritance is removed; explicit combination remains a policy/approval decision.

## 10. Residual Blockers and Accepted Limitations

1. **Production investigation is blocked.** Hostinger, Vercel, intended Supabase project, and Clerk Production were not accessible with authorization. No Production conclusion is drawn.
2. **`0006` is not applied to Production.** No backup/PITR/restore evidence exists. Production migration remains NO-GO.
3. **Candidate is uncommitted.** The verifier must use the final working-tree snapshot and hashes, not `HEAD`.
4. **Drizzle schema/snapshot drift remains.** Do not run `db:generate` until reconciled.
5. **Live DB suites are not proven in CI.** They require a disposable database and `ALLOW_DESTRUCTIVE_DB_TESTS=1`; local pass is not continuous enforcement.
6. **Oversight read policy is intentionally narrow.** A future `encounter.read.all` role needs a separate policy/test decision.
7. **No Production backup or rollback rehearsal.** A forward-only remediation plan is required before any authorized apply.

## 11. Production Apply Preconditions

All are required before an authorized operator may apply `0006`:

1. Written change approval naming the exact candidate and migration hash.
2. Confirmed intended Supabase Production project and a read-only connection.
3. Recent verified backup plus PITR/restore evidence.
4. Recorded pre-change permission inventory and Admin A snapshot.
5. Maintenance/change window and owner-capable migration runner.
6. Apply `0006`; confirm the trigger, six administrative grants, seven restrictive policies, and zero clinical/PHI grants for `system_admin`.
7. Re-run registry, clinical, staff, Admin A preservation, and second-admin provisioning checks.
8. Record post-change evidence with PII/secrets redacted.

## 12. Production Verification Queries (Read-Only)

These are the required checks after an authorized apply; they were **not** run against Production:

```sql
select p.key
from dhoip.role_permissions rp
join dhoip.roles r on r.id = rp.role_id
join dhoip.permissions p on p.key = rp.permission_key
where r.key = 'system_admin'
order by p.key;

select tgname
from pg_trigger
where tgrelid = 'dhoip.role_permissions'::regclass
  and not tgisinternal;

select policyname
from pg_policies
where schemaname = 'dhoip'
  and policyname like '%require_active_department%'
order by policyname;
```

Expected: exactly six administrative keys, the separation trigger, and the seven restrictive policies. Any clinical/PHI key or missing policy is a failed verification.

## 13. Rollback

- `0006` is forward-only. Do not reverse the delete by re-seeding all permissions.
- If a rollback is required, prepare a separately reviewed migration that restores only explicitly approved grants, with a documented business decision.
- Preserve audit history and Admin A identity throughout.
- Do not disable the trigger or RLS as a shortcut.

## 14. Artifacts

- `drizzle/0006_system_admin_permission_separation.sql`
- `drizzle/meta/_journal.json`
- `scripts/db/approved-migrations.json`
- `src/server/auth/permissions.ts`
- `src/server/auth/staff.ts`
- `src/server/auth/h1-permission-separation.live.test.ts`
- `src/server/auth/permissions.test.ts`
- `src/server/auth/staff.test.ts`
- `src/modules/clinical/server/service.ts`
- `src/modules/patient-registry/server/access.ts`
- `src/modules/patient-registry/server/drizzle-repository.ts`
- `src/modules/staff/server/service.ts`
- `src/app/(workspace)/doctor/page.tsx`
- `src/app/(workspace)/patients/page.tsx`
- `src/app/(workspace)/patients/new/page.tsx`
- `docs/production-admin/STAGE-C1-LOCAL-REMEDIATION-AND-CANDIDATE-FREEZE.md`
- `docs/03-delivery/SECOND_PRODUCTION_ADMIN_PROVISIONING_RUNBOOK.md`

## 15. Final Gate

**H1 local implementation: PASS.**  
**Independent local review: PASS with accepted Medium follow-ups.**  
**Actual Production investigation: BLOCKED.**  
**Production migration/provisioning: NO-GO.**

The next permitted action is an authorized, read-only Production verification once access and backup evidence exist. Do not infer Production success from this report or from the disposable local database.
