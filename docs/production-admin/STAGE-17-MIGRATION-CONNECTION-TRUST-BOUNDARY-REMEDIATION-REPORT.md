# Stage 17 - Migration Connection Trust-Boundary Remediation Report

**Date:** 2026-12-09  
**Status:** **LOCAL REMEDIATION PASS — PRODUCTION NOT AUTHORIZED**  
**Repository:** `C:\Projects\DHOIP-V1.0-Worktree`  
**Branch:** `feature/hostinger-production-readiness`  
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`  
**Production changes:** none

## 1. ECC activation evidence

ECC is active in OpenCode through `.opencode/opencode.json` and the ECC plugin.

- ECC version: **2.2.3**
- Source commit: `4adeee6732a12d1540f49a4d50a38ce8c97f9a53`
- Schema: `ecc.install.v1`
- Installed: `2026-11-27T08:43:43.832Z`
- Profile: `full`
- Hook consent: `enabled`
- Installed surface: 19 agent files, 327 skill directories, 105 command files

Available and invoked final reviewers:

- `database-reviewer` — available and invoked
- `security-reviewer` — available and invoked
- `architect` — available and invoked

All three reviewed the final Stage 17 files. No unavailable-reviewer claim is made.

## 2. Initial findings and affected files

The migration runner already required `session_user = dhoip_migrator` and did not fall back to
`DATABASE_URL`, but Stage 16 identified a trust-boundary gap in the surrounding artifacts and tests:

- The identity failure message was generic and did not explicitly reject `authenticator`, pooled, and
  application identities.
- There was no deterministic test proving missing-URL failure, application-URL fallback refusal, or
  redaction.
- There was no live test proving `authenticator`, `dhoip_app`, `postgres`, and an unexpected identity
  are rejected.
- Destructive live suites did not uniformly require `adminUrl !== migrationUrl`.
- The identity test fixture could alter a pre-existing role password without restoring it.
- Several migration documents still described “direct/session pooler” ambiguously.
- Stage 16 documented that the provisioning runbook/CLIs permitted an `authenticator` pooler path;
  that path is not acceptable for privileged migration execution.

Affected files inspected:

- `scripts/db/migrate.mjs`
- `scripts/db/migration-policy.test.mjs`
- `scripts/db/migration-concurrency.test.mjs`
- `scripts/db/migration-owner-graph.live.test.mjs`
- `scripts/db/migration-integrity.mjs`
- `scripts/db/migration-policy.mjs`
- `drizzle.config.ts`
- `package.json`
- `docs/03-delivery/SUPABASE_MIGRATION_RUNBOOK.md`
- `database/LOCAL_TESTING.md`
- `docs/03-delivery/SUPABASE_PRODUCTION_SETUP_RUNBOOK.md`
- `docs/03-delivery/MANAGED_DATABASE_AND_VERCEL_READINESS.md`
- `docs/03-delivery/HOSTINGER_PRODUCTION_DEPLOYMENT.md`
- `scripts/production-env-core.mjs` (read-only review; no Stage 17 change)
- `drizzle/0005_second_admin_provisioning.sql`
- `drizzle/0006_system_admin_permission_separation.sql`
- Stage 13-16 production-admin reports

## 3. Every migration execution path discovered

| Path | Connection source | Identity | Status |
|---|---|---|---|
| `npm run db:migrate` | `MIGRATION_DATABASE_URL` | `dhoip_migrator` | Authoritative migration path |
| `npm run db:migrate:status` | `MIGRATION_DATABASE_URL` | `dhoip_migrator` | Read-only migration path |
| `npx drizzle-kit ...` via `drizzle.config.ts` | `MIGRATION_DATABASE_URL` | configured URL | Not approved for managed migration execution; config has no `DATABASE_URL` fallback |
| Migration tests | `TEST_MIGRATION_DATABASE_URL` | local fixture `dhoip_migrator` | Test-only, loopback-gated |
| Application runtime `src/server/db/client.ts` | `DATABASE_URL` | `dhoip_app` | Ordinary runtime; not a migration path |
| `scripts/bootstrap-admin.mjs` | `BOOTSTRAP_DATABASE_URL` | bootstrap admin | Separate one-time bootstrap; not a migration path |
| Issuer/provisioner CLIs | `PROVISIONING_ISSUER_DATABASE_URL` / `PROVISIONER_DATABASE_URL` | issuer/provisioner | Separate provisioning path; not migration |
| `production-env` verifier | environment variables | none | Rejects migration/provisioning secrets in runtime |

No migration tooling path reads or falls back to `DATABASE_URL`, `POSTGRES_URL`, `SUPABASE_DB_URL`,
`BOOTSTRAP_DATABASE_URL`, `authenticator`, or a pooled application connection.

## 4. Implementation changes

### 4.1 Runner identity enforcement

`scripts/db/migrate.mjs`:

- `identityOf` returns `session_user`, `current_user`, database, and backend PID (lines 170-185).
- `assertIdentity` requires `session_user === dhoip_migrator` and now fails with an explicit
  actionable message that rejects authenticator, pooled, and application identities (lines 187-206).
- The runner still checks `current_user`, non-superuser status, expected database, and stable physical
  backend PID.
- `MIGRATION_DATABASE_URL` is the only migration URL source; missing URL fails with
  “application, pooler, and alternative database URLs are not migration fallbacks” (lines 610-619).
- `MIGRATION_EXPECTED_DATABASE` remains required for `--apply`.
- `owner.rolinherit` is now included in the owner attribute rejection set to match the documented
  owner prerequisites.
- `SET ROLE`, `SET LOCAL ROLE`, `SET SESSION AUTHORIZATION`, and `SET LOCAL SESSION AUTHORIZATION`
  patterns are rejected by the static migration policy.
- `owner.rolinherit`/all other existing checks, advisory lock ordering, journal re-lock, owner graph,
  post-commit distinction, and redaction remain intact.

### 4.2 Test changes

`scripts/db/migration-policy.test.mjs`:

- Missing `MIGRATION_DATABASE_URL` fails closed even when `DATABASE_URL`, `POSTGRES_URL`, and
  `SUPABASE_DB_URL` are set.
- `MIGRATION_DATABASE_URL === DATABASE_URL` is rejected.
- Credentials are redacted from an invalid migration-URL failure.

`scripts/db/migration-concurrency.test.mjs`:

- `authenticator`, `dhoip_app`, `postgres`, and a random unexpected login are rejected with the
  direct-migrator message.
- `MIGRATION_EXPECTED_DATABASE` mismatch is rejected.
- Destructive live suites require loopback URLs and `adminUrl !== migrationUrl`.
- Pre-existing test-role passwords are captured and restored, preventing fixture drift.
- Existing concurrency, owner-graph, held-lock, and stale-journal tests remain in the same serialized
  suite.

`scripts/db/migration-owner-graph.live.test.mjs`:

- Added the same `adminUrl !== migrationUrl` safety gate.

### 4.3 Documentation changes

- `docs/03-delivery/SUPABASE_MIGRATION_RUNBOOK.md`: exclusive `MIGRATION_DATABASE_URL`; direct
  `dhoip_migrator` session; no fallback; no `authenticator`/application pooler; expected database;
  credential handling; 45-test evidence.
- `database/LOCAL_TESTING.md`: same policy; fixture admin must be able to reproduce the exact
  Supabase bootstrap rows; 45-test requirement; no live URL fallback.
- `docs/03-delivery/SUPABASE_PRODUCTION_SETUP_RUNBOOK.md`: migrations are direct/session-only with
  `session_user=dhoip_migrator`; no authenticator/application pooler.
- `docs/03-delivery/MANAGED_DATABASE_AND_VERCEL_READINESS.md`: same migration identity correction.
- `docs/03-delivery/HOSTINGER_PRODUCTION_DEPLOYMENT.md`: `MIGRATION_DATABASE_URL` must authenticate as
  `dhoip_migrator`, never an authenticator/application pooler or app runtime identity.

No application runtime configuration was changed. The app continues to use `DATABASE_URL` as
`dhoip_app`; no migration code is imported by `src/`.

## 5. Tests added and results

Local disposable PostgreSQL 17.12 environment; loopback only; no Production or managed database.

| Command | Result |
|---|---|
| `node --check scripts/db/migrate.mjs` | PASS |
| `node --check scripts/db/migration-policy.test.mjs` | PASS |
| `node --check scripts/db/migration-concurrency.test.mjs` | PASS |
| `npm run db:migrate:test` | **45 passed, 0 failed, 0 skipped** |
| `npm run typecheck` | PASS |
| `npm test` | 18 files passed / 9 skipped; 110 tests passed / 52 skipped |
| `npm run build` | PASS |
| `git diff --check` | PASS |

The 45-test composition is: policy 7 + integrity 5 + owner-graph unit 15 + post-commit 1 +
owner-graph live 10 + concurrency 7. The live tests were executed with the disposable fixture, not
skipped.

New deterministic coverage includes:

- missing migration URL;
- no application/alternative URL fallback;
- `DATABASE_URL` equality rejection;
- secret redaction;
- `authenticator` rejection;
- `dhoip_app` rejection;
- `postgres` rejection;
- unexpected identity rejection;
- expected database mismatch;
- restored test-role passwords;
- existing owner-graph, concurrency, held-lock, stale-journal, post-commit, and bootstrap cases.

## 6. Existing regression suite

- Migration suite: **45 passed, 0 skipped**.
- Vitest: 110 passed, 52 skipped (existing live-gated app suites remain skipped without live app DB).
- TypeScript: PASS.
- Production build: PASS.
- No migration SQL was edited.
- No Production or shared database was contacted.

## 7. Final database reviewer findings

Final read-only review: **local PASS**, no CRITICAL or HIGH code finding.

- Verified exclusive URL, `session_user` enforcement, rejection of authenticator/dhoip_app/postgres/
  unexpected, expected database, lock/journal, owner graph, and post-commit classification.
- Final test count was independently reconciled to 45.
- Residual MEDIUM/LOW: static forbidden-SQL scanner remains heuristic; `adminUrl !== migrationUrl`
  is a raw string comparison; password restoration is best-effort; documentation has some stale
  historical counts; `MIGRATION_EXPECTED_DATABASE` is optional for `--status`.
- Production: not accepted; local evidence only.

## 8. Final security reviewer findings

Final read-only review: **local PASS**, no CRITICAL, HIGH, or MEDIUM security finding.

- Confirmed no fallback to application/pooler URLs.
- Confirmed explicit direct `dhoip_migrator` session identity and rejection of authenticator,
  dhoip_app, postgres, and unexpected identities.
- Confirmed expected database, lock/journal, owner graph, redaction, and post-commit distinction.
- Confirmed password restoration and `adminUrl !== migrationUrl` gates.
- Residual LOW: redaction is pattern-limited; static policy does not block every `GRANT` dynamic
  construct; owner-window/key-custody and platform-admin trust remain Production concerns.
- Production: **NOT READY / NOT VERIFIED**.

## 9. Final architecture reviewer findings

Final read-only review: **local PASS**, no CRITICAL or HIGH code defect.

- The exclusive migration identity policy is implemented and tested.
- Lock/journal/owner-graph protections and runtime separation are preserved.
- Residual MEDIUM: the real `0000-0006` catalog is hashed/validated in CI but not end-to-end applied
  in CI; Production remains unverified. LOW documentation items remain.
- Local: GO. Production: **NO-GO / NOT AUTHORIZED**.

## 10. Updated migration connection policy

1. `MIGRATION_DATABASE_URL` is the exclusive migration source.
2. The connection must authenticate directly as `dhoip_migrator`.
3. `authenticator`, `dhoip_app`, `postgres`, pooled/application identities, and unexpected roles are
   rejected before journal access.
4. No fallback to `DATABASE_URL`, `POSTGRES_URL`, `SUPABASE_DB_URL`, `BOOTSTRAP_DATABASE_URL`, or
   another application-facing URL is permitted.
5. `MIGRATION_EXPECTED_DATABASE` is required for `--apply` and must match `current_database()`.
6. The advisory lock is acquired before the journal read; the journal is re-read under the lock and
   rechecked in the apply transaction.
7. The exact Stage 15 Supabase bootstrap membership exception remains unchanged.
8. Post-commit verification failure remains distinct from an uncertain commit.
9. Credentials are never printed, committed, pasted into SQL, or placed in application runtime.

## 11. Production preflight checklist and read-only SQL

These queries are **read-only** and are prepared for manual execution by the owner in the Supabase
SQL Editor for project `hdxjlkhhvjdyrhmquvho`. Do not paste passwords, keys, or connection strings.
None of these statements creates roles, grants, migrations, or identity repairs.

### 11.1 Database/version identity

```sql
select current_database() as database,
       current_setting('server_version') as server_version,
       current_setting('server_version_num')::int as server_version_num;
```

Expected: `postgres`, PostgreSQL `17.12` (or the approved current 17.x version).

### 11.2 Owner graph and role attributes

```sql
select r.rolname as member,
       g.rolname as granted_role,
       grantor.rolname as grantor,
       am.admin_option, am.inherit_option, am.set_option
from pg_auth_members am
join pg_roles r on r.oid = am.member
join pg_roles g on g.oid = am.roleid
join pg_roles grantor on grantor.oid = am.grantor
where g.rolname in ('dhoip_owner','dhoip_migrator')
order by g.rolname, r.rolname, grantor.rolname;
```

Expected: exactly the three approved rows from Stage 15; no other owner/migrator member.

```sql
select rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb,
       rolcanlogin, rolreplication, rolbypassrls
from pg_roles
where rolname in ('postgres','supabase_admin','dhoip_owner','dhoip_migrator')
order by rolname;
```

Expected: the approved attributes; `dhoip_owner` NOLOGIN/NOINHERIT and no elevated attributes;
`dhoip_migrator` LOGIN/NOINHERIT and no elevated attributes.

```sql
select pg_has_role('postgres','dhoip_owner','set') as postgres_can_set_owner,
       pg_has_role('postgres','dhoip_owner','usage') as postgres_uses_owner,
       pg_has_role('dhoip_migrator','dhoip_owner','set') as migrator_can_set_owner,
       pg_has_role('dhoip_migrator','dhoip_owner','usage') as migrator_uses_owner;
```

Expected: `postgres` false/false; migrator true/false.

### 11.3 Provisioning roles (Stage 16 blocker)

```sql
select rolname, rolcanlogin, rolinherit, rolsuper, rolcreatedb,
       rolcreaterole, rolreplication, rolbypassrls
from pg_roles
where rolname in ('dhoip_provisioning_issuer','dhoip_provisioner')
order by rolname;
```

Expected after Stage 16 role creation: two rows, LOGIN/NOINHERIT, all elevated attributes false,
including `rolreplication=false`. Before creation: zero rows; 0005 will reject.

```sql
select member.rolname as member, granted.rolname as granted_role,
       grantor.rolname as grantor,
       am.admin_option, am.inherit_option, am.set_option
from pg_auth_members am
join pg_roles member on member.oid = am.member
join pg_roles granted on granted.oid = am.roleid
join pg_roles grantor on grantor.oid = am.grantor
where granted.rolname in ('dhoip_provisioning_issuer','dhoip_provisioner')
   or member.rolname in ('dhoip_provisioning_issuer','dhoip_provisioner')
order by granted.rolname, member.rolname, grantor.rolname;
```

Expected: zero outgoing memberships. Incoming entries must be absent or exactly the documented
platform bootstrap shape (`member=postgres`, `grantor=supabase_admin`, ADMIN=true, INHERIT=false,
SET=false); no `authenticator` or runtime member.

### 11.4 Extension ownership and privileges

```sql
select n.nspname, pg_get_userbyid(n.nspowner) as schema_owner
from pg_namespace n
where n.nspname = 'extensions';

select p.oid::regprocedure as function,
       pg_get_userbyid(p.proowner) as function_owner,
       p.proacl
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'extensions'
  and p.proname in ('hmac','pgp_sym_encrypt','pgp_sym_decrypt')
order by p.oid::regprocedure::text;
```

Expected: `extensions` exists; the three pgcrypto functions exist; record their actual owners/ACLs.

```sql
select
  has_schema_privilege('dhoip_owner','extensions','USAGE') as owner_usage,
  has_schema_privilege('dhoip_owner','extensions','CREATE') as owner_create,
  has_function_privilege('dhoip_owner',
    'extensions.hmac(bytea,bytea,text)','EXECUTE') as owner_hmac,
  has_function_privilege('dhoip_owner',
    'extensions.pgp_sym_encrypt(text,text)','EXECUTE') as owner_pgp_encrypt,
  has_function_privilege('dhoip_owner',
    'extensions.pgp_sym_decrypt(bytea,text)','EXECUTE') as owner_pgp_decrypt;
```

Expected: usage true; create false; all three EXECUTE true. If a function is absent, the EXECUTE
query may error; treat that as a failure and do not proceed.

Do not print or test PII key material. An owner-only HMAC probe and PGP encrypt/decrypt round trip
with disposable data remains required after 0005.

### 11.5 PUBLIC and runtime privilege checks

```sql
select p.oid::regprocedure as function, p.proacl
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'dhoip'
order by p.oid::regprocedure::text;

select r.rolname,
       has_schema_privilege(r.rolname,'dhoip','USAGE') as schema_usage,
       has_function_privilege(r.rolname,
         'dhoip.staff_write(text,text)','EXECUTE') as staff_write,
       has_function_privilege(r.rolname,
         'dhoip.provision_system_admin(text)','EXECUTE') as provision,
       has_function_privilege(r.rolname,
         'dhoip.issue_system_admin_receipt(text,text)','EXECUTE') as issue,
       has_function_privilege(r.rolname,
         'dhoip.void_system_admin_receipt(text,text)','EXECUTE') as void
from pg_roles r
where r.rolname in ('authenticated','dhoip_app','dhoip_provisioning_issuer','dhoip_provisioner')
order by r.rolname;
```

Expected: `authenticated` has `staff_write=true` and no provisioning function EXECUTE; issuer has
schema usage plus issue/void only; provisioner has schema usage plus provision/status only; no
runtime role has provisioning EXECUTE. PUBLIC executes on privileged functions must be absent.

### 11.6 Journal rows

```sql
select id, hash, created_at
from drizzle.__drizzle_migrations
order by id;
```

Expected current pre-0005 state: five rows (0000-0004) matching the approved hashes and exact
journal timestamps/order. Expected after successful apply: seven rows (0000-0006) matching the
approved canonical hashes and timestamps. Do not compare raw `sha256sum` for `0006`; use the
LF-canonical runner certificate (`5fbfa5cc…`), not the raw `c9fe4e0b…` byte hash.

### 11.7 Post-0005 signing/deployment objects (only after 0005)

```sql
select key_id, purpose, active, created_at, retired_at
from dhoip.signing_keys
order by purpose, created_at;

select instance_id, clerk_instance, environment, updated_at
from dhoip.deployment_identity;

select count(*) filter (where consumed_at is null and expired_at is null and voided_at is null) as active,
       count(*) filter (where consumed_at is not null) as consumed,
       count(*) filter (where expired_at is not null) as expired,
       count(*) filter (where voided_at is not null) as voided
from dhoip.system_admin_provisioning_receipts;
```

Expected after the approved ceremony: three active key purposes with no secret values printed;
exactly one deployment identity; receipt counts consistent with the operation. These tables do not
exist before 0005, so do not run this section pre-migration.

### 11.8 Non-SQL Production gates

- Verify a pre-change backup or PITR point; PITR remains disabled and restore rehearsal remains
  waived unless separately changed.
- Freeze the candidate and record canonical hashes; the worktree is uncommitted.
- Complete signing-key custody and deployment identity decisions.
- Confirm administrator repair sequencing and smoke tests.
- Do not execute any role creation, grant, migration, or identity repair from this checklist.

## 12. Production authorization status

**Production execution: NOT AUTHORIZED.** No Production connection, role change, grant, migration,
journal write, key operation, identity repair, deployment, commit, push, or branch switch was
performed. Stage 17 is local remediation and preparation only.

## 13. Files created or modified in Stage 17

Created:

- `docs/production-admin/STAGE-17-MIGRATION-CONNECTION-TRUST-BOUNDARY-REMEDIATION-REPORT.md`

Modified:

- `scripts/db/migrate.mjs`
- `scripts/db/migration-policy.test.mjs`
- `scripts/db/migration-concurrency.test.mjs`
- `scripts/db/migration-owner-graph.live.test.mjs`
- `docs/03-delivery/SUPABASE_MIGRATION_RUNBOOK.md`
- `database/LOCAL_TESTING.md`
- `docs/03-delivery/SUPABASE_PRODUCTION_SETUP_RUNBOOK.md`
- `docs/03-delivery/MANAGED_DATABASE_AND_VERCEL_READINESS.md`
- `docs/03-delivery/HOSTINGER_PRODUCTION_DEPLOYMENT.md`

No migration SQL, recovery SQL, application source, environment value, or existing report was
modified.

## 14. Worktree preservation

Before Stage 17:

- Branch: `feature/hostinger-production-readiness`
- HEAD: `686f025220e8a25d0539b071920762004ee620c1`
- Entries: 114; modified: 34; untracked: 80; deleted: 0
- `git diff --check`: PASS

After Stage 17 (before this report's final status check):

- Entries: 115; modified: 35; untracked: 80; deleted: 0
- `git diff --check`: PASS

Existing modifications and untracked files were preserved. The only new report is this file.

## 15. SHA-256 hashes of changed/created files

| File | SHA-256 |
|---|---|
| `scripts/db/migrate.mjs` | `c52254226eeea38e2e9b7c397e02ab42e0b464904bbc9eb225ea32dd6a2d8639` |
| `scripts/db/migration-policy.test.mjs` | `b1fc37e80873a4d0bb90013397f0effe10be8842f27c77725ca8494cf2ebc35f` |
| `scripts/db/migration-concurrency.test.mjs` | `e4817d2059e250a0824f58ae571ac00f3745b14f03b1227e5bc4fc7ac9c72231` |
| `scripts/db/migration-owner-graph.live.test.mjs` | `7e3f4559fb5596990a3ef1bc5f25c0d7cd689c8ae111da984dee08be605e21fa` |
| `docs/03-delivery/SUPABASE_MIGRATION_RUNBOOK.md` | `0a53e36dbf10322bf42993dfd0d89671e7073549fbd51063c0a64dd8687f785f` |
| `database/LOCAL_TESTING.md` | `d346dfd06d3fd5cbcec8555078512525a5f0cb20d080ce7f512dcef092af6512` |
| `docs/03-delivery/SUPABASE_PRODUCTION_SETUP_RUNBOOK.md` | `6216e3252f8c7429e51998aab966fba9b233a1495d779b76ad9c74c4015b093a` |
| `docs/03-delivery/MANAGED_DATABASE_AND_VERCEL_READINESS.md` | `00cde7dcab927c7e2eace0f7cb274d762dad4cc66a3d3fdf42efef27b6c5353d` |
| `docs/03-delivery/HOSTINGER_PRODUCTION_DEPLOYMENT.md` | `62ead8bc463da663b41e92a0fe997da8da5c3f9bc372a15e50d8d019f972bc63` |
| Stage 17 report | Emitted in the handoff (self-hash is not embedded to avoid changing the file) |

## 16. Final disposition

| Dimension | Result |
|---|---|
| Exclusive migration URL | **PASS** |
| Direct `dhoip_migrator` session identity | **PASS** |
| Reject authenticator/dhoip_app/postgres/unexpected | **PASS** |
| No application/pooler fallback | **PASS** |
| Expected database validation | **PASS** |
| Advisory lock/journal/owner graph preserved | **PASS** |
| Secret redaction | **PASS** |
| Local regression suite | **PASS — 45 tests, 0 skipped** |
| Typecheck/build | **PASS** |
| Final database review | **PASS**, no CRITICAL/HIGH |
| Final security review | **PASS**, no CRITICAL/HIGH/MEDIUM |
| Final architecture review | **PASS**, no CRITICAL/HIGH |
| Production execution | **NOT AUTHORIZED** |
| Production readiness | **NO-GO** — preflight, backup/PITR, candidate freeze, roles/extensions/keys, and postconditions remain |

**Stage 17 is complete for local remediation and verification. Stop here.** Production remains
NOT AUTHORIZED.

## 17. Handoff

Report path:

`C:\Projects\DHOIP-V1.0-Worktree\docs\production-admin\STAGE-17-MIGRATION-CONNECTION-TRUST-BOUNDARY-REMEDIATION-REPORT.md`

Clipboard command (run by the project owner on Windows; not executed by the agent):

```powershell
Get-Content -LiteralPath "C:\Projects\DHOIP-V1.0-Worktree\docs\production-admin\STAGE-17-MIGRATION-CONNECTION-TRUST-BOUNDARY-REMEDIATION-REPORT.md" -Raw | Set-Clipboard
```

The next action is owner review of this report and the read-only Production preflight in Section 11.
Do not create roles, grant privileges, apply migrations, or repair identity without separate explicit
authorization.
