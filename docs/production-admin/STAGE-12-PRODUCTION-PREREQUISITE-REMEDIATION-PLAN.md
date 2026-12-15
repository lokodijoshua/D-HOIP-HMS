# Stage 12 - Production Prerequisite Remediation Plan and Approval Gate

**Date:** 2026-12-08  
**Repository:** `C:\Projects\DHOIP-V1.0-Worktree`  
**Branch:** `feature/hostinger-production-readiness`  
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`  
**Production project:** `hdxjlkhhvjdyrhmquvho`  
**Scope:** read-only planning and approval specification  
**Production changes:** none

## 1. Executive Decision

**GO WITH FIXES - APPROVALS BLOCKED UNTIL FIXES.**

The combined `0005 -> 0006` strategy through the existing runner remains correct. The plan is not ready for approval as previously ordered. The Production evidence proves a working interactive `dhoip_migrator` session and a readable five-row journal, but several prerequisites and trust decisions remain unresolved:

- `0005` requires two provisioning roles that do not exist.
- `dhoip_owner` lacks `USAGE` on `extensions`.
- `postgres` has `ADMIN` on `dhoip_owner` plus `CREATEROLE`, `CREATEDB`, `REPLICATION`, and `BYPASSRLS`.
- `dhoip_migrator` has a standing owner grant rather than a closed, time-boxed window.
- Journal timestamps/order are unverified.
- Signing keys, deployment identity, and `STAFF_WRITE_*` configuration are absent.
- The candidate is unfrozen.
- PITR is disabled and restore is unrehearsed.

No operation in this plan is approved. Each Production action requires a separate, named approval. This stage does not authorize execution.

## 2. Evidence Baseline and Discrepancies

### Direct repository evidence `[VERIFIED]`

- `0005` does not create roles. It requires `dhoip_provisioning_issuer` and `dhoip_provisioner` to exist and raises `55000` if missing (`drizzle/0005_second_admin_provisioning.sql:1811-1819`).
- `0005` requires exact role attributes and zero memberships (`0005:1839-1857`).
- `0005` calls pgcrypto through SECURITY DEFINER functions owned by `dhoip_owner`; `extensions` schema USAGE is required.
- `0006` is independent of 0005-created objects, but combined application is the only runner-compatible path.
- The current migration files, journal, approval manifest, runner, and recovery SQL are uncommitted/modified.
- Current migration hashes:
  - `0005` raw/canonical: `ef4cfb7e...` (canonical and raw are the same LF file)
  - `0006` raw: `c9fe4e0b...`; canonical: `5fbfa5cc...`
  - Journal: `d48582b8...`
  - Approval manifest: `40f9422d...`
  - Runner: `f110a399...`
  - Integrity helper: `dac87129...`
  - Policy helper: `ca639156...`
- Admin recovery hashes:
  - `01-preflight.sql`: `747e9599...`
  - `02-repair.sql`: `b8dda350...`
  - `03-verify.sql`: `fb992645...`
  - `04-rollback.sql`: `6946c0e7...`

### Direct user-supplied Production evidence `[USER EVIDENCE]`

- Interactive `psql` session authenticated as `dhoip_migrator`.
- `SET ROLE dhoip_owner` succeeded; `session_user = dhoip_migrator`, `current_user = dhoip_owner` afterward.
- `SELECT * FROM drizzle.__drizzle_migrations ORDER BY created_at` returned five rows.
- Hashes:
  1. `0479547a...`
  2. `8ee07d20...`
  3. `54d63ff7...`
  4. `9f879f1...`
  5. `e5be038a...`
- Role evidence:
  - `dhoip_migrator`: LOGIN, not superuser, no CREATEROLE, no BYPASSRLS; direct owner member with ADMIN=false, INHERIT=false, SET=true.
  - `dhoip_owner`: NOLOGIN, not superuser, no CREATEROLE, no BYPASSRLS.
  - `postgres`: LOGIN, not superuser, CREATEROLE, CREATEDB, REPLICATION, BYPASSRLS; direct owner member with ADMIN=true, INHERIT=false, SET=false.
- `dhoip_provisioning_issuer` and `dhoip_provisioner`: zero rows.
- `dhoip_owner`: no USAGE and no CREATE on `extensions`; USAGE but no CREATE on `public`.

### Reconciliation

- `[VERIFIED]` Hashes 1-5 match 0000, 0001, and approved aliases for 0002, 0003, and 0004 respectively.
- `[UNVERIFIED]` Exact `created_at` values and row order were not supplied. The runner requires exact timestamp equality with `_journal.json`.
- `[VERIFIED]` Stage 9's claim that `postgres` is SUPERUSER is false. Stage 10/11 and user evidence agree `rolsuper=false`.
- `[USER EVIDENCE]` The interactive session works; Stage 10's local `MIGRATION_DATABASE_URL` failed authentication. These are different credential-source observations. The role can authenticate; the local URL source is stale/inconsistent.
- `[VERIFIED]` Stage 5/6 recorded `dhoip_migrator` as NOLOGIN and not an owner member; current state is LOGIN and an owner member. The role mutation has no recorded approval/actor/timestamp in the repository.
- `[VERIFIED]` Production schema is at 0004: 17 application tables plus 2 approved Stage B legacy tables; no 0005 provisioning tables; no 0006 trigger/policies; `system_admin` has 17 permissions.
- `[VERIFIED]` H1 is not currently applied in Production. The user accepted the temporary H1 residual for the post-0006 state; that acceptance does not waive current pre-H1 exposure or the owner-trust defect.

## 3. Dependency Graph

```text
Freeze exact candidate and issue hash certificate
        |
        v
Read-only Production preflight
  - journal IDs/hashes/timestamps/order
  - project/pooler identity
  - role attributes and owner graph
  - extensions ownership/USAGE/functions
  - Admin A, active staff/department state
  - Stage B legacy table ownership/RLS
  - backup/PITR status
        |
        v
Recovery decision: fresh backup/PITR or signed risk acceptance
        |
        v
Privilege prerequisites while grant authority exists
  - create provisioning roles
  - grant owner USAGE on extensions
  - prove HMAC and PGP
        |
        v
Owner trust decision and timed migration window
  - remove/limit postgres owner ADMIN under separate approval
  - close standing migrator grant and open timed window
        |
        v
Combined 0005 -> 0006 apply via existing runner
        |
        v
Structural postconditions
        |
        v
Seed deployment identity and signing keys (owner session)
        |
        v
Functional postconditions
        |
        v
Administrator identity repair + verify (owner session)
        |
        v
Close window: revoke owner, disable LOGIN, rotate credential
        |
        v
Deploy matching application build and Hostinger Staff Write config
        |
        v
Acceptance tests, monitoring, and time-bound H1 acceptance
```

Critical dependency: create the provisioning roles and grant `extensions` USAGE **before** removing the only owner/CREATEROLE authority that can perform those changes. Do not close the owner window before admin repair and verification. Do not seed keys before the owner trust decision is resolved.

## 4. Workstream A - Candidate Freeze

Freeze must include:

- `drizzle/0005_second_admin_provisioning.sql`
- `drizzle/0006_system_admin_permission_separation.sql`
- `drizzle/meta/_journal.json`
- `scripts/db/approved-migrations.json`
- `scripts/db/migrate.mjs`
- `scripts/db/migration-integrity.mjs`
- `scripts/db/migration-policy.mjs`
- Related tests: `scripts/db/migrate-postcommit.test.mjs`, `migration-integrity.test.mjs`, `migration-policy.test.mjs`, `src/modules/staff/server/staff-write.test.ts`, `src/modules/staff/server/service.live.test.ts`, `src/server/auth/h1-permission-separation.live.test.ts`
- Application changes required by the migrations: staff-write path, permission classification, staff authorization, clinical/patient access guards, and relevant pages/actions
- `scripts/production-env-core.mjs` and its tests
- Any migration aliases/metadata in the approval manifest

Current status:

- `0005` and `0006` are untracked.
- `_journal.json`, approval manifest, and runner are modified.
- 34 modified and 76 untracked entries exist.
- The candidate is not frozen.
- `node scripts/db/migrate.mjs --print-hashes` passes for the working tree, but that is not an immutable release certificate.

Proposed freeze procedure (user performs):

1. Review and commit the exact migration/runner/test/app candidate on a dedicated frozen branch or tag.
2. Do not include unrelated untracked production-admin reports or local test artifacts.
3. From the frozen commit, run:

```text
node scripts/db/migrate.mjs --print-hashes
git rev-parse HEAD
git status --short
```

4. Publish the hash certificate and commit/tag reference. Do not use the dirty worktree for Production apply.
5. Do not run `db:generate` until the missing `0006_snapshot.json` drift is reviewed.

## 5. Workstream B - Provisioning Roles

`0005` requires these roles before commit. It does not create them.

Proposed SQL, to run under a separately approved CREATEROLE/platform administrator, not under `postgres` unless separately authorized:

```sql
CREATE ROLE dhoip_provisioning_issuer
  LOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;

CREATE ROLE dhoip_provisioner
  LOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
```

Do not grant memberships. Do not grant direct table privileges. `0005` supplies only:

- `USAGE ON SCHEMA dhoip` to both.
- `EXECUTE` on `issue_system_admin_receipt(text,text)` and `void_system_admin_receipt(text,text)` to the issuer.
- `EXECUTE` on `provision_system_admin(text)` and `provisioning_receipt_status(text)` to the provisioner.

Passwords:

- Set them through the approved secret store or protected interactive process.
- Do not put passwords in SQL files, shell history, reports, chat, or source.
- Do not use SQL literals containing passwords.
- Set `VALID UNTIL` only if the platform policy requires it; `0005` does not require an expiry.
- Confirm `pg_hba` has no trust path for these roles.
- Set `CONNECTION LIMIT` if operationally approved.
- Make roles `NOLOGIN` again after the provisioning window if they are not permanently required.

Verification SQL:

```sql
select rolname, rolcanlogin, rolinherit, rolbypassrls, rolsuper,
       rolcreatedb, rolcreaterole, rolreplication
from pg_roles
where rolname in ('dhoip_provisioning_issuer','dhoip_provisioner')
order by rolname;

select member.rolname, granted.rolname, m.admin_option, m.inherit_option, m.set_option
from pg_auth_members m
join pg_roles member on member.oid = m.member
join pg_roles granted on granted.oid = m.roleid
where member.rolname in ('dhoip_provisioning_issuer','dhoip_provisioner');
```

Require exactly two rows in the first query with LOGIN=true, INHERIT=false, BYPASSRLS=false, SUPERUSER=false, CREATEDB=false, CREATEROLE=false, REPLICATION=false; and **zero** rows in the membership query. Direct table privilege checks must also return false.

If roles are created and passwords are not set, `0005` can still apply, but the issuer/provisioner CLIs cannot operate until credentials are provisioned.

## 6. Workstream C - `extensions` Schema Privileges

Required narrow SQL, run under the schema owner or approved platform administrator with grant authority:

```sql
GRANT USAGE ON SCHEMA extensions TO dhoip_owner;
```

Do **not** grant CREATE. Do **not** move the extension. Do **not** grant schema access to runtime roles.

If the target ACL does not grant PUBLIC EXECUTE, grant only these signatures:

```sql
GRANT EXECUTE ON FUNCTION extensions.hmac(bytea, bytea, text) TO dhoip_owner;
GRANT EXECUTE ON FUNCTION extensions.pgp_sym_encrypt(text, text) TO dhoip_owner;
GRANT EXECUTE ON FUNCTION extensions.pgp_sym_decrypt(bytea, text) TO dhoip_owner;
```

Required checks:

```sql
select extname, extnamespace::regnamespace
from pg_extension where extname = 'pgcrypto';

select has_schema_privilege('dhoip_owner','extensions','USAGE') as usage,
       has_schema_privilege('dhoip_owner','extensions','CREATE') as create_priv;

select has_function_privilege('dhoip_owner',
         'extensions.hmac(bytea,bytea,text)','EXECUTE') as hmac_exec,
       has_function_privilege('dhoip_owner',
         'extensions.pgp_sym_encrypt(text,text)','EXECUTE') as pgp_enc_exec,
       has_function_privilege('dhoip_owner',
         'extensions.pgp_sym_decrypt(bytea,text)','EXECUTE') as pgp_dec_exec;
```

The USAGE grant is mandatory. The EXECUTE grants are conditional on the target function ACL. `postgres` has no CREATE on `extensions`; identify the actual schema owner/grantor before proposing the grant. `dhoip_owner`'s USAGE on `public` without CREATE is not relevant to 0005.

Functional proof, owner-only and disposable:

- `dhoip.hmac_sha256` with a test key.
- `dhoip.pgp_encrypt` followed by `dhoip.pgp_decrypt`.
- Do not use Production key material for these tests.

## 7. Workstream D - Owner Trust Boundary Options

Current direct owner members:

| Member | ADMIN | INHERIT | SET | Relevant attributes |
|---|---:|---:|---:|---|
| `dhoip_migrator` | false | false | true | LOGIN; no super/bypass/create |
| `postgres` | true | false | false | LOGIN; non-super; CREATEROLE/CREATEDB/REPLICATION/BYPASSRLS |

`postgres` cannot directly `SET ROLE dhoip_owner` with SET=false, but ADMIN + CREATEROLE permits it to create a login role and grant owner, or otherwise alter memberships. `BYPASSRLS` already weakens RLS. It is not a superuser; Stage 9's SUPERUSER statement was wrong.

### D1 - Remove ADMIN OPTION only

```sql
REVOKE ADMIN OPTION FOR dhoip_owner FROM postgres;
```

- Grantor must be the grantor of the original grant or a role with grant authority.
- Leaves `postgres` membership with SET=false.
- Removes delegation ability but not `BYPASSRLS`/`CREATEROLE`/`REPLICATION`.
- Reversible only by an authorized grantor.
- Requires platform-owner approval and verification.

### D2 - Remove owner membership entirely

```sql
REVOKE dhoip_owner FROM postgres;
```

- Stronger than D1; removes both ADMIN and membership.
- Does not remove `BYPASSRLS`, `CREATEROLE`, `CREATEDB`, or `REPLICATION`.
- May affect platform/bootstrap operations.
- Reversible by platform administrator.
- Requires separate Critical approval and grantor identification.

### D3 - Leave current state temporarily

- Retains an owner-delegation path and BYPASSRLS.
- Requires a signed, time-bound risk acceptance, named risk owner, monitoring, and a hard prohibition on key/PHI work while it remains.
- Not recommended for a PHI Production system.
- Must not be silently bundled with role creation.

Do not change any membership in this stage.

## 8. Workstream E - Temporary Migration Identity Lifecycle

Current state:

- `dhoip_migrator` exists and is LOGIN.
- Direct owner membership: ADMIN=false, INHERIT=false, SET=true.
- No `NOREPLICATION` confirmation was supplied; verify it before relying on runner compatibility.
- Interactive credential works; local `MIGRATION_DATABASE_URL` is stale/inconsistent.
- The current owner membership is standing, not a documented window.

Proposed lifecycle:

1. Record the current role and membership state.
2. Confirm the Production project and direct/session connection.
3. Confirm migrator attributes: LOGIN, NOINHERIT, NOBYPASSRLS, NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION.
4. Confirm exactly one owner membership with ADMIN=false, INHERIT=false, SET=true.
5. Confirm `session_user = current_user = dhoip_migrator` and `is_superuser=off`.
6. Confirm `SET ROLE dhoip_owner` succeeds and remains on the same backend PID.
7. Read journal rows with `id`, `hash`, `created_at`.
8. Compare each hash and timestamp with the frozen repository catalog. Stop on any mismatch.
9. Run `node scripts/db/migrate.mjs --status` only after the above.
10. Apply through one runner only.
11. Run structural and functional postconditions, seed keys/deployment, and perform admin repair while the owner session is still available.
12. Revoke the migrator owner membership.
13. Set the migration login `NOLOGIN` if not needed.
14. Rotate or invalidate the credential.
15. Verify no standing owner access remains.

Do not close the owner window before admin repair, because the repair SQL requires `SET LOCAL ROLE dhoip_owner` and `current_user=dhoip_owner`.

## 9. Workstream F - Runner Credential Source

Source facts:

- Runner reads `process.env.MIGRATION_DATABASE_URL` only.
- It does not load `.env.local`.
- It requires `MIGRATION_DATABASE_URL` to differ from `DATABASE_URL`.
- It checks session/current identity, migrator attributes, exact one owner membership, owner attributes, and non-superuser.
- It validates journal hashes and exact timestamps.
- Pending is `catalog.slice(journalRows.length)`.
- Advisory lock is acquired after pending computation.
- Pending migrations and journal inserts run in one transaction.
- Post-commit verification failure is not a rollback; it requires operator reconciliation.

Secure method:

- Use the approved secret store to inject the credential into the migration process only.
- Do not export it in a persistent shell profile.
- Do not put it in `.env.local`, Hostinger, source, command-line arguments, or logs.
- Use a direct/session connection, not a transaction pooler that changes `session_user`.
- Set `MIGRATION_EXPECTED_DATABASE=postgres`.
- Set `MIGRATION_LOCK_TIMEOUT` and `MIGRATION_STATEMENT_TIMEOUT` explicitly.
- Confirm no concurrent runner or job.
- Do not run from the user's already-open interactive session; the runner must open its own pinned connection.

The Stage 10 failure used a stale local URL source. It is not proof that the role cannot authenticate. The Stage 11 interactive success is not proof that the runner's process environment is correct.

## 10. Workstream G - Backup and Recovery Gate

Current evidence:

- 7 completed physical backups.
- Latest: `2026-12-07T06:28:17.080Z`.
- PITR: disabled.
- Isolated restore rehearsal: user-waived.
- Physical backup is not proof of restoreability.

Decision gate:

- G1: Take/verify a fresh physical backup before the first Production state change. Record backup ID, timestamp, status, retention, and access.
- G2: Accept proceeding with PITR disabled and no restore rehearsal. Requires a signed risk acceptance from the hospital/DBA owner, RPO/RTO, named reconciliation owner, and a reviewed forward-fix plan.
- Do not silently impose a new restore rehearsal against the prior waiver; explain residual risk and request a separate decision.
- Do not claim the backup is restorable without restore evidence.
- Because 0005/0006 are forward-only and non-idempotent, post-commit failure requires forward fix or restore.

## 11. Workstream H - Combined Migration Execution Plan

Exact order:

1. Verify frozen candidate and hash certificate.
2. Verify target project `hdxjlkhhvjdyrhmquvho`, pooler host/port, and expected database.
3. Verify owner graph decision and timed migrator window.
4. Verify both provisioning roles, exact attributes, zero memberships.
5. Verify extensions USAGE and HMAC/PGP proofs.
6. Verify backup/recovery gate.
7. Run read-only `--status`; require five rows, exact hashes/timestamps/order, pending 0005/0006.
8. Obtain explicit Production execution approval for H1.
9. Apply 0005 then 0006 through the existing runner as one transaction.
10. Run structural postconditions.
11. Seed deployment identity and signing keys (owner session).
12. Run functional postconditions.
13. Perform administrator identity repair and verify (owner session).
14. Close window: revoke owner membership, set migrator NOLOGIN, rotate credential, verify.
15. Deploy matching application build and acceptance tests.

Do not run `0006` independently. Do not edit the journal. Do not use `postgres` as the runner. Stop on any postcondition failure.

## 12. Workstream I - Keys and Deployment Sequence

Correct order:

1. Apply and structurally verify 0005/0006.
2. Seed deployment identity and Admin A protection with `database/12-second-admin-provisioning/02-deployment-identity-and-protected-admin.sql`.
3. Seed three signing-key purposes with `database/12-second-admin-provisioning/03-signing-keys.sql`:
   - `provisioning-attestation`
   - `provisioning-pii`
   - `staff-write`
4. Verify key IDs/purpose/active state and owner-only HMAC/PGP execution.
5. Configure only `STAFF_WRITE_KEY_ID` and `STAFF_WRITE_SIGNING_KEY` in Hostinger runtime; ensure the key ID matches the active DB `staff-write` row and the key is 64 lowercase hex.
6. Keep migration, bootstrap, issuer, provisioner, attestation, and PII secrets out of Hostinger runtime.
7. Run `npm run verify:production-env`.
8. Deploy the matching frozen app build.
9. Restart/reload after runtime env changes.
10. Run authenticated staff-write and admin acceptance tests.

Do not seed keys before the owner trust decision and apply/structural checks. Do not deploy before keys and deployment identity exist; staff writes will fail closed.

## 13. Workstream J - Administrator Identity Repair

Prepared files:

- `database/13-admin-recovery/01-preflight.sql`
- `database/13-admin-recovery/02-repair.sql`
- `database/13-admin-recovery/03-verify.sql`
- `database/13-admin-recovery/04-rollback.sql`

Requirements:

- Repair only after 0005 and 0006 are applied and postconditions pass.
- Repair requires an owner-capable session (`SET LOCAL ROLE dhoip_owner`; `current_user=dhoip_owner`).
- Repair must occur before closing the owner window, or under a second separately approved window.
- Intended Clerk user and existing employee record remain the approved target; do not use email matching alone.
- Preflight must pass: orphan mapping unique, intended identity unmapped, employee active, one active `system_admin` role, six admin permissions, zero clinical permissions.
- Snapshot Admin A before repair.
- Run `02-repair.sql`, then `03-verify.sql`.
- Keep `04-rollback.sql` approved but do not execute unless needed.
- Use two-person approval; the executor must not be the target identity.
- Do not touch registry or doctor identity mappings.
- No repair is executed in this stage.

## 14. Workstream K - Acceptance Test Matrix

| Test | Environment | Evidence |
|---|---|---|
| Intended Clerk administrator signs in | Production Hostinger after deploy | Authenticated session |
| Session resolves to existing employee | Production | Employee UUID/roles/departments |
| Administrator views and creates departments | Production | Department UI/service response |
| Administrator provisions staff | Production | Controlled `staff_write` audit event |
| Administrator assigns permitted roles | Production | Role assignment result |
| System Administrator cannot read patients/encounters | Production or disposable with matching DB | 0/0 RLS result |
| Active clinical staff retain department-scoped access | Disposable and Production smoke | Authorized records |
| Inactive-department clinical access denied | Disposable and Production smoke | 0/0 |
| Direct privileged writes rejected | Disposable | `42501`/permission denied |
| Controlled staff-write succeeds | Disposable and Production smoke | Valid HMAC result |
| PGP/HMAC key pairing works | Staging/disposable | Round-trip proof |
| Provisioning receipt/audit/nonce behavior | Disposable | Audit rows and replay rejection |
| Admin A preservation | Production read-only | Employee/role/permission snapshot |

Do not use real patient data or PHI in tests. Production tests require separate approval and a deployed build.

## 15. Independent Reviewer Findings

### database-reviewer - GO WITH FIXES (plan); execution NO-GO

- Correct strategy and least-privilege role shape.
- Required fixes: freeze app code too; journal timestamps exact; extensions EXECUTE/PGP proof; provisioning credentials/CLI wiring; runner direct connection/NOREPLICATION; environment roles; keys/deployment ordering; backup gate; postcondition gate; owner normalization sequencing.
- It noted one concrete ordering defect: admin repair must occur before closing the owner window; keys/deployment after apply; owner extensions privilege must remain for runtime SECURITY DEFINER functions.
- Verdict: plan GO WITH FIXES; current execution NO-GO.

### security-reviewer - NO-GO (execution); plan GO WITH FIXES

- Critical owner trust: `postgres` ADMIN plus CREATEROLE/BYPASSRLS can delegate owner and expose PHI/keys.
- Critical standing migrator owner grant; current Production is pre-H1.
- High: journal timestamps, backup/PITR/restore, credential matrix, postcondition gate, admin repair gating, H1 monitoring, app/DB deploy pairing, unknown grantor.
- It recommends closing the migrator window and deciding owner trust **before** key/deployment seeding.
- Verdict: plan GO WITH FIXES; execution NO-GO.

### architect - GO WITH FIXES (plan); execution NO-GO

- Combined migration and runner are the correct path.
- Read-only journal proof must precede any Production write.
- Create roles and grant extensions while grant authority exists; do not remove `postgres` ADMIN first without a replacement owner-grantor.
- Time-box the migrator window; admin repair must be inside the owner window or a second approved window.
- Split structural postconditions before keys from functional postconditions after keys.
- Backup/PITR/restore, active staff/department audit, and postcondition gate remain required.
- Verdict: plan GO WITH FIXES; execution NO-GO.

### Recorded disagreement

The security reviewer requires **NO-GO** for current execution; database and architecture reviewers allow **GO WITH FIXES** for the plan. All three agree current Production execution is not approved. The disagreement is retained; this report does not convert security's NO-GO into a GO.

## 16. Separate Approval Matrix

Every row is **Not approved**. Approval of a prior investigation is not approval of any operation.

| ID | Proposed operation | Risk | Approval status |
|---|---|---|---|
| A1 | Freeze candidate via user-controlled commit/tag | Medium | Not approved |
| B1 | Create `dhoip_provisioning_issuer` | High | Not approved |
| B2 | Create `dhoip_provisioner` | High | Not approved |
| C1 | Grant `extensions` USAGE to `dhoip_owner` | Medium | Not approved |
| C2 | Grant exact pgcrypto EXECUTE if required | Medium | Not approved |
| D1 | Change `postgres` ADMIN OPTION on `dhoip_owner` | Critical | Not approved |
| D2 | Remove `postgres` owner membership entirely, if safe | Critical | Not approved |
| D3 | Accept `postgres` owner path temporarily | Critical | Not approved |
| E1 | Use/confirm timed `dhoip_migrator` owner access | High | Not approved |
| E2 | Revoke owner access/disable LOGIN/rotate after window | High | Not approved |
| F1 | Supply protected process-scoped migration credential | High | Not approved |
| G1 | Take and verify fresh physical backup | High | Not approved |
| G2 | Accept proceeding with PITR disabled/no restore rehearsal | High | Not approved |
| H1 | Execute combined `0005 -> 0006` migrations | Critical | Not approved |
| I1 | Seed signing keys | Critical | Not approved |
| I2 | Establish deployment identity and Admin A protection | High | Not approved |
| I3 | Configure Hostinger Staff Write runtime keys | High | Not approved |
| I4 | Deploy matching application build | High | Not approved |
| J1 | Repair intended administrator Clerk identity mapping | High | Not approved |
| K1 | Run Production acceptance tests | Medium | Not approved |

### Operation detail requirements

For each approval, the approver must record:

- Exact action, target database/project, and frozen candidate hash.
- Exact SQL/command and executor identity/grantor.
- Preconditions and read-only evidence.
- Expected output and postcondition query/test.
- Rollback/recovery method and reversibility.
- Dependencies and residual risk.
- Named human approver, date, scope, conditions, and expiry.

## 17. Exact Actions Not Performed in This Stage

- No Production connection, query, DDL, DML, migration, or journal write.
- No role creation, alteration, membership, grant, revoke, password, or credential change.
- No signing-key generation, insertion, rotation, or exposure.
- No deployment identity, Admin A, Clerk, Hostinger, or application configuration change.
- No administrator identity repair.
- No source, migration, journal, runner, test, environment, or existing report modification.
- No commit, push, deploy, branch switch, reset, clean, or stash.
- No existing Stage 2-11 report overwritten.

## 18. Final Decision

**GO WITH FIXES - APPROVALS BLOCKED UNTIL FIXES.**

The combined `0005 -> 0006` plan is architecturally correct and its exact prerequisites are now specified. It is not approved for execution. The security reviewer's NO-GO for current Production execution stands; database and architecture reviewers support the plan only after the listed fixes and separate approvals.

Required before any approval can move to GO:

1. Freeze the full candidate and publish the hash certificate.
2. Prove exact five-row journal timestamps/order.
3. Resolve the owner trust decision and time-box migrator access.
4. Create provisioning roles and grant owner `extensions` USAGE under approved authority.
5. Resolve backup/PITR/restore or signed risk acceptance.
6. Prove runner credential, identity, and single-runner compatibility.
7. Add structural/functional postcondition gates.
8. Seed keys/deployment identity after apply, then repair admin inside the owner window, then close/rotate.
9. Deploy the matching build and complete acceptance with monitoring and time-bound H1 acceptance.

## Final Worktree Integrity

- Branch: `feature/hostinger-production-readiness`
- HEAD: `686f025220e8a25d0539b071920762004ee620c1`
- Entries: 110
- Modified: 34
- Untracked: 76
- Deleted: 0
- `git diff --check`: exit 0
- Only new workspace artifact: this report.
- No existing report was overwritten.
- No Production changes, role changes, migration changes, Clerk/Hostinger changes, commits, pushes, or deployments occurred.
