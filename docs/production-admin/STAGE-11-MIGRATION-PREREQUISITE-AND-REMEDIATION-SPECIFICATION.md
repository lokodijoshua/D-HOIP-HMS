# Stage 11 - Migration 0005 Prerequisite Investigation and Remediation Specification

**Date:** 2026-12-08  
**Repository:** `C:\Projects\DHOIP-V1.0-Worktree`  
**Branch:** `feature/hostinger-production-readiness`  
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`  
**Target Project:** `hdxjlkhhvjdyrhmquvho`  
**Scope:** read-only prerequisite investigation and remediation specification  
**Production changes:** none

## 1. Executive Decision

**NO-GO - 0005 PREREQUISITES AND OWNER TRUST ARE NOT SATISFIED.**

The combined `0005 -> 0006` sequence is still the correct strategy, but Production is not ready to execute it. The current Production evidence closes the Stage 10 journal-access question by showing a working interactive `dhoip_migrator` session and five journal rows. It does **not** close the prerequisite or trust-boundary gates.

Hard blockers:

1. `dhoip_provisioning_issuer` and `dhoip_provisioner` do not exist. Migration 0005 raises `55000` before commit when either is missing.
2. `dhoip_owner` lacks `USAGE` on schema `extensions`. The migration's HMAC self-check and PGP/HMAC runtime path run as `dhoip_owner` and will fail.
3. `postgres` has `ADMIN` on `dhoip_owner` plus `CREATEROLE`, `CREATEDB`, `REPLICATION`, and `BYPASSRLS`. It is **not** a superuser; the Stage 9 report was wrong on that point. The `ADMIN` delegation path remains a critical owner-trust defect.
4. The migrator's owner membership is standing, not time-boxed, and the role-state change from Stage 5/6 is undocumented.
5. The journal has five rows, but the exact `created_at` timestamps and row ordering required by the runner were not supplied. The runner requires exact timestamp equality.
6. Signing keys, deployment identity, Staff Write application configuration, and Hostinger/Clerk binding are absent or unverified.
7. The candidate is uncommitted/unfrozen.
8. Backup/PITR/restore evidence remains insufficient for a non-idempotent, no-down migration.

The remediation specification in this report is **GO WITH FIXES** after separate approval. No Production change was made.

## 2. ECC Activation Evidence

- `.opencode/ecc-install-state.json`: `schemaVersion: ecc.install.v1`, installed `2026-11-27T08:43:43.832Z`, target `opencode`.
- 327 skill directories, 19 agent files, 105 command files.
- Skills loaded: `database-migrations`, `security-review`, `verification-loop`, `production-audit`, `deployment-patterns`.
- Reviewers invoked: `database-reviewer`, `security-reviewer`, `architect`.

All three reviewers returned a result. None was unavailable. No reviewer recommendation was implemented.

## 3. Repository Identity and Worktree Baseline

- Root: `C:\Projects\DHOIP-V1.0-Worktree`
- Remote: `https://github.com/lokodijoshua/D-HOIP-HMS.git`
- Branch: `feature/hostinger-production-readiness`
- HEAD: `686f025220e8a25d0539b071920762004ee620c1`
- Entries: 110
- Modified: 34
- Untracked: 76
- Deleted: 0
- `git diff --check`: exit 0
- Stage 8, Stage 9, and Stage 10 reports are present.
- The separate Desktop worktree is a different branch/worktree and was not used.

## 4. Exact Source Files Inspected

- `drizzle/0000_foundation.sql` through `drizzle/0006_system_admin_permission_separation.sql`
- `drizzle/meta/_journal.json`
- `scripts/db/migrate.mjs`
- `scripts/db/migration-integrity.mjs`
- `scripts/db/migration-policy.mjs`
- `scripts/db/approved-migrations.json`
- `scripts/production-env-core.mjs`
- `src/modules/staff/server/staff-write.ts`
- `src/modules/staff/server/service.ts`
- `src/modules/staff/server/actions.ts`
- `src/modules/staff/server/staff-write.test.ts`
- `src/modules/staff/server/service.live.test.ts`
- `src/server/auth/h1-permission-separation.live.test.ts`
- `src/server/db/client.ts`
- `src/server/db/transaction.ts`
- `src/server/db/schema/staff.ts`
- `src/server/db/schema/provisioning.ts`
- `database/01-roles-and-privileges/01-bootstrap-roles.sql`
- `database/12-second-admin-provisioning/00-provisioning-roles.sql`
- `database/12-second-admin-provisioning/01-verification.sql`
- `database/12-second-admin-provisioning/02-deployment-identity-and-protected-admin.sql`
- `database/12-second-admin-provisioning/03-signing-keys.sql`
- `database/13-admin-recovery/01-preflight.sql`
- `database/13-admin-recovery/02-repair.sql`
- `database/13-admin-recovery/03-verify.sql`
- `scripts/db/migrate-postcommit.test.mjs`
- `scripts/db/migration-integrity.test.mjs`
- `scripts/db/migration-policy.test.mjs`
- Stage 5, Stage 6, Stage 8, Stage 9, and Stage 10 reports
- Deployment, migration, role, backup, and signing-key runbooks

## 5. Stage 10 Evidence Reconciliation

Stage 10 reported that migration authentication failed and the journal could not be read. The newer user evidence is direct Production output from an open PowerShell `psql` session:

- `[USER EVIDENCE]` `session_user = dhoip_migrator`
- `[USER EVIDENCE]` `current_user = dhoip_migrator`
- `[USER EVIDENCE]` `SET ROLE dhoip_owner` succeeded; afterwards `session_user = dhoip_migrator`, `current_user = dhoip_owner`.
- `[USER EVIDENCE]` `SELECT * FROM drizzle.__drizzle_migrations ORDER BY created_at` returned exactly five rows.
- `[USER EVIDENCE]` Five hashes were supplied:
  1. `0479547a848314338ab156e07374514aacdb26e88f0b1c22863c6edd91310514`
  2. `8ee07d2003c6e8a63792e2648f539bfa53ad8f3c1108d561130050ca3ee49cee`
  3. `54d63ff7bdd2068011bbe4fa9c472c51a6e9a2e200d17ba231002bca97eabcb5`
  4. `9f879f1f3b0540ae3a94a5952e771540ee3b2901524629317a09eb780e277702`
  5. `e5be038af740f200c91dac958c6bf5bc2d50c6ede445fd384f77745c6a0c274a`

Reconciliation:

- `[VERIFIED]` Hash 1 equals the repository canonical hash for 0000.
- `[VERIFIED]` Hash 2 equals the repository canonical hash for 0001.
- `[VERIFIED]` Hash 3 is the approved `journalSha256Aliases` value for 0002; the canonical file hash is `ce1f5673...`.
- `[VERIFIED]` Hash 4 is the approved alias for 0003; the canonical file hash is `9357092e...`.
- `[VERIFIED]` Hash 5 is the approved alias for 0004; the canonical file hash is `64345d80...`.
- `[UNVERIFIED]` The five `created_at` timestamps were not supplied. The runner requires exact equality with the repository `when` values. Hash agreement alone does not satisfy `verifyJournalPrefix`.
- `[INFERENCE]` The production schema is at 0004: 17 application tables plus 2 approved Stage B legacy tables; zero 0005 provisioning tables; zero 0006 separation triggers/policies; `system_admin` has 17 permissions.

Why Stage 10 and Stage 11 differ:

- `[VERIFIED]` Stage 10 used the local `.env.local` `MIGRATION_DATABASE_URL` and received `password authentication failed`. That URL is stale or inconsistent with the working interactive credential.
- `[USER EVIDENCE]` The open interactive session used a working credential and successfully read the journal. This proves the role and password can work through at least one route; it does not prove the local URL or process environment is usable.
- `[VERIFIED]` `dhoip_app` connects over the same pooler; host, port, database, and basic routing are not the cause.
- `[INFERENCE]` The Stage 10 authentication failure is a credential-source mismatch, not a missing role or `NOLOGIN` state.
- `[VERIFIED]` The current role is `LOGIN`; Stage 5/6 recorded `NOLOGIN`. The role was changed between stages without a repository record of actor, approval, route, or timestamp.
- `[VERIFIED]` `postgres` is not a superuser. Stage 9's `SUPERUSER=true` statement was incorrect. Stage 10 and the current user evidence agree on `rolsuper=false`.

## 6. Current Migration Journal and Hash Comparison

| Journal position | Expected migration | Repository hash / alias | User-supplied Production hash | Result |
|---|---|---|---|---|
| 1 | `0000_foundation` | `0479547a...` | `0479547a...` | `[VERIFIED]` exact |
| 2 | `0001_foundation_security` | `8ee07d20...` | `8ee07d20...` | `[VERIFIED]` exact |
| 3 | `0002_optimal_human_robot` | `ce1f5673...`; alias `54d63ff7...` | `54d63ff7...` | `[VERIFIED]` approved alias |
| 4 | `0003_faulty_scorpion` | `9357092e...`; alias `9f879f1...` | `9f879f1...` | `[VERIFIED]` approved alias |
| 5 | `0004_unknown_shotgun` | `64345d80...`; alias `e5be038a...` | `e5be038a...` | `[VERIFIED]` approved alias |

Expected repository timestamps from `drizzle/meta/_journal.json`:

- 0000: `1795788292140`
- 0001: `1795788294860`
- 0002: `1795828835151`
- 0003: `1795847302760`
- 0004: `1795874346649`

These exact values were **not supplied** by the user. The runner requires exact equality, so the journal prefix is only partially verified. Row count five and hash membership are verified; timestamp equality/order is `[UNVERIFIED]`.

## 7. Migration 0005 Role Requirements

### A. Provisioning roles

0005 does **not** create these roles. It requires them to exist before the migration and raises if either is absent (`0005:1811-1819`). It then validates exact attributes and zero memberships (`0005:1839-1857`).

Current Production evidence:

- `[USER EVIDENCE]` `dhoip_provisioning_issuer`: no rows.
- `[USER EVIDENCE]` `dhoip_provisioner`: no rows.
- `[VERIFIED]` Repository source requires both to exist.

Required attributes derived from `database/12-second-admin-provisioning/00-provisioning-roles.sql` and 0005:

- `LOGIN`
- `NOINHERIT`
- `NOBYPASSRLS`
- `NOSUPERUSER`
- `NOCREATEDB`
- `NOCREATEROLE`
- no role memberships
- no direct table access

0005 grants:

- `USAGE ON SCHEMA dhoip` to both.
- `EXECUTE` on `issue_system_admin_receipt(text,text)` and `void_system_admin_receipt(text,text)` to the issuer.
- `EXECUTE` on `provision_system_admin(text)` and `provisioning_receipt_status(text)` to the provisioner.
- `EXECUTE` on `staff_write(text,text)` to `authenticated` (not to the provisioning roles).

If 0005 runs without these roles, it raises `55000` during its final verification block, after earlier DDL in the same transaction; the runner must roll back the whole 0005/0006 transaction. A manual autocommit apply would risk partial DDL, so only the tracked runner may be used.

### B. Owner role and pgcrypto

- `dhoip_owner` must own `dhoip` and `drizzle` and the journal (runner checks).
- `dhoip_owner` must have `USAGE` on `extensions` so the SECURITY DEFINER functions can call `extensions.hmac` and `extensions.pgp_sym_*`.
- `dhoip_owner` has USAGE on `public` but no CREATE; this is not the relevant blocker. 0005 creates objects in `dhoip`, not `public`.
- Current Production evidence: `[USER EVIDENCE]` `dhoip_owner` has no USAGE and no CREATE on `extensions`.
- `pgcrypto` is present in `extensions`; the functions exist. Schema USAGE is missing for the owner. The migration's HMAC check at `0005:1837` would fail; PGP would also fail at runtime.

### C. Other roles and schema

- `authenticated`, `anon`, `service_role`, `dhoip_app`, and `authenticator` are expected by the migration's grants and verification. Supabase supplies these platform roles.
- 0005 revokes direct authenticated staff writes and grants `staff_write` to `authenticated`.
- If the required roles are missing, 0005's final validation fails; if the extension schema is inaccessible, the HMAC/PGP path fails.

## 8. pgcrypto and Schema Privilege Requirements

Source facts:

- `dhoip.hmac_sha256` is SECURITY DEFINER owned by `dhoip_owner` and tries `extensions.hmac(bytea,bytea,text)` first, then `public.hmac`.
- `dhoip.pgp_encrypt` and `dhoip.pgp_decrypt` similarly try `extensions.pgp_sym_encrypt/decrypt`.
- 0005's self-check calls HMAC (`1837`), but does not perform a PGP round trip.

Required least-privilege correction:

```sql
GRANT USAGE ON SCHEMA extensions TO dhoip_owner;
```

Do not grant CREATE. Do not move the extension. Do not grant broad schema access to runtime roles.

Verify function execution. If the functions are not executable by PUBLIC in the target, grant only the three required signatures:

```sql
GRANT EXECUTE ON FUNCTION extensions.hmac(bytea, bytea, text) TO dhoip_owner;
GRANT EXECUTE ON FUNCTION extensions.pgp_sym_encrypt(text, text) TO dhoip_owner;
GRANT EXECUTE ON FUNCTION extensions.pgp_sym_decrypt(bytea, text) TO dhoip_owner;
```

These grants are proposed only if the read-only check shows they are needed. The owner must run a disposable HMAC and PGP encrypt/decrypt round trip before apply.

## 9. Signing-Key and HMAC Requirements

Source facts:

- `src/modules/staff/server/staff-write.ts` requires `STAFF_WRITE_KEY_ID` and `STAFF_WRITE_SIGNING_KEY`.
- `STAFF_WRITE_KEY_ID` must be a UUID matching an active `dhoip.signing_keys` row with purpose `staff-write`.
- `STAFF_WRITE_SIGNING_KEY` must be 32 bytes of lowercase hex (`^[0-9a-f]{64}$`).
- `STAFF_WRITE_*` are runtime application secrets, not migration secrets.
- The migration itself does not require keys to exist; it creates the empty signing-key table. Staff writes and provisioning fail closed until keys and deployment identity are seeded.
- Three key purposes are required after 0005: `provisioning-attestation`, `provisioning-pii`, and `staff-write`.
- `database/12-second-admin-provisioning/03-signing-keys.sql` seeds keys from a protected CSV; `02-deployment-identity-and-protected-admin.sql` inserts deployment identity and protects Admin A.
- Key absence does not prevent 0005 from applying, but it prevents controlled staff provisioning and the app's staff-write path from working.
- A deployment restart is required after changing Hostinger runtime environment variables.
- Rotation uses a new `key_id`; conflicting material with the same ID fails closed. No automatic rotation or bleed-over is implemented.
- Key material is stored as plaintext `key_hex` in `dhoip.signing_keys`, protected from runtime roles but exposed to owner/backup compromise.

Current Production/local evidence:

- `[BLOCKED]` No `signing_keys` table or keys exist until 0005.
- `[BLOCKED]` Local `.env.local` does not contain `STAFF_WRITE_KEY_ID` or `STAFF_WRITE_SIGNING_KEY`.
- `[UNVERIFIED]` Hostinger runtime keys are not inspectable.
- `[BLOCKED]` Deployment identity and Admin A protection are not configured.

## 10. Migration Runner and Connection Requirements

- The runner reads `MIGRATION_DATABASE_URL` only; it does not load `.env.local`.
- It requires `session_user = dhoip_migrator`, initial `current_user = dhoip_migrator`, and `is_superuser = off`.
- It requires `dhoip_migrator` to be `LOGIN`, `NOINHERIT`, `NOBYPASSRLS`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, and `NOREPLICATION`.
- It requires exactly one direct membership: `dhoip_owner`, `ADMIN=false`, `INHERIT=false`, `SET=true`.
- It requires `dhoip_owner` to be `NOLOGIN`, no bypass, no superuser, no create/db/role/replication.
- It computes pending as `catalog.slice(journalRows.length)`.
- It applies all pending migrations and journal inserts in one transaction.
- It uses an advisory lock, but acquires it after the pending computation; strict single-runner discipline is required.
- It validates journal hashes/timestamps positionally.
- It does not support 0006-only; the combined 0005/0006 sequence is the only current compatible path.
- A failed pre-commit transaction rolls back the full sequence; a post-commit verification failure leaves a committed state requiring operator reconciliation.

Current user evidence proves a working interactive session can satisfy the session identity and owner switch. It does **not** prove the local `MIGRATION_DATABASE_URL` source used by the runner is current. Stage 10's failure and the user's success are credential-source drift, not different role capability.

## 11. Application/Deployment Prerequisites

- `DATABASE_URL` must remain the `dhoip_app` runtime connection, not owner/migrator.
- The app reads `STAFF_WRITE_KEY_ID` and `STAFF_WRITE_SIGNING_KEY` and calls `dhoip.staff_write`.
- The app uses `SET LOCAL ROLE authenticated` and request claims; no client-supplied GUC value is accepted by the app.
- The 0005 controlled-write path requires the database functions to exist; the app must be deployed only after 0005/0006, key seeding, and deployment identity.
- The `provisioning-attestation` and `provisioning-pii` keys and deployment identity are required for the issuer/provisioner path, not for ordinary app requests.
- Hostinger environment bindings and the Production Clerk instance are not independently inspectable from this repository; they remain `[UNVERIFIED]`.
- `.env.local` is local development configuration and does not prove Hostinger production configuration.
- `scripts/production-env-core.mjs` requires the Staff Write UUID and 64-hex secret and forbids migration/bootstrap/issuer/provisioner/PII secrets in runtime.
- `.env.example` does not currently list Staff Write placeholders; that is a documentation gap, not a migration blocker.

## 12. Combined Migration Readiness Matrix

| Prerequisite | Status | Evidence | Next required action |
|---|---|---|---|
| Project identity `hdxjlkhhvjdyrhmquvho` | SATISFIED | Active project; pooler host/port match | None |
| Journal row count 5 | SATISFIED | User evidence | None |
| Journal hashes 0000-0004 | SATISFIED | 0000/0001 exact; 0002-0004 approved aliases | None |
| Journal timestamps/order | UNVERIFIED | User did not supply created_at values | Run owner-read query and compare exact `when` values |
| Current schema at 0004 | SATISFIED | 17 app + 2 legacy tables; no 0005/0006 objects; 17 admin perms | None |
| Migrator LOGIN/attributes | SATISFIED | User role evidence; LOGIN, no bypass/create | Confirm NOREPLICATION |
| Migrator owner membership | PARTIAL | Direct, admin=false, inherit=false, set=true | Time-box window; close after apply |
| Migrator credential in runner env | BLOCKED | Stage 10 URL fails; interactive session works | Put working credential in approved secret store/env; prove `--status` |
| Owner role attributes | SATISFIED | NOLOGIN, no super/bypass/create | None |
| Owner membership set | BLOCKED | `postgres` ADMIN=true; migrator standing | Normalize/reapprove owner graph under separate approval |
| Provisioning issuer/provisioner | MISSING | User evidence: zero rows | Create under approved CREATEROLE; set passwords |
| `dhoip_owner` extensions USAGE | MISSING | User evidence | Grant USAGE; verify HMAC/PGP |
| pgcrypto extension/functions | SATISFIED | `extensions` has pgcrypto/functions | Prove owner execution and PGP round trip |
| Signing keys | MISSING | 0005 absent; no key rows | Seed after 0005 with `03` |
| Deployment identity/Admin A protection | MISSING | 0005 absent | Seed after 0005 with `02` |
| `STAFF_WRITE_*` runtime config | UNVERIFIED/MISSING | Local env lacks both; Hostinger unknown | Configure Hostinger and verify production env |
| Candidate frozen | BLOCKED | Dirty worktree; untracked 0005/0006 | Commit/tag exact artifact and hash certificate |
| Backup/PITR/restore | PARTIAL | 7 completed physical backups; PITR false; restore waived | Fresh backup/PITR or signed risk acceptance |
| H1 acceptance | SATISFIED | User accepted residual; dual control deferred | Document monitoring/expiry |
| Runner single-writer | PARTIAL | Advisory lock after pending | Enforce one runner; hardening follow-up |
| Postcondition gate | MISSING | Runner checks generic state only | Add/run 0005/0006-specific gate |
| Active staff departments | UNVERIFIED | RLS-limited counts not reliable | Owner-read audit before 0006 |

## 13. Exact Proposed Remediation SQL and Configuration Steps

All items are proposed and require separate approval. Do not execute.

### Step 1 - Freeze the artifact

- Commit/tag the exact reviewed 0005, 0006, journal, approval manifest, runner, environment validator, and tests.
- Run `node scripts/db/migrate.mjs --print-hashes` from the frozen commit.
- Use a clean immutable snapshot, not the current dirty worktree.

### Step 2 - Create provisioning roles

Run as an approved CREATEROLE/platform administrator, not as `postgres` unless separately authorized:

```sql
CREATE ROLE dhoip_provisioning_issuer
  LOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE dhoip_provisioner
  LOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
```

Do not grant memberships. Set passwords through the approved secret store, not SQL literals. After 0005, verification must show zero memberships and no direct table access.

### Step 3 - Grant extensions USAGE

Run as the schema owner or approved platform administrator:

```sql
GRANT USAGE ON SCHEMA extensions TO dhoip_owner;
```

If required by the target ACL, grant only:

```sql
GRANT EXECUTE ON FUNCTION extensions.hmac(bytea, bytea, text) TO dhoip_owner;
GRANT EXECUTE ON FUNCTION extensions.pgp_sym_encrypt(text, text) TO dhoip_owner;
GRANT EXECUTE ON FUNCTION extensions.pgp_sym_decrypt(bytea, text) TO dhoip_owner;
```

Verify with an owner-only HMAC and PGP round trip. Do not grant CREATE on `extensions`.

### Step 4 - Normalize or explicitly accept owner trust

This is a separate, high-risk approval; no SQL is executed here.

- Remove `postgres` `ADMIN` on `dhoip_owner` (`REVOKE ADMIN OPTION FOR dhoip_owner FROM postgres;` or full membership revocation) only after identifying the grantor and platform impact.
- Decide separately whether `postgres` retains `CREATEROLE`, `BYPASSRLS`, `REPLICATION`; these remain trust defects even after owner membership removal.
- Replace the standing migrator grant with a time-boxed window grant; close it after apply/verification by revoking owner membership, setting `NOLOGIN`, and rotating the password.
- Add the owner-graph audit to preflight/runner; do not rely on the current runner to detect `postgres` ADMIN.

### Step 5 - Resolve the runner credential and journal timestamps

- Put the working `dhoip_migrator` credential in the approved secret store and inject `MIGRATION_DATABASE_URL` into the migration process only.
- Do not use `.env.local`.
- Set `MIGRATION_EXPECTED_DATABASE=postgres` and use a direct/session connection, not transaction mode.
- Prove identity and owner switch are stable.
- Read the five journal rows with `created_at`; require exact equality with the repository `when` values. If any timestamp differs, stop.

### Step 6 - Apply combined 0005 + 0006

Only after all preflight gates pass:

```text
node scripts/db/migrate.mjs --status
node scripts/db/migrate.mjs --apply
```

One runner only. Expected output: `applied=7; pending=0; application_tables=23; legacy_tables=2`.

### Step 7 - Seed keys and deployment identity after migration

- Run `03-signing-keys.sql` with a protected CSV for three key purposes.
- Run `02-deployment-identity-and-protected-admin.sql` with the verified project ref, Clerk frontend host, `production`, and Admin A employee number.
- Keep key material and issuer/provisioner secrets out of Hostinger runtime; only `STAFF_WRITE_KEY_ID` and `STAFF_WRITE_SIGNING_KEY` belong there.

### Step 8 - Postcondition gate

Use the deterministic checklist in Section 14. Do not rely on the runner exit code.

### Step 9 - Close the window

- Revoke `dhoip_migrator` from `dhoip_owner`.
- Set `NOLOGIN` if no longer needed and rotate the password.
- Verify zero unapproved owner members and no standing owner grant.
- Record all evidence.

### Step 10 - Deploy and provision

- Set Hostinger Staff Write keys.
- Deploy the app build that uses `staff_write` only after 0005/0006, keys, and deployment identity.
- Run production environment validation and authenticated staff-write tests.
- Provision the second administrator separately under the approved receipt flow.

## 14. Read-Only Verification Queries

### Journal

```sql
begin transaction read only;
set local role dhoip_owner;
select id, hash, created_at
from drizzle.__drizzle_migrations
order by id;
rollback;
```

Require exactly five rows, `id` order 1-5, hashes as in Section 6, and timestamps exactly equal to `_journal.json`.

### Roles and owner graph

```sql
begin transaction read only;
select rolname, rolcanlogin, rolinherit, rolsuper, rolcreatedb,
       rolcreaterole, rolreplication, rolbypassrls, rolvaliduntil
from pg_roles
where rolname in ('dhoip_owner','dhoip_migrator','dhoip_provisioning_issuer',
                  'dhoip_provisioner','postgres')
order by rolname;

select member.rolname, granted.rolname,
       m.admin_option, m.inherit_option, m.set_option
from pg_auth_members m
join pg_roles member on member.oid = m.member
join pg_roles granted on granted.oid = m.roleid
where granted.rolname = 'dhoip_owner'
order by member.rolname;

select pg_has_role('dhoip_migrator','dhoip_owner','SET') as migrator_set,
       pg_has_role('postgres','dhoip_owner','SET') as postgres_set,
       pg_has_role('dhoip_app','dhoip_owner','MEMBER') as app_member;
rollback;
```

### pgcrypto and schema

```sql
begin transaction read only;
select extname, extnamespace::regnamespace
from pg_extension where extname = 'pgcrypto';
select has_schema_privilege('dhoip_owner','extensions','USAGE') as owner_usage,
       has_function_privilege('dhoip_owner',
         'extensions.hmac(bytea,bytea,text)','EXECUTE') as hmac_exec,
       has_function_privilege('dhoip_owner',
         'extensions.pgp_sym_encrypt(text,text)','EXECUTE') as pgp_enc_exec,
       has_function_privilege('dhoip_owner',
         'extensions.pgp_sym_decrypt(bytea,text)','EXECUTE') as pgp_dec_exec;
rollback;
```

### Postcondition gate (after approved apply)

```sql
begin transaction read only;
set local role dhoip_owner;
select count(*) as journal_rows from drizzle.__drizzle_migrations;
select count(*) filter (where c.relkind in ('r','p')) as application_tables
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'dhoip';
select p.key
from dhoip.role_permissions rp
join dhoip.roles r on r.id = rp.role_id
join dhoip.permissions p on p.key = rp.permission_key
where r.key = 'system_admin'
order by p.key;
select count(*) as separation_triggers
from pg_trigger
where tgrelid = 'dhoip.role_permissions'::regclass
  and tgname = 'role_permissions_system_admin_separation';
select count(*) as restrictive_policies
from pg_policies
where schemaname = 'dhoip'
  and policyname like '%require_active_department%';
select count(*) as provisioning_tables
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'dhoip'
  and c.relname in (
    'deployment_identity','protected_employees','provisioning_audit_events',
    'signing_keys','staff_write_nonces','system_admin_provisioning_receipts'
  );
select to_regprocedure('dhoip.staff_write(text,text)') as staff_write;
rollback;
```

Expected: 7 journal rows; 23 application tables plus 2 legacy; exactly six administrative `system_admin` keys and zero clinical/PHI; one trigger; seven restrictive policies; six provisioning tables; `staff_write` present. These checks have **not** been run against Production in this stage.

## 15. Rollback and Recovery Considerations

- 0005 and 0006 are forward-only and non-idempotent.
- 0005/0006 apply in one transaction; pre-commit failure rolls back both.
- Post-commit verification failure leaves a committed state; the runner reports operator reconciliation required.
- There is no down migration. Recovery is a reviewed forward fix or backup/PITR restore.
- Current PITR is disabled; restore rehearsal is waived; 7 completed physical backups exist, latest `2026-12-07T06:28:17.080Z`.
- A fresh backup or signed risk acceptance plus a forward-fix/reconciliation plan is required before apply.
- Owner membership must be closed after the window and the migrator credential rotated.

## 16. Independent ECC Reviewer Results

### database-reviewer - GO WITH FIXES

- Correctly identifies the two roles, pgcrypto USAGE, signing keys, candidate freeze, and owner normalization.
- Required fixes: journal timestamps/order; `dhoip_owner` EXECUTE/PGP proof; provisioning-role passwords/CLI wiring; runner direct connection and `NOREPLICATION`; environment roles; key/deployment ordering; backup gate; postcondition gate.
- Missing sequence: keys/deployment identity cannot be seeded before 0005; both `02` and `03` depend on 0005-created objects/functions.
- Verdict: GO WITH FIXES, not executable as initially ordered.

### security-reviewer - NO-GO

- `postgres` owner ADMIN plus CREATEROLE/BYPASSRLS is a critical owner-delegation path; Stage 10's correction (non-superuser) is accepted, but the risk remains.
- 0005 cannot apply without provisioning roles and extensions USAGE.
- Signing keys/deployment identity/Staff Write configuration missing.
- Journal timestamps unverified; journal is not tamper-evident against owner.
- Candidate unfrozen; privileged credentials in local env; no audit trail for privileged changes.
- H1 residual accepted but monitoring/dual control absent.
- Verdict: NO-GO until the owner boundary, prerequisites, credential provenance, keys, and postcondition gate are fixed.

### architect - GO WITH FIXES

- Combined 0005/0006 through the runner is the correct strategy.
- The proposed remediation order is wrong: keys/deployment identity must come **after** 0005, not before.
- Owner graph normalization, journal timestamps, backup/PITR, postcondition gate, window close, and app deploy ordering must be added.
- Verdict: GO WITH FIXES; execution currently NO-GO.

**Disagreement:** the security reviewer requires NO-GO for current execution; database and architecture reviewers allow GO WITH FIXES for the remediation plan. The report preserves both positions. Current execution remains blocked.

## 17. Explicit Unresolved Blockers

1. Provisioning roles absent.
2. `dhoip_owner` lacks `extensions` USAGE; PGP execution unproven.
3. `postgres` owner ADMIN plus CREATEROLE/BYPASSRLS; owner trust not approved.
4. Migrator owner grant standing; time-box/close plan absent.
5. Journal timestamps and row ordering unverified.
6. Credential source mismatch: interactive session works; local `MIGRATION_DATABASE_URL` fails.
7. Signing keys, deployment identity, Admin A protection, and `STAFF_WRITE_*` absent/unverified.
8. Candidate uncommitted/unfrozen.
9. PITR disabled; restore untested; backup count changed.
10. Active clinical/registry staff department readiness unverified.
11. H1 monitoring/dual-control absent; acceptance must be time-bound.
12. Runner postcondition/owner-graph audits absent.

## 18. Exact Next Stage Recommendation

1. Get separate approval for the Production prerequisite changes: create the two provisioning roles, grant `dhoip_owner` USAGE on `extensions`, normalize/accept the owner trust graph, and time-box the migrator grant.
2. Obtain the missing read-only evidence: exact journal timestamps/order, owner-graph flags, pgcrypto HMAC/PGP execution, current Admin A/staff department state, and backup/PITR status.
3. Freeze the candidate and provide the hash certificate.
4. Re-run `--status` with the working credential from the approved secret store; require `applied=5; pending=2`.
5. After a fresh backup or signed risk acceptance, run one combined `--apply`.
6. Run the mandatory postcondition gate, seed keys/deployment identity, close the owner window, rotate credentials, then deploy the matching app build.
7. Do not provision Admin B or repair administrator identity until all of the above pass.

## Final State

**No Production changes were made.** No migrations, role or membership changes, credential changes, journal edits, key generation, identity repairs, Clerk/Hostinger changes, commits, pushes, or deployments occurred. The only new workspace artifact is this report.

## Final Worktree Integrity

- Branch: `feature/hostinger-production-readiness`
- HEAD: `686f025220e8a25d0539b071920762004ee620c1`
- Entries: 110
- Modified: 34
- Untracked: 76
- Deleted: 0
- `git diff --check`: exit 0
- No existing report was overwritten.
- Only `docs/production-admin/STAGE-11-MIGRATION-PREREQUISITE-AND-REMEDIATION-SPECIFICATION.md` was created.
