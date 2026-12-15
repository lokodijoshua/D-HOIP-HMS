# Stage 9 - Production Preflight and Combined Migration Readiness Verification

**Date:** 2026-12-08  
**Repository:** `C:\Projects\DHOIP-V1.0-Worktree`  
**Branch:** `feature/hostinger-production-readiness`  
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`  
**Target project named by the task:** `hdxjlkhhvjdyrhmquvho`  
**Scope:** read-only Production preflight and verification  
**Production writes:** none

## 1. Executive Decision

**NO-GO - PRODUCTION EXECUTION NOT SAFE.**

The combined 0005 + 0006 sequence remains the correct migration strategy from Stage 8, but the Production preflight does not pass. Three hard blockers alone prevent safe execution:

1. `dhoip_migrator` authentication fails, so the Production journal and owner-protected state are unreadable.
2. `dhoip_provisioning_issuer` and `dhoip_provisioner` do not exist; migration 0005 raises before commit when either is missing.
3. `pgcrypto` exists in the `extensions` schema, but `dhoip_owner` lacks `USAGE` on that schema; 0005's HMAC/PGP path will fail.

Additional blockers:

- `dhoip_owner` has an unexpected `postgres` recursive member; `postgres` is SUPERUSER, CREATEROLE, CREATEDB, REPLICATION, LOGIN, and BYPASSRLS. This is an unapproved owner trust path.
- The exact Production journal prefix is unverified.
- Current backups are 7 completed physical backups, not the previously recorded 8; `pitr_enabled=false`; no restore rehearsal (user waiver recorded).
- Signing keys, deployment identity, and Staff Write application configuration are absent/unverified.
- Active clinical/registry department assignments cannot be verified reliably through the available RLS path.
- The candidate worktree remains uncommitted; the exact execution artifact is not frozen.

No Production write was performed.

## 2. ECC Activation Evidence

The installed ECC state was inspected:

- `.opencode/ecc-install-state.json`: `schemaVersion: ecc.install.v1`, installed `2026-11-27T08:43:43.832Z`, target `opencode`.
- 327 skill directories, 19 agent files, and 105 command files.
- Skills loaded: `database-migrations`, `security-review`, `verification-loop`, `production-audit`, `deployment-patterns`.
- Reviewers invoked: `database-reviewer`, `security-reviewer`, `architect`.

All three reviewers returned a result. None was unavailable. No reviewer recommendation was implemented.

## 3. Repository Identity and Worktree Integrity

### Current repository

- Root: `C:\Projects\DHOIP-V1.0-Worktree`
- Remote: `https://github.com/lokodijoshua/D-HOIP-HMS.git`
- Branch: `feature/hostinger-production-readiness`
- HEAD: `686f025220e8a25d0539b071920762004ee620c1`
- Working-tree entries: 110
- Modified: 34
- Untracked: 76
- Deleted: 0
- `git diff --check`: exit 0

These counts match the Stage 8 report baseline. Stage 8 report is present at `docs/production-admin/STAGE-8-COMBINED-MIGRATION-SECURITY-REPORT.md`.

### Other worktree

`C:\Users\USER\Desktop\DHOIP Production` exists and is a separate Git worktree of the same remote:

- Branch: `feature/m2-stage-b-security-spike`
- HEAD: `8fb85980b5c7472f300433ae2ee1895d67784c76`
- Status: clean (0 entries)
- Stage 8 report: absent

It does not match the Stage 8 baseline. It was not used, copied, merged, reset, or switched. The Stage 9 investigation remains in `C:\Projects\DHOIP-V1.0-Worktree`.

## 4. Production Project Verification

| Check | Result | Evidence |
|---|---|---|
| Intended Supabase project `hdxjlkhhvjdyrhmquvho` | `[VERIFIED]` active | `supabase projects list` shows `ACTIVE_HEALTHY`; not linked. |
| Pooler host `aws-0-eu-west-1.pooler.supabase.com:5432` | `[VERIFIED]` | `DATABASE_URL` and `MIGRATION_DATABASE_URL` host/port match; no values printed. |
| Invalid reference ending in `vbo` | `[VERIFIED]` not used | No connection or query was made to it. |
| `dhoip_migrator` read/write route | `[BLOCKED]` | Authentication fails with `password authentication failed for user "dhoip_migrator"`. |
| `dhoip_app` read-only catalog route | `[VERIFIED]` | Read-only transaction succeeds as `session_user=dhoip_app`, `current_user=dhoip_app`, `transaction_read_only=on`. |

The project identity is confirmed. The approved owner-capable migration identity is not usable.

## 5. Migration Journal Verification

| Required check | Result | Evidence |
|---|---|---|
| Exactly five entries, 0000-0004 | `[BLOCKED]` | Journal table exists, but `dhoip_app` cannot read `drizzle`; migrator cannot authenticate. |
| Hashes match approved catalog | `[BLOCKED]` | No journal rows read. |
| Timestamps/order satisfy prefix | `[BLOCKED]` | No journal rows read. |
| No unexpected entries | `[BLOCKED]` | No journal rows read. |
| Production at expected 0004 state | `[INFERENCE]` only | Schema objects indicate 0004: 17 application tables + 2 approved Stage B legacy tables; no 0005 tables; no 0006 trigger/policies; `system_admin` has 17 permissions. |

Repository inputs inspected:

- `drizzle/meta/_journal.json`: seven catalog entries; 0005 `when=1796614980676`, 0006 `when=1796615100000`.
- `scripts/db/approved-migrations.json`: 0005 canonical hash `ef4cfb7e...b5ac`; 0006 canonical hash `5fbfa5cc...eacc0`.
- `scripts/db/migrate.mjs` and `scripts/db/migration-integrity.mjs`: prefix hash/timestamp verification and `catalog.slice(rows.length)` pending model.

The schema state is consistent with 0004, but the journal prefix is not independently proven. Under the Stage 9 rules this is a blocker.

## 6. Owner Membership Audit

Read-only `pg_auth_members` via `dhoip_app` (catalog access only; no owner role used):

| Member | Granted role | ADMIN | INHERIT | SET |
|---|---|---:|---:|---:|
| `dhoip_migrator` | `dhoip_owner` | false | false | true |
| `postgres` | `dhoip_owner` | direct/recursive | - | - |

Other role attributes observed:

- `dhoip_owner`: NOLOGIN, NOSUPERUSER, NOBYPASSRLS, NOCREATEROLE, NOCREATEDB, NOREPLICATION.
- `dhoip_migrator`: LOGIN, NOINHERIT, NOSUPERUSER, NOBYPASSRLS, NOCREATEDB, NOCREATEROLE, NOREPLICATION.
- `postgres`: LOGIN, SUPERUSER, CREATEROLE, CREATEDB, REPLICATION, BYPASSRLS, INHERIT.
- `dhoip_app`: LOGIN, NOINHERIT, NOSUPERUSER, NOBYPASSRLS, NOCREATEDB, NOCREATEROLE; member of `authenticated` with ADMIN=false, INHERIT=false, SET=true.
- `service_role`: BYPASSRLS, standard Supabase platform role.

**Critical blocker:** `postgres` is a recursive member of `dhoip_owner` and is a superuser/BYPASSRLS role. It can obtain owner privileges and bypass the 0005 guard and 0006 RLS. It was not used, but its membership is unapproved. The expected owner membership is not satisfied.

## 7. Migration 0005 Provisioning Prerequisites

| Prerequisite | Result | Evidence |
|---|---|---|
| `dhoip_provisioning_issuer` exists | `[BLOCKED]` | Absent from `pg_roles`. |
| `dhoip_provisioner` exists | `[BLOCKED]` | Absent from `pg_roles`. |
| Exact role attributes | `[BLOCKED]` | Cannot ensure absent roles have LOGIN/NOINHERIT/NOBYPASSRLS/NOSUPERUSER/NOCREATEDB/NOCREATEROLE. |
| No memberships | `[BLOCKED]` | Cannot verify absent roles. |
| `deployment_identity` table/row | `[BLOCKED]` | 0005 table absent; 0005 not applied. |
| Six provisioning tables | `[BLOCKED]` | 0 present. |
| `staff_write` function | `[BLOCKED]` | 0 present. |
| Provisioning audit, signing keys, nonce tables | `[BLOCKED]` | 0 present. |

Repository prerequisite script `database/12-second-admin-provisioning/00-provisioning-roles.sql` creates the two roles outside the migration. `0005` explicitly raises `55000` if either is missing. Creating them requires a CREATEROLE/superuser route, which the current owner role does not provide and which is a separate approved Production change.

## 8. Cryptographic Prerequisites

| Check | Result | Evidence |
|---|---|---|
| pgcrypto extension | `[VERIFIED]` present | `pg_extension`: `pgcrypto` in schema `extensions`. |
| `extensions.hmac` | `[VERIFIED]` exists | Function rows in `pg_proc`. |
| `extensions.pgp_sym_encrypt` | `[VERIFIED]` exists | Function rows in `pg_proc`. |
| `extensions.pgp_sym_decrypt` | `[VERIFIED]` exists | Function rows in `pg_proc`. |
| `dhoip_owner` USAGE on `extensions` | `[BLOCKED]` | `has_schema_privilege('dhoip_owner','extensions','USAGE') = false`. |
| `dhoip_owner` USAGE on `dhoip` | `[VERIFIED]` true | Catalog check. |
| `staff-write` signing key row | `[BLOCKED]` | `signing_keys` table absent until 0005; no key configured. |
| `provisioning-pii` key | `[BLOCKED]` | No 0005 table/key. |
| `provisioning-attestation` key | `[BLOCKED]` | No 0005 table/key. |
| Application `STAFF_WRITE_KEY_ID` | `[BLOCKED]` | Absent from `.env.local`. |
| Application `STAFF_WRITE_SIGNING_KEY` | `[BLOCKED]` | Absent from `.env.local`. |

The extension exists, but the owner cannot use the required extension schema. The migration's HMAC self-check and its runtime PGP/HMAC path would fail.

## 9. Active Staff Department Assignment Findings

A read-only authenticated-RLS query returned 0 active employees, 0 active clinical staff, and 0 active clinical staff without a department. Those zeros are **not reliable evidence**: the session did not carry a verified application employee claim, so RLS filtered the rows.

- `[BLOCKED]` Active clinical/registry staff department readiness is not independently verified.
- No employee, department, role, Clerk mapping, registry identity, or doctor identity was changed.
- The 0006 restrictive policies require an active department for clinical/PHY access. A clinician without an active department could lose access after 0006.
- Remediation must happen only after an approved owner/read-only identity is available.

## 10. Backup, PITR, and Recovery Evidence

Current `supabase backups list --project-ref hdxjlkhhvjdyrhmquvho --output json`:

| Check | Result |
|---|---|
| Physical backups visible | `[VERIFIED]` 7 records, all `COMPLETED` |
| Latest physical backup | `[VERIFIED]` `2026-12-07T06:28:17.080Z` |
| Expected previous count | `[OBSERVED]` 8 in Stage 4/Stage 3; current count is 7 |
| PITR enabled | `[OBSERVED]` `pitr_enabled: false` |
| Wal-g/physical backup enabled | `[OBSERVED]` `walg_enabled: true` |
| Restore rehearsal | `[USER DECISION]` explicitly waived per Stage 4; not performed |
| Restoreability proven | `[BLOCKED]` no restore test; physical backups are not a restore proof |

The current physical backup evidence is recent, but PITR is disabled and restoreability is unproven. The count differs from the previously recorded eight. This is not sufficient for a destructive authorization migration without an explicit risk acceptance and a forward-fix/recovery plan.

## 11. Deployment Readiness

| Requirement | Result | Evidence |
|---|---|---|
| Supabase project binding | `[VERIFIED]` | Project `hdxj...` active; pooler host matches local configuration. |
| Hostinger deployed Supabase binding | `[UNVERIFIED]` | No Hostinger read-only access; no deployed environment evidence. |
| Clerk Production instance | `[UNVERIFIED]` | No authorized Clerk MCP/CLI session; local key mode is `pk_test_`. |
| Deployment identity row | `[BLOCKED]` | 0005 table absent; no deployment identity. |
| Staff-write signing key config | `[BLOCKED]` | Local `.env.local` lacks `STAFF_WRITE_KEY_ID` and `STAFF_WRITE_SIGNING_KEY`; no Production evidence. |
| Required environment names | `[PARTIAL]` | Local file has Supabase/Clerk/database names, but no Staff Write keys; Hostinger not inspected. |
| Deployed build compatible with combined schema | `[UNVERIFIED]` | Current build is local/uncommitted; no deployed build inspection. |
| Protected Admin A snapshot | `[BLOCKED]` | No owner route; no live snapshot. |

Local `.env.local` contains the target project ref and pooler host, but it is local configuration, not proof of Hostinger/Clerk deployment binding. The candidate app/DB changes and Staff Write keys are not frozen.

## 12. H1 Governance Acceptance

`[USER DECISION]` The user explicitly accepted the temporary Security H1 residual:

- A `system_admin` may provision a separate employee identity with a clinical role without dual approval.
- Dual-control approval architecture is deferred to a future phase.
- No implementation of dual control is authorized in this stage.

Existing audit capability:

- `employee_audit_events` records employee/role changes (append-only protections are part of 0005's provisioning design, not this preflight).
- No SIEM export, alerting, dual control, or periodic access-review evidence was found.
- No new monitoring or approval workflow was implemented.
- The H1 acceptance does not waive the owner/superuser trust blocker or the missing migration prerequisites.

## 13. Mandatory Postcondition Checklist for a Future Approved Execution

Do not execute these now. After a separately approved combined apply, run an owner-capable read-only gate:

1. Journal exactly 7 entries, 0000-0006, hashes/timestamps match the approved manifest.
2. Application tables = 23, Stage B legacy tables = 2 (Production total 25).
3. `system_admin` exactly six administrative permissions and zero clinical/PHI permissions.
4. Separation trigger `role_permissions_system_admin_separation` exists, enabled, exactly one.
5. Exactly seven `*_require_active_department` restrictive policies.
6. Six 0005 provisioning tables exist with ENABLE and FORCE RLS.
7. `staff_write` exists, owner-owned, SECURITY DEFINER, pinned search_path, correct grants.
8. `authenticated` direct INSERT/UPDATE on `employee_roles`, `employees`, and `employee_departments` denied.
9. Valid controlled `staff_write` provisioning succeeds in a rolled-back test or approved fixture.
10. Controlled assignment of a clinical role to an active `system_admin` is denied.
11. `department.manage`, `department.create`, `employee.manage`, and `role.manage` remain true for `system_admin`.
12. `system_admin` sees 0 patients and 0 encounters.
13. Active-department Doctor sees expected authorized records.
14. Inactive-department Doctor sees 0 patients and 0 encounters.
15. Provisioning audit and nonce replay protection work.
16. Protected administrator controls remain effective.
17. Owner membership audit after the window contains only the approved set; migrator membership is revoked/rotated.

Exact SQL/commands should be derived from `database/12-second-admin-provisioning/01-verification.sql`, `database/13-admin-recovery/01-preflight.sql`, and the Stage 8 disposable assertions. None of these Production assertions have been executed.

## 14. Reviewer Verdicts

### database-reviewer

**NO-GO.**

- Critical: provisioning roles absent; migration 0005 aborts.
- Critical: `dhoip_owner` lacks `extensions` USAGE; 0005 crypto self-check aborts.
- Critical: `dhoip_migrator` cannot authenticate; journal unreadable.
- High: journal prefix unverified; owner trust includes `postgres`; active clinical department readiness unverified; Stage B legacy table ownership/RLS unverified; backup/PITR/restore incomplete; deployment identity/keys absent; runner does not assert 0005/0006 postconditions.
- It would move to GO WITH FIXES only after roles, extensions USAGE, migrator journal access, legacy table verification, staff assignments, backup/recovery, and postcondition gates are evidenced.

### security-reviewer

**NO-GO.**

- Critical: artifact is unfrozen/uncommitted; Production is still pre-H1 with 17 permissions; owner membership includes `postgres` superuser/BYPASSRLS.
- High: H1 acceptance has no dual control or monitoring; provisioning roles absent; pgcrypto owner USAGE absent; PITR/restore insufficient; postcondition verification absent; deployment identity/keys absent; app/DB deploy ordering not frozen; local secret handling and journal/role evidence incomplete; GUC trust unverified.
- It would move to GO WITH FIXES only after candidate freeze, owner re-baseline, role creation, crypto USAGE, recovery, postcondition gate, H1 monitoring/acceptance, app/DB pairing, and GUC trust are evidenced.

### architect

**NO-GO.**

- Target and pre-state are consistent with 0004.
- Hard failures: migrator authentication/journal, provisioning roles, extensions USAGE.
- High risk: owner trust graph contains `postgres`; candidate is unfrozen; deploy readiness and key/deployment identity are incomplete; backup/PITR waiver; Stage B legacy table verification; postcondition gate missing.
- It would move to GO WITH FIXES after the hard gates and owner/deployment/recovery evidence are complete.

## 15. Exact Blockers and Remediation Requirements

| Blocker | Required remediation |
|---|---|
| `dhoip_migrator` auth failure | Restore/rotate the approved migration password through the secret store; verify LOGIN/NOINHERIT/NOBYPASSRLS and exact direct owner membership; make owner grant time-boxed and revoke after window. |
| Journal unreadable | Use a valid `dhoip_migrator` session and owner read; prove exactly five rows 0000-0004 with hashes/timestamps; do not edit journal. |
| `postgres` owns `dhoip_owner` | Enumerate all recursive members; remove unapproved owner memberships under separate approval; do not use postgres. |
| Missing provisioning roles | Create `dhoip_provisioning_issuer` and `dhoip_provisioner` with exact attributes/no memberships under an approved CREATEROLE route. |
| `dhoip_owner` lacks extensions USAGE | Grant `USAGE ON SCHEMA extensions TO dhoip_owner` and prove HMAC and PGP round trips. |
| Backup/PITR/restore gap | Enable PITR or obtain a signed risk acceptance and on-demand backup; record RPO/RTO; no restore has been tested. |
| Missing keys/deployment identity | Seed `deployment_identity`, protected Admin A, and three signing keys after 0005; configure Hostinger Staff Write env; verify Hostinger/Clerk binding. |
| Active staff assignments unverified | Use an approved owner/read-only route to audit active clinical/registry employees without active departments; remediate before 0006. |
| Stage B legacy table state unverified | Verify both tables owned by `dhoip_owner` and RLS/FORCE RLS true before apply. |
| Candidate unfrozen | Commit/freeze exact 0005, 0006, journal, approval manifest, runner, and app changes; provide hash certificate; use a clean worktree. |
| Postcondition gate absent | Add/run a mandatory 0005+0006 gate before considering the migration complete. |
| H1 monitoring absent | Record the user's acceptance; add/verify monitoring export or dual control only under a future authorized phase. |
| GUC trust unverified | Prove no client-callable SQL/RPC can set `request.dhoip.*` or `request.jwt.claim.sub`. |

## 16. Commands and Read-Only Queries Executed

No secrets, connection strings, or passwords are printed.

- `git` identity/status: root, remote, branch, HEAD, counts, `git diff --check`.
- `supabase projects list --output json`: confirmed `hdxjlkhhvjdyrhmquvho` active; invalid `vbo` not used.
- `supabase backups list --project-ref hdxjlkhhvjdyrhmquvho --output json`: 7 completed physical backups, latest `2026-12-07T06:28:17.080Z`, `pitr_enabled=false`, `walg_enabled=true`.
- `psql` with `MIGRATION_DATABASE_URL`: read-only transaction attempt failed authentication as `dhoip_migrator`; no journal or owner metadata read.
- `psql` with `DATABASE_URL` as `dhoip_app`: read-only transaction succeeded; catalog queries for roles, memberships, extensions, objects, policies, triggers, tables; no writes.
- Catalog queries found:
  - 19 `dhoip` relations: 17 application + 2 Stage B legacy.
  - 0 0005 provisioning tables; 0 separation trigger; 0 0006 policies.
  - `system_admin` 17 permissions.
  - `dhoip_owner` recursive members: `dhoip_migrator`, `postgres`.
  - `postgres` SUPERUSER/BYPASSRLS/CREATEROLE/CREATEDB/REPLICATION.
  - missing `dhoip_provisioning_issuer` and `dhoip_provisioner`.
  - pgcrypto in `extensions`; `dhoip_owner` lacks USAGE.
  - journal table exists; `dhoip_app` cannot read `drizzle`.

## 17. Operations NOT Performed

- No Production migration 0005 or 0006 applied.
- No Production journal row inserted, updated, or deleted.
- No Production schema, data, role, grant, permission, or ownership changed.
- No administrator identity repair or Clerk relink executed.
- No employee provisioning or role assignment executed.
- No Clerk or Hostinger configuration changed.
- No migration runner executed against Production.
- No backup restore or PITR change.
- No dependencies installed or updated.
- No source, migration, runner, journal, SQL, or test modified.
- No commit, push, deploy, reset, clean, stash, or checkout performed.
- No Production connection as `postgres`; no invalid `...vbo` project used.
- No secret value, connection string, password, token, or key printed.

## 18. Final Git/Worktree Integrity

Before investigation:

- Branch: `feature/hostinger-production-readiness`
- HEAD: `686f025220e8a25d0539b071920762004ee620c1`
- Entries: 110
- Modified: 34
- Untracked: 76
- Deleted: 0
- `git diff --check`: exit 0

After report creation:

- Branch: `feature/hostinger-production-readiness`
- HEAD: `686f025220e8a25d0539b071920762004ee620c1`
- Entries: 110
- Modified: 34
- Untracked: 76
- Deleted: 0
- `git diff --check`: exit 0
- Only new workspace artifact: this report.
- The separate Desktop worktree was not modified, copied, merged, reset, or switched.
- No Production changes were performed.

## Final Decision

`NO-GO - PRODUCTION EXECUTION NOT SAFE`
