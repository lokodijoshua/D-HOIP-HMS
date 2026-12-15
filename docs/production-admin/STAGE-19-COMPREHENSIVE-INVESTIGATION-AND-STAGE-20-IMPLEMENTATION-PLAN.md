# Stage 19 - Comprehensive Migration, Provisioning and Database Trust-Boundary Investigation

**Date:** 2026-12-10

**Status:** investigation complete; Stage 20 implementation plan prepared; Production remains **NO-GO**

**Repository:** `C:\Projects\DHOIP-V1.0-Worktree`

**Branch / HEAD:** `feature/hostinger-production-readiness` / `686f025220e8a25d0539b071920762004ee620c1`

**Production project:** `hdxjlkhhvjdyrhmquvho`

**Production changes:** none

---

## 1. Executive decision

**Stage 18 is not safe to apply to Production as currently written.**

The decisive finding is reproducible, not hypothetical:

1. The real `0000`-`0006` catalog applies and commits.
2. The new Stage 18 function-ACL gate then detects effective PUBLIC `EXECUTE` on two real functions.
3. Because verification occurs after commit, the runner exits non-zero but leaves seven journal rows and the unsafe ACL state committed.
4. `--status` reports the same committed state as green because it skips final verification.
5. A subsequent `--apply` reports "before a confirmed commit" even though no migration is pending and nothing was applied in that run.

This was reproduced on an isolated loopback PostgreSQL 17.12 cluster:

```text
migration failed: post-commit verification failed after migration commit;
operator reconciliation required; Public EXECUTE is effective on 2 dhoip function(s).;
journal_rows_after_failure=7
```

The two functions are:

- `dhoip.prevent_final_consultation_change()` from `0002`
- `dhoip.enforce_system_admin_permission_separation()` from `0006`

The root cause is that `0001` attempts to remove PUBLIC function execution with **per-schema** `ALTER DEFAULT PRIVILEGES`. PostgreSQL 17 documents that a per-schema revoke cannot remove the built-in/global PUBLIC `EXECUTE` grant. The Stage 18 audit also misreads a missing global default-ACL row as safe.

**Decision:** Stage 20 must be a local, fail-closed remediation stage. Production remains **NO-GO** until the fixes in this report are implemented, reviewed, and proven against the real catalog.

---

## 2. Scope and exclusions

### In scope

- Migration catalog `0000`-`0006`, runner, journal, hashing, locking, retry, and rollback behavior.
- Owner graph, migration role, Supabase bootstrap exception.
- Provisioning roles and the complete issuer/provisioner workflow.
- Function ACLs, default ACLs, pgcrypto, RLS, and role separation.
- Connection selection, Supabase pooler behavior, TLS, and `postgres.js` behavior.
- Drizzle execution paths and bypass risk.
- Official PostgreSQL 17, Supabase, Drizzle, and `postgres.js` documentation.
- A safe existing disposable PostgreSQL 17.12 cluster for verification.

### Exclusions

- No Production connection, SQL, role/grant, migration, credential, identity, Clerk, Hostinger, or deployment change.
- No migration or source implementation in Stage 19.
- No Stage 20 changes are made by this report.
- Application UI, unrelated frontend behavior, and full application penetration testing are outside this stage.

### Evidence labels

- `[SRC]` verified directly in repository source.
- `[TEST]` reproduced by an executed test or command.
- `[PROD-HISTORICAL]` prior Production evidence, not freshly observed.
- `[DISPOSABLE]` observed on the isolated disposable PostgreSQL 17.12 cluster.
- `[OFFICIAL-DOC]` established by official documentation.
- `[INFERENCE]` reasoned conclusion.
- `[UNVERIFIED]` not established.
- `[DECISION]` recommended decision.
- `[OWNER-APPROVAL-REQUIRED]` requires explicit owner approval.

---

## 3. Repository, branch, HEAD, and initial worktree

Initial state before investigation:

- Root: `C:\Projects\DHOIP-V1.0-Worktree`
- Branch: `feature/hostinger-production-readiness`
- HEAD: `686f025220e8a25d0539b071920762004ee620c1`
- Status entries: **122**
- Modified: **37**
- Untracked: **85**
- Deleted: **0**
- `git diff --check`: **PASS**

No existing modification or untracked file was removed, reset, stashed, or overwritten.

---

## 4. ECC activation and reviewer evidence

ECC is active through `.opencode/opencode.json` and the ECC plugin.

- ECC version: **2.2.3**
- ECC source commit: `4adeee6732a12d1540f49a4d50a38ce8c97f9a53`
- Install schema: `ecc.install.v1`
- Installed: `2026-11-27T08:43:43.832Z`
- Profile: `full`
- Hook consent: `enabled`
- Installed surface observed: 19 agent files, 327 skill directories, 105 command files

Reviewers invoked independently for this investigation:

- `database-reviewer` - available; invoked
- `security-reviewer` - available; invoked
- `architect` - available; invoked

The Stage 18 closeout reviews were not treated as Stage 19 evidence. Stage 19 requested fresh independent review of the actual repository and the preliminary findings. Reviewer conclusions are separated from this author's analysis in Section 27.

---

## 5. Activated architecture, database, and security skills

Read and/or activated:

- `postgres-patterns` (activated through the skill loader; read in full)
- `database-migrations` (activated through the skill loader; read in full)
- `production-audit` (activated through the skill loader; read in full)
- `security-review` (loaded by project configuration and read in full)
- `backend-patterns` (loaded by project configuration)
- `architecture-decision-records` (read; used as the structure for Stage 20 decisions)

No unavailable skill was represented as active.

---

## 6. Documents inspected

Primary reports:

- `docs/production-admin/STAGE-8-COMBINED-MIGRATION-SECURITY-REPORT.md`
- `docs/production-admin/STAGE-13-TARGETED-BLOCKER-RESOLUTION-AND-MIGRATION-INTEGRITY-REPORT.md`
- `docs/production-admin/STAGE-14-AUTONOMOUS-REMEDIATION-AND-READINESS-REPORT.md`
- `docs/production-admin/STAGE-15-SUPABASE-ROLE-MODEL-AND-MIGRATION-READINESS-REPORT.md`
- `docs/production-admin/STAGE-16-PROVISIONING-ROLE-REQUIREMENTS-AND-SQL-PLAN.md`
- `docs/production-admin/STAGE-17-MIGRATION-CONNECTION-TRUST-BOUNDARY-REMEDIATION-REPORT.md`
- `docs/production-admin/STAGE-18-OFFICIAL-DOCUMENTATION-GROUNDED-TRUST-REMEDIATION-REPORT.md`

Supporting documentation:

- `database/README.md`
- `database/LOCAL_TESTING.md`
- `docs/03-delivery/SUPABASE_MIGRATION_RUNBOOK.md`
- `docs/03-delivery/SUPABASE_PRODUCTION_SETUP_RUNBOOK.md`
- `docs/03-delivery/SECOND_PRODUCTION_ADMIN_PROVISIONING_RUNBOOK.md`
- `docs/03-delivery/SUPABASE_ROLE_AND_SECURITY_VALIDATION.md`
- `docs/03-delivery/MANAGED_DATABASE_AND_VERCEL_READINESS.md`
- `docs/03-delivery/HOSTINGER_PRODUCTION_DEPLOYMENT.md`
- `database/12-second-admin-provisioning/README.md`
- `database/12-second-admin-provisioning/00-provisioning-roles.sql`
- `database/12-second-admin-provisioning/01-verification.sql`
- `database/01-roles-and-privileges/01-bootstrap-roles.sql`
- `database/02-schemas-and-extensions/01-schemas.sql`
- `database/drizzle-migrations/0001_foundation_security.sql`
- `docs/02-architecture/P0_A_IMPLEMENTATION_PLAN.md`
- `docs/02-architecture/PRODUCTION_FOUNDATION_P0.md`

---

## 7. Source files inspected

Migration and runner:

- `drizzle/0000_foundation.sql` through `drizzle/0006_system_admin_permission_separation.sql`
- `drizzle/meta/_journal.json`
- `drizzle/meta/0000_snapshot.json` through `0005_snapshot.json` (0006 snapshot absent)
- `scripts/db/migrate.mjs`
- `scripts/db/migration-policy.mjs`
- `scripts/db/migration-integrity.mjs`
- `scripts/db/migration-owner-graph.mjs`
- `scripts/db/database-connection-policy.mjs`
- `scripts/db/function-acl-policy.mjs`
- `scripts/db/approved-migrations.json`
- `drizzle.config.ts`
- `package.json`
- `.github/workflows/ci.yml`

Provisioning:

- `scripts/provisioning/issuance-core.mjs`
- `scripts/provisioning/provisioning-core.mjs`
- `scripts/provisioning/role-preflight.mjs`
- `scripts/provisioning/token-file.mjs`
- `scripts/provisioning/issue-second-admin-receipt.mjs`
- `scripts/provisioning/provision-second-admin.mjs`

Application and environment:

- `src/server/db/client.ts`
- `src/server/db/connection-options.ts`
- `src/server/db/transaction.ts`
- `src/server/auth/staff.ts`
- `scripts/production-env-core.mjs`
- `src/proxy.ts` and deployment headers (reviewed as adjacent risks)

Tests:

- `scripts/db/database-connection-policy.test.mjs`
- `scripts/db/function-acl-policy.test.mjs`
- `scripts/db/drizzle-command-policy.test.mjs`
- `scripts/db/migration-policy.test.mjs`
- `scripts/db/migration-integrity.test.mjs`
- `scripts/db/migration-owner-graph.test.mjs`
- `scripts/db/migrate-postcommit.test.mjs`
- `scripts/db/migration-owner-graph.live.test.mjs`
- `scripts/db/migration-concurrency.test.mjs`
- `scripts/provisioning/*.test.mjs`

---

## 8. Architecture and dependency map

```text
Clerk (browser/session)
        |
        v
Next.js server: verified Clerk subject
        |
        v
DATABASE_URL as dhoip_app
        |
        +-- transaction: SET LOCAL ROLE authenticated
        |     + request.jwt.claim.sub
        |     + request.dhoip.* scope flags
        |     + RLS policies
        |     + dhoip.staff_write(text,text) for controlled staff writes
        |
        +-- direct SELECT paths under authenticated / RLS

Migration operator
        |
        v
MIGRATION_DATABASE_URL as dhoip_migrator
        |
        +-- session identity + session-continuity probe
        +-- owner graph preflight
        +-- session advisory lock
        +-- SET ROLE dhoip_owner
        +-- apply one pending batch
        +-- journal and final verification

Second-administrator provisioning
        |
        +-- dhoip_provisioning_issuer -> issue/void SECURITY DEFINER functions
        |
        +-- dhoip_provisioner -> provision/status SECURITY DEFINER functions
        |
        +-- one-time receipt token file outside the database
        |
        +-- controlled employee and system_admin role creation

Supabase platform
        +-- postgres: non-superuser traffic director; CREATEROLE/BYPASSRLS in Production
        +-- supabase_admin: platform superuser/bootstrap grantor
        +-- authenticator: PostgREST JWT role-switch identity, not a migration/provisioning identity
        +-- anon/authenticated/service_role: API-facing roles
```

The load-bearing application trust boundary is `dhoip_owner` plus the reviewed `SECURITY DEFINER` functions. Any role that can `SET ROLE dhoip_owner` or bypass RLS can bypass application controls.

---

## 9. Migration 0005 membership contradiction analysis

### 9.1 Exact source behavior

`drizzle/0005_second_admin_provisioning.sql:1839-1857` checks:

- `dhoip_provisioning_issuer`/`dhoip_provisioner` LOGIN, NOINHERIT, NOBYPASSRLS, NOSUPERUSER, NOCREATEDB, NOCREATEROLE;
- **outgoing** membership count for the two roles is zero;
- no `rolreplication` check;
- no incoming membership rows, grantors, ADMIN, INHERIT, or SET options are inspected.

The SQL error text says "Provisioning roles must have no role memberships", but the query direction is only `member.rolname IN (...)`. It does not detect the provisioning role being the **granted role**.

Stage 18 `scripts/provisioning/role-preflight.mjs:5-67` and `scripts/provisioning/provisioning-core.mjs:63-113` check:

- all role attributes, including `rolreplication`;
- outgoing memberships are zero;
- incoming memberships are split into exactly one permitted Supabase bootstrap row and unexpected rows;
- no `SET`/`USAGE` on `dhoip_owner`;
- `dhoip_owner` exists.

The shared exact bootstrap predicate is `scripts/db/migration-owner-graph.mjs:15-24` / `:114-116`.

### 9.2 Truth table

`P` = pass, `F` = fail, `N/A` = not checked.

| State | 0005 outcome | Stage 18 preflight | Intended policy |
|---|---:|---:|---|
| No incoming and no outgoing membership | P | P | P |
| Exact `postgres -> issuer/provisioner`, grantor `supabase_admin`, ADMIN=true, INHERIT=false, SET=false | P (ignores incoming) | P | P |
| Unexpected incoming member (for example `stage19_intruder`) | **P** | F | F |
| Any outgoing membership | F | F | F |
| Incoming member with ADMIN=true but not the exact bootstrap row | **P** | F | F |
| Exact bootstrap row plus an outgoing membership | F (outgoing) | F | F |
| Incoming member with INHERIT=true | **P** | F | F |
| Incoming member with SET=true | **P** | F | F |
| Incoming exact bootstrap shape but a different grantor | **P** | F | F |
| Duplicate/ambiguous exact bootstrap rows | P (ignores incoming) | F (more than one exact) | F |
| `rolreplication=true` | **P** | F | F |
| Role missing or wrong LOGIN/INHERIT/BYPASSRLS/SUPERUSER/CREATEDB/CREATEROLE | F | F | F |
| Exact bootstrap incoming plus no outgoing and correct attributes | P | P | P |

A PostgreSQL primary key makes an exact duplicated membership row with the same member and granted role unlikely, but the policy is still ambiguous by design and the preflight rejects more than one exact row.

### 9.3 Direct answers

1. **Does 0005 require zero memberships in total?** No. It requires zero **outgoing** memberships for the two roles.
2. **Does it distinguish incoming from outgoing?** No. It queries only `member.rolname`; it never queries `granted.rolname`.
3. **Does it inspect grantors?** No.
4. **Does it inspect ADMIN, INHERIT, SET?** No.
5. **Does it allow a Supabase platform-managed membership?** It does not inspect incoming memberships at all, so any incoming row is silently allowed.
6. **Does Stage 18's preflight allow a state 0005 rejects?** For the exact bootstrap row, no: 0005 ignores it and preflight allows it. For an exact row plus a correct app state, both pass. For outgoing rows, both reject.
7. **Can preflight pass while 0005 fails?** Yes, but not on this membership rule alone. The preflight does not verify `extensions` USAGE, pgcrypto/HMAC, PGP, the 0005 DDL, or its function-grant checks. It can pass, then 0005 can fail on those prerequisites.
8. **Can 0005 pass while the preflight rejects?** Yes: unexpected incoming membership, duplicate exact incoming row, or `rolreplication=true`. `[SRC]` and `[DISPOSABLE]` confirmation below.
9. **Is exact bootstrap behavior established by official documentation, Production evidence, or synthetic tests?** It is documented by the Supabase KB and corroborated by `[PROD-HISTORICAL]` Stage 15/16 evidence. The local disposable run used a synthetic unexpected incoming row, not the exact `supabase_admin` bootstrap row.
10. **Smallest correct reconciliation:** amend `0005` before first Production apply to enforce the exact bootstrap exception, `rolreplication=false`, and incoming membership policy, or add an equivalent pre-apply/postcondition gate and accept the weaker split. Amending 0005 is the defensible choice because 0005 is the migration that grants the dangerous function EXECUTE privileges and has not been applied to Production.

**Hard gate for this decision:** the "0005 is unapplied" premise is `[PROD-HISTORICAL]`, not a fresh Production observation. Before Stage 20 edits `0005`, an authorized read-only Production journal check must confirm that its canonical hash is absent and that the journal is still `0000`-`0004`. If `0005` or `0006` is already present, do not edit `0005`; use a forward role-precondition migration and explicitly document the weaker split.

### 9.4 Disposable confirmation

On the isolated loopback PostgreSQL 17.12 cluster:

- `0005` outgoing membership count: `0`.
- Stage 18 unexpected incoming query: `1`.
- Row: `stage19_intruder -> dhoip_provisioning_issuer`, grantor `postgres`, ADMIN=false, INHERIT=false, SET=true, created inside a rolled-back transaction.

This proves `0005` accepts a state the preflight rejects.

### 9.5 Recommended correction

`[OWNER-APPROVAL-REQUIRED]` Amend `0005` to add:

```sql
-- add rolreplication to both attribute SELECTs and rejection conditions
SELECT rolcanlogin, rolinherit, rolbypassrls, rolsuper,
       rolcreatedb, rolcreaterole, rolreplication
  INTO v_role
FROM pg_roles
WHERE rolname = 'dhoip_provisioning_issuer';

-- reject every incoming membership except at most one exact bootstrap row
SELECT count(*) INTO v_count
FROM pg_auth_members m
JOIN pg_roles member ON member.oid = m.member
JOIN pg_roles granted ON granted.oid = m.roleid
JOIN pg_roles grantor ON grantor.oid = m.grantor
WHERE granted.rolname IN ('dhoip_provisioning_issuer', 'dhoip_provisioner')
  AND NOT (
    member.rolname = 'postgres'
    AND grantor.rolname = 'supabase_admin'
    AND m.admin_option = true
    AND m.inherit_option = false
    AND m.set_option = false
  );

IF v_count <> 0 THEN
  RAISE EXCEPTION USING errcode = '55000',
    message = 'Provisioning roles have unexpected incoming memberships.';
END IF;
```

Add the same `rolreplication` and incoming expectations to
`database/12-second-admin-provisioning/01-verification.sql`, and add `NOREPLICATION` to
`database/12-second-admin-provisioning/00-provisioning-roles.sql`.

The predicate above rejects every non-exact incoming row. PostgreSQL's unique membership key
`(roleid, member, grantor)` makes two identical exact rows impossible; if the implementation wants
literal parity with the preflight's `>1` check, add a separate exact-row count. The practical policy
is already covered by the different-grantor/different-member rows.

Alternative only if `0005` cannot be changed: a new postcondition migration plus mandatory preflight. This is weaker because it does not prevent a direct 0005-only path.

---

## 10. PostgreSQL and Supabase role trust model

### 10.1 Verified and historical facts

`[PROD-HISTORICAL]` Stage 15/16 recorded PostgreSQL 17.12, `postgres` as a non-superuser with LOGIN, INHERIT, CREATEROLE, CREATEDB, REPLICATION, BYPASSRLS, and these exact membership rows:

| Member | Granted role | Grantor | ADMIN | INHERIT | SET |
|---|---|---|---:|---:|---:|
| `dhoip_migrator` | `dhoip_owner` | `postgres` | false | false | true |
| `postgres` | `dhoip_owner` | `supabase_admin` | true | false | false |
| `postgres` | `dhoip_migrator` | `supabase_admin` | true | false | false |

`[PROD-HISTORICAL]` The provisioning roles were absent in the earlier Production read-only inspection.

These are not fresh Production observations in Stage 19.

### 10.2 Membership semantics

`[OFFICIAL-DOC]` PostgreSQL 17 `GRANT` and Role Membership establish:

- `ADMIN` permits granting/revoking the role; it does not itself grant the role's privileges.
- `INHERIT` controls automatic use of the granted role's privileges.
- `SET` controls `SET ROLE`; a chain of `SET TRUE` grants is required.
- Omitting `SET` on a new grant defaults it to true; omitting `INHERIT` defaults to the member's inheritance attribute.
- A role can be an indirect member and can `SET ROLE` through the chain only when every relevant grant has `SET TRUE`.
- `pg_has_role(user, role, 'MEMBER'|'USAGE'|'SET')` separates direct/indirect membership, immediate privilege use, and `SET ROLE` capability.
- `SET ROLE` changes `current_user`, while `session_user` remains the authenticated login.

`[OFFICIAL-DOC]` The Supabase KB confirms that PostgreSQL 16+ creator-ADMIN bootstrap behavior records `supabase_admin` as grantor and normally sets `INHERIT` and `SET` off. It also explains that `postgres` cannot revoke the platform-granted ADMIN membership.

`[DECISION]` The exact Stage 15 shape remains the only accepted platform bootstrap shape. `postgres` is a trusted platform administrator, not an application isolation boundary. The code may detect catalog deviations but cannot sandbox a trusted `BYPASSRLS`/`CREATEROLE` platform administrator.

### 10.3 Identity separation

- `authenticator` is PostgREST's JWT role-switch identity. It is not a migration identity and not a dedicated provisioning identity.
- `dhoip_migrator` is the only accepted migration login and must be direct/session.
- `dhoip_owner` is NOLOGIN and is reached only through a validated `SET ROLE`.
- `dhoip_provisioning_issuer` and `dhoip_provisioner` are dedicated LOGIN roles with no table access and only their specific function grants after 0005.
- `dhoip_app` is the runtime base role; it enters `authenticated` transaction-locally.
- `postgres` and `supabase_admin` remain platform trust principals.

---

## 11. Connection and session-continuity analysis

### 11.1 What Stage 18 implemented

`[SRC]` `scripts/db/database-connection-policy.mjs` rejects:

- malformed/non-PostgreSQL URLs;
- port `6543`, `pgbouncer=true|1`, `pool_mode=transaction`, `supavisor_pool_mode=transaction`;
- `host`, `hostaddr`, and `port` query overrides;
- duplicate `sslmode`;
- non-loopback migration URLs without `verify-ca` or `verify-full`.

`[SRC]` `scripts/db/migrate.mjs:211-257` performs a random-key session probe: acquire a session advisory lock, set a session GUC, run a transaction, then require the same backend PID, the same GUC, and the same held lock.

`[SRC]` Provisioning CLIs use `assertDirectSessionDatabaseUrl`, `assertDirectDatabasePrincipal`, and a role preflight, but do not perform the migration session-continuity probe. Their operations are single transactions; the provisioning role is an exact dedicated login.

### 11.2 What the probe proves and does not prove

It proves, for that connection and observation window:

- the pooler or endpoint did not move the client to a different backend across one transaction;
- session state set outside the transaction survived;
- a session-level advisory lock remained visible.

It does not prove:

- that a pooler will never switch backends later;
- that an unusual pooler preserving PID/GUC/locks is safe under all future statements;
- that the provisioning path is direct/session;
- that TLS is server-authenticated when `sslmode=require` is used.

`[DECISION]` Keep the probe and URL policy. Add a provisioning equivalent or explicitly document the single-transaction assumption. The probe is a strong fail-closed detector, not a mathematical proof.

### 11.3 `postgres.js` behavior

`[SRC]` The repository uses `postgres` **4.1.1**, confirmed from the installed package and `package-lock.json`.

`[OFFICIAL-DOC]` The Postgres.js README states:

- `require`, `prefer`, and `allow` encrypt without checking the certificate;
- `verify-full` checks the certificate against system authorities;
- `?sslrootcert=` in the connection string supplies a CA and can imply `verify-full`;
- `ssl` options are supported directly.

`[SRC]` Inspecting `node_modules/postgres/src/index.js` confirms it honors query `host`, `port`, `sslrootcert`, and last-value-wins URL query keys. Stage 18 now rejects those override forms for migration URLs. `PGPORT`/`PGHOST` environment fallback is still outside the URL policy; the migration probe mitigates it, provisioning does not.

### 11.4 TLS policy mismatch

`[SRC]` Migration and provisioning now require `verify-ca`/`verify-full` for non-loopback. `[SRC]` `scripts/production-env-core.mjs:9` still accepts `sslmode=require` for the runtime `DATABASE_URL`. This is encryption without server authentication. It is a separate runtime risk and should not be conflated with the migration fix.

---

## 12. Function ACL and default ACL analysis

### 12.1 Existing function exposure

`[SRC]` `0002_optimal_human_robot.sql:419-434` creates `dhoip.prevent_final_consultation_change()` and never revokes PUBLIC EXECUTE.

`[SRC]` `0006_system_admin_permission_separation.sql:4-34` creates `dhoip.enforce_system_admin_permission_separation()`, sets owner, creates the trigger, and never revokes PUBLIC EXECUTE.

`[SRC]` `0005` creates its 18 functions and explicitly revokes PUBLIC from all of them at `0005:1770-1787`.

`[DISPOSABLE]` After applying the real `0000`-`0006` catalog, the catalog contained exactly two effective PUBLIC `EXECUTE` functions:

```text
dhoip.enforce_system_admin_permission_separation()  proacl = NULL
dhoip.prevent_final_consultation_change()           proacl = NULL
```

### 12.2 Why the default ACL did not protect them

`[OFFICIAL-DOC]` PostgreSQL 17 `ALTER DEFAULT PRIVILEGES` states that per-schema default privileges are added to the global defaults and cannot remove a privilege granted globally. The documented example explicitly says `ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC` has no effect unless it is undoing a matching per-schema grant.

`[SRC]` `0001_foundation_security.sql:65-76` uses only per-schema `REVOKE EXECUTE ON FUNCTIONS` for `dhoip` and `drizzle`.

`[DISPOSABLE]` A clean test schema with a `dhoip_owner`-equivalent owner produced:

- `proacl = NULL` for a newly created function;
- effective PUBLIC EXECUTE count = 1;
- Stage 18 `pg_default_acl` query = 0;
- after a **global** `ALTER DEFAULT PRIVILEGES ... REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC`, effective public default = 0 and a newly created function had a non-null owner-only ACL.

### 12.3 Stage 18 audit false negative

`[SRC]` `scripts/db/function-acl-policy.mjs:14-24` counts only rows that exist in `pg_default_acl` and grant PUBLIC EXECUTE.

If no global `pg_default_acl` row exists, the subquery returns zero rows, so `public_default_execute = 0` and the audit passes. The safe and unsafe states are indistinguishable by that query. The audit also does not require a positive global revoke row, does not assert the function-grant matrix, and does not scan `drizzle` or other schemas.

`[DISPOSABLE]` In the real full catalog:

- Stage 18 `public_function_execute` = **2**
- Stage 18 `public_default_execute` = **0**
- Corrected effective-future-default count = **1**
- The runner therefore failed its own gate after commit.

### 12.4 Consequence

The Stage 18 closeout statement "no HIGH findings" and "function ACL/default ACL verification is part of the gate" is not supportable for the real catalog. The gate detects the two existing public functions but cannot certify the default baseline.

---

## 13. pgcrypto and extension-schema analysis

`[SRC]` `0005:227-303` defines wrappers:

- `dhoip.hmac_sha256(bytea,text)` resolves `extensions.hmac(bytea,bytea,text)`, then `public.hmac(...)`.
- `dhoip.pgp_encrypt(text,text)` resolves `extensions.pgp_sym_encrypt(text,text)`, then `public.pgp_sym_encrypt(...)`.
- `dhoip.pgp_decrypt(text,text)` resolves `extensions.pgp_sym_decrypt(bytea,text)`, then `public.pgp_sym_decrypt(...)`.

`[OFFICIAL-DOC]` PostgreSQL 17 pgcrypto defines those signatures and notes that pgcrypto is a trusted extension and requires OpenSSL.

`[SRC]` The migration's own final block executes an HMAC probe at `0005:1837`; it does not test PGP.

`[DISPOSABLE]` On the loopback PostgreSQL 17.12 cluster, with pgcrypto installed in `extensions`, `0005` applied and its HMAC self-check passed. PGP was **not executed** in this investigation.

Risks:

- `public` fallback could resolve a shadow function if `public` is writable.
- `dhoip_owner` needs `USAGE` on the extension schema and `EXECUTE` on the exact extension overloads.
- The Stage 18 function audit does not inspect extension functions.
- A successful HMAC probe is not proof of PGP availability.

`[DECISION]` Stage 20 must add an owner-only HMAC and PGP round-trip test with disposable data, and must either eliminate the `public` fallback or prove `public` cannot be used for shadowing.

---

## 14. Complete migration and rollback analysis

### 14.1 Catalog and journal

`[SRC]` `drizzle/meta/_journal.json` has seven entries `0000`-`0006` with stable `when` values.

`[SRC]` `scripts/db/approved-migrations.json` pins canonical SHA-256 values for all seven migrations.

`[SRC]` `drizzle/meta/` contains snapshots for `0000`-`0005` only; `0006_snapshot.json` is absent.

`[SRC]` `scripts/db/migrate.mjs`:

- verifies the exact journal prefix and timestamps;
- rejects changed/unknown migrations;
- checks review markers and static forbidden SQL;
- acquires the advisory lock before the journal snapshot;
- rechecks the owner graph under the lock;
- re-locks the journal inside the apply transaction and rejects a changed snapshot;
- applies all pending migrations and journal rows in one transaction;
- **commits before final verification**;
- reports post-commit failure separately from uncertain commit.

### 14.2 Real-catalog disposable result

`[DISPOSABLE]` On an isolated loopback PostgreSQL 17.12 cluster with the exact required roles and pgcrypto in `extensions`, `--apply` on a new database:

- applied the seven migrations;
- inserted seven journal rows;
- then failed with:

```text
migration failed: post-commit verification failed after migration commit;
operator reconciliation required; Public EXECUTE is effective on 2 dhoip function(s).;
journal_rows_after_failure=7
```

`[DISPOSABLE]` `--status` then reported:

```text
database=stage19_full; applied=7; pending=0; application_tables=23; legacy_tables=0
```

and exited **0**, despite the committed ACL violation.

`[DISPOSABLE]` A second `--apply` reported:

```text
migration failed before a confirmed commit; ... Public EXECUTE ...; journal_rows_after_failure=7
```

even though no migration was pending or applied in that run. That label is wrong; the state is a committed pre-existing verification failure, not an uncertain commit.

`[DISPOSABLE]` After manually applying the two explicit function revokes and the global default revoke in the disposable database, `--apply` with zero pending returned `migration ok`, proving the ACL gate was the blocker.

### 14.3 Rollback semantics

- A failure before commit rolls back the apply transaction.
- A failure after commit does not roll back. That is the current fail-open path for security postconditions.
- Schema creation is outside the apply transaction; a pre-transaction failure can leave empty schemas.
- 0005/0006 are not idempotent.
- There is no down migration; recovery is backup/PITR or a reviewed forward fix.
- The `0006` trigger complicates restoring clinical permissions without a forward fix.

`[DECISION]` Stage 20 must move security postconditions inside the apply transaction and add `--status`/`--verify` parity. The post-commit path may remain only for genuinely unknown commit acknowledgement.

---

## 15. Provisioning and identity security analysis

### 15.1 Workflow

1. `issue-second-admin-receipt.mjs`:
   - validates issuer environment and live Clerk binding;
   - verifies target Clerk user;
   - connects as `dhoip_provisioning_issuer`;
   - calls `dhoip.issue_system_admin_receipt(payload, mac)`;
   - writes the one-time token to a protected file.
2. `provision-second-admin.mjs`:
   - reads the token file and hashes it locally;
   - connects as `dhoip_provisioner`;
   - reads `dhoip.provisioning_receipt_status(hash)` with a read-only preflight;
   - calls `dhoip.provision_system_admin(hash)` inside a transaction.
3. `0005` functions:
   - verify HMAC attestation or receipt hash;
   - enforce expiry, nonce, deployment/clerk/database binding;
   - use `FOR UPDATE` for receipt state;
   - prevent replay with consumed/voided/expired state and a nonce table;
   - encrypt PII with the database-only PII key;
   - create the employee and `system_admin` role;
   - append audit events and redact receipt PII.

### 15.2 What is sound

- Direct identity is now required by the Stage 18 CLIs; `authenticator` is rejected.
- Role preflight checks attributes, outgoing membership, unexpected incoming membership, exact bootstrap allowance, and owner SET/USAGE.
- Receipt consumption is transactional and single-use.
- The one-time token file uses exclusive creation and ACL hardening.
- `provision --preflight` is read-only except for catalog checks and the status function.
- `issue --preflight` does not connect to the database, so it cannot prove the issuer role state.

### 15.3 Remaining defects

- `0005` does not enforce the same role state as the CLI (Section 9).
- `database/12-second-admin-provisioning/00-provisioning-roles.sql` is idempotent, does not include `NOREPLICATION`, and silently accepts pre-existing wrong roles. New roles default to `NOREPLICATION`; the material defect is that the script does not assert the resulting state and does not fail closed when a role already exists with the wrong attributes.
- `database/12-second-admin-provisioning/01-verification.sql` omits `rolreplication`, incoming memberships, and the full positive/negative function matrix.
- The issuer `--preflight` does not exercise the DB role/connection policy.
- The one-time token file is not removed after successful provisioning.
- Issuance can commit a receipt before token publication; if publication and void both fail, the receipt can remain issued with no usable token.
- PGP is not tested by 0005.
- The exact bootstrap row is not currently creatable by `postgres` with `supabase_admin` grantor; platform authority limitations are documented.

---

## 16. Drizzle execution-path analysis

`[SRC]` `drizzle.config.ts` fails when any argv token is `migrate` or `push`.

`[TEST]` Option-before-command forms and command-first forms are covered by `scripts/db/drizzle-command-policy.test.mjs`.

Remaining gaps:

- The guard is an operational guardrail, not a database privilege boundary.
- `studio`, `up`, alternate config files, and programmatic invocation are not covered.
- `generate --name migrate` can false-positive.
- A copy of the config outside the repository can bypass it.
- The real boundary is the database role: `dhoip_migrator` has no migration authority without the owner SET membership and the runner must be the only holder of that window.

`[DECISION]` Keep the guard, document it as defense-in-depth, and do not use it as proof that schema changes cannot be applied outside the runner. The role/owner-window design must remain the boundary.

---

## 17. Official online research

| Question | Source | Applicable section | Conclusion |
|---|---|---|---|
| How do role ADMIN/INHERIT/SET work? | PostgreSQL 17 Role Membership: https://www.postgresql.org/docs/17/role-membership.html | 21.3 | ADMIN is delegation, INHERIT is automatic privilege use, SET is `SET ROLE`; all three are independent. |
| What are the defaults for new memberships? | PostgreSQL 17 GRANT: https://www.postgresql.org/docs/17/sql-grant.html | GRANT on Roles | SET defaults true; INHERIT defaults to member attribute; exact bootstrap must be explicit. |
| How does `SET ROLE` resolve? | PostgreSQL 17 SET ROLE: https://www.postgresql.org/docs/17/sql-set-role.html | Description/Notes | A chain of SET=true grants is required; `session_user` and `current_user` differ after SET ROLE. |
| How do `pg_has_role` MEMBER/USAGE/SET differ? | PostgreSQL 17 System Information Functions: https://www.postgresql.org/docs/17/functions-info.html | 9.27.2 | MEMBER is membership, USAGE is immediate privilege use, SET is role switching. |
| What are default function privileges? | PostgreSQL 17 Privileges: https://www.postgresql.org/docs/17/ddl-priv.html | 5.8 | EXECUTE for functions is granted to PUBLIC by default; owner can revoke. |
| Can a per-schema default revoke remove global PUBLIC EXECUTE? | PostgreSQL 17 ALTER DEFAULT PRIVILEGES: https://www.postgresql.org/docs/17/sql-alterdefaultprivileges.html | Description/Examples | No. Per-schema defaults add to global defaults and cannot remove a global privilege. |
| How are null ACLs expanded? | PostgreSQL 17 System Information Functions: https://www.postgresql.org/docs/17/functions-info.html | 9.27.2 | `acldefault` gives the effective default; PUBLIC is grantee `0` in `aclexplode`. |
| How do session advisory locks behave? | PostgreSQL 17 Explicit Locking: https://www.postgresql.org/docs/17/explicit-locking.html | 13.3.5 | Session-level locks survive transaction end and are released at session end or explicit unlock. |
| What pgcrypto signatures exist? | PostgreSQL 17 pgcrypto: https://www.postgresql.org/docs/17/pgcrypto.html | F.26 | `hmac(bytea,bytea,text)`, `pgp_sym_encrypt(text,text)`, `pgp_sym_decrypt(bytea,text)` are the required overloads. |
| What are Supabase connection modes? | Supabase Connect: https://supabase.com/docs/guides/database/connecting-to-postgres | Connection method, endpoints, transaction limitations | Direct/session supports session state; transaction mode loses session state and is unsuitable for migrations. |
| What ports identify Supabase modes? | Supabase pooling: https://supabase.com/docs/guides/database/connecting-to-postgres/pooling-and-limits | Connection limits/endpoints | Shared session is 5432; shared transaction is 6543; dedicated transaction is also 6543. |
| What is `authenticator`? | Supabase Postgres Roles: https://supabase.com/docs/guides/database/postgres/roles | Supabase roles | PostgREST JWT role-switch identity, not a migration/provisioning role. |
| What is the platform bootstrap membership? | Supabase KB: https://supabase.com/kb/troubleshooting/cant-revoke-a-role-membership-granted-by-supabase_admin-d08922 | Overview/Diagnose | PostgreSQL 16+ creator-ADMIN membership, `supabase_admin` grantor, INHERIT/SET off; postgres cannot revoke it. |
| What does Drizzle migrate do? | Drizzle migrate: https://orm.drizzle.team/docs/drizzle-kit-migrate | How it works | Reads migration files, fetches history, applies unapplied migrations, writes `drizzle.__drizzle_migrations`; no custom owner/session gate. |
| What does Drizzle push do? | Drizzle push: https://orm.drizzle.team/docs/drizzle-kit-push | How it works | Introspects and applies schema diffs directly; unsuitable for the approved migration boundary. |
| How does Postgres.js handle TLS and URL options? | Postgres.js README: https://github.com/porsager/postgres | Connection/SSL/Connection details | `require` encrypts without verification; `verify-full` verifies; URL query overrides and `sslrootcert` are honored. |

The documentation pages displayed the PostgreSQL 17.12 documentation set. Drizzle and Supabase pages are current at investigation time; their behavior is not version-pinned in this repository.

---

## 18. Disposable database availability and verification

A usable existing disposable cluster was found at:

- `C:\Users\USER\AppData\Local\Temp\opencode\dhoip-pg17\data`
- PostgreSQL **17.12**
- loopback only, configured port **55432**
- not a Windows service
- not Production, staging, Hostinger, or Clerk-connected
- no Production credential used

The cluster was started only for this investigation with a temporary loopback trust `pg_hba.conf` outside the repository. It was stopped afterward. Test databases and test roles created for the probes were dropped. The temporary probe files were removed. No Production credential was read, used, or printed.

### Executed disposable evidence

| Test | Result |
|---|---|
| Full real `0000`-`0006` apply on a new DB | **Post-commit failure**; 7 journal rows; 2 effective PUBLIC functions |
| Query public functions | `enforce_system_admin_permission_separation`, `prevent_final_consultation_change` |
| Stage 18 default ACL audit | 0 (false negative) |
| Corrected effective future default | 1 PUBLIC EXECUTE (unsafe) |
| `--status` on committed unsafe state | exit 0; `applied=7; pending=0` |
| `--apply` on zero pending unsafe state | exit 1; mislabeled "before a confirmed commit"; journal 7 |
| Manual global and explicit ACL revokes | public function count 0; effective future default 0 |
| `--apply` after manual ACL fix | `migration ok`; 7 applied |
| 0005 outgoing membership check with unexpected incoming row | 0 (passes) |
| Stage 18 unexpected incoming check | 1 (fails) |
| HMAC self-check during 0005 | passed |
| PGP round trip | **NOT RUN** |

### Not executed

- Production or managed database connection.
- PGP round trip.
- Exact Supabase bootstrap incoming row in the disposable cluster (no `supabase_admin` role was created).
- Transaction-pooler behavior using a real Supavisor/PgBouncer endpoint.
- Application end-to-end tests in this stage.

---

## 19. Confirmed defects

| ID | Severity | Defect | Evidence |
|---|---|---|---|
| S19-01 | **CRITICAL** | Real `0000`-`0006` apply commits then fails the Stage 18 function-ACL gate; unsafe state left committed | `[SRC]` `migrate.mjs:787,801,521-522`; `[DISPOSABLE]` exact run |
| S19-02 | **HIGH** | Stage 18 default-ACL audit returns PASS when no global `pg_default_acl` row exists | `[SRC]` `function-acl-policy.mjs:14-24`; `[DISPOSABLE]` 0 vs corrected 1 |
| S19-03 | **HIGH** | `0002` and `0006` functions have effective PUBLIC EXECUTE | `[SRC]` `0002:419-434`, `0006:4-34`; `[DISPOSABLE]` 2 functions |
| S19-04 | **HIGH** | `0001` per-schema default function revoke does not remove global PUBLIC EXECUTE | `[OFFICIAL-DOC]` ALTER DEFAULT PRIVILEGES; `[DISPOSABLE]` no-op |
| S19-05 | **HIGH** | `--status` skips final verification and exits 0 on unsafe committed state | `[SRC]` `migrate.mjs:731-739`; `[DISPOSABLE]` |
| S19-06 | **HIGH** | `--apply` with complete journal mislabels a verification failure as "before a confirmed commit" | `[SRC]` `migrate.mjs:807-810`; `[DISPOSABLE]` |
| S19-07 | **HIGH** | `0005` checks only outgoing memberships and omits `rolreplication` | `[SRC]` `0005:1839-1857`; `[DISPOSABLE]` |
| S19-08 | **HIGH** | Stage 18 preflight and 0005 can disagree in both directions | `[SRC]` role preflight; `[DISPOSABLE]` |
| S19-09 | **HIGH** | Provisioning role bootstrap omits explicit `NOREPLICATION` and does not fail closed on a pre-existing wrong role; new roles default to `NOREPLICATION`, but the missing assertion is the material defect | `[SRC]` `database/12/00:12-24` |
| S19-10 | **MEDIUM** | Stage 18 ACL gate does not assert the full function-grant matrix or positive default baseline | `[SRC]` `function-acl-policy.mjs`; Stage 18 §7 discloses |
| S19-11 | **MEDIUM** | `0006` separation trigger can fail open if `roles` visibility is removed | `[SRC]` `0006:4-27`; no `NOT FOUND` guard |
| S19-12 | **MEDIUM** | `0006_snapshot.json` is missing; `db:generate` can drift | `[SRC]` `drizzle/meta` |
| S19-13 | **MEDIUM** | Provisioning issuer `--preflight` does not validate the DB role/connection | `[SRC]` `issue-second-admin-receipt.mjs:132-146` |
| S19-14 | **MEDIUM** | Issuance can leave an issued receipt with no usable token if publication and void fail | `[SRC]` `issue-second-admin-receipt.mjs:168-191` |
| S19-15 | **MEDIUM** | Runtime TLS still accepts `sslmode=require` | `[SRC]` `production-env-core.mjs:9,69` |
| S19-16 | **MEDIUM** | Application RLS still trusts client-settable `request.dhoip.*` flags for some direct department writes | `[SRC]` `0002` policies/grants; separate app boundary |

**Exploitability note:** S19-01 is rated CRITICAL as a **control/integrity** defect because a security postcondition fails open after commit. Direct exploitability of the two exposed functions is **LOW** because both are `RETURNS trigger` and PostgreSQL does not permit direct invocation as ordinary functions. No data compromise or privilege escalation is demonstrated. The systemic signal - a future ordinary or `SECURITY DEFINER` function can be created PUBLIC-executable - is the material security concern.

---

## 20. Potential defects requiring further evidence

- `[UNVERIFIED]` Exact current Production Supabase bootstrap membership shape and effective `SET`/`USAGE`.
- `[UNVERIFIED]` Exact Production pgcrypto schema, ownership, and PGP round trip.
- `[UNVERIFIED]` Exact Production journal timestamps/order and current candidate freeze.
- `[UNVERIFIED]` Whether the current Production `MIGRATION_DATABASE_URL` uses `sslmode=require` rather than `verify-full`/`verify-ca`.
- `[UNVERIFIED]` Whether `public` schema `CREATE` is revoked from untrusted roles.
- `[UNVERIFIED]` Backup/PITR and restore readiness.
- `[UNVERIFIED]` Whether a real Supavisor transaction endpoint preserves or loses the probe conditions under provider upgrades.
- `[UNVERIFIED]` Whether any application surface can set `request.dhoip.*` outside the trusted Next.js server.

---

## 21. Existing controls that are correct and must be preserved

- Exclusive `MIGRATION_DATABASE_URL`; no fallback to `DATABASE_URL`/application URLs.
- Direct `dhoip_migrator` session identity and no authenticator/application identity.
- Session-continuity probe and random probe lock.
- Advisory lock before journal read, owner recheck, journal re-lock and snapshot comparison.
- Canonical hash + approval manifest + review marker.
- Exact Stage 15 owner graph and bootstrap exception.
- `SECURITY DEFINER` provisioning functions with pinned `search_path`.
- Receipt lifecycle, nonce, HMAC, PII integrity, and redaction.
- `FORCE RLS` and owner-only provisioning tables.
- Controlled `staff_write` path and direct staff-table revokes.
- Provisioning-direct role preflight.
- Drizzle command guard as defense-in-depth.

These controls should not be weakened while correcting the findings above.

---

## 22. Stage 20 implementation plan

### 22.1 Priorities

#### Must fix before Production readiness

1. Add a forward ACL/default-privilege migration (`0007`) that:
   - globally revokes PUBLIC `EXECUTE` on functions created by `dhoip_owner`;
   - explicitly revokes `prevent_final_consultation_change()` and
     `enforce_system_admin_permission_separation()`;
   - adds a positive audit assertion.
2. Fix the function/default ACL audit to fail when the global effective default still grants PUBLIC EXECUTE.
3. Move security postconditions inside the apply transaction, before commit.
4. Make `--status` verify a complete applied state or add `--verify`; require expected database for status.
5. Amend `0005` to enforce `rolreplication=false` and incoming-membership policy.
6. Harden the provisioning-role bootstrap script with `NOREPLICATION` and fail-closed preflight.
7. Add a real `0000`-`0007` disposable end-to-end test and negative ACL tests.
8. Reconcile snapshots and approval hashes after any migration change.

#### Must fix before running migrations 0005-0006

- The `0007` ACL fix must be in the same ordered catalog, so a fresh apply repairs the two existing functions before the final gate.
- The `0005` role precondition amendment, or an approved equivalent, must be complete.

#### Must fix before creating provisioning roles

- `00-provisioning-roles.sql` must include `NOREPLICATION` and fail closed on pre-existing mismatched roles.
- Role preflight must be aligned with 0005 and `01-verification.sql`.

#### Must fix before provisioning the intended System Administrator

- PGP round trip proof.
- Issuer `--preflight` DB/role validation.
- Receipt/token failure recovery.
- Full function/table/role matrix verification.

#### Should fix before Production deployment

- Runtime TLS `verify-full`/pinned CA.
- Application runtime principal assertion.
- RLS GUC/direct department write trust review.
- Security headers and default-deny route protection.

#### Optional improvements

- Token file removal after apply.
- Windows ACL SID hardening.
- Drizzle `studio`/`up` guard.
- `objsubid` in advisory-lock checks.
- Bounded nonce cleanup.
- Documentation stale test counts and duplicate migration copies.

### 22.2 Finding-to-change register

| Finding | Exact change | Files | Migration SQL? | Local/Production implication | Validation |
|---|---|---|---|---|---|
| S19-01/S19-05/S19-06 | Verify final state inside apply transaction; status verifies complete state; fix zero-pending label | `scripts/db/migrate.mjs`, `scripts/db/migrate-postcommit.test.mjs`, new tests | No | Local code; Production runner behavior | Failure injection rolls back; status exits 1 on unsafe |
| S19-02/S19-03/S19-04 | New `0007` global/default and explicit function revokes; corrected audit with positive baseline | `drizzle/0007_*.sql`, `drizzle/meta/_journal.json`, `drizzle/meta/0006_snapshot.json`, `drizzle/meta/0007_snapshot.json`, `scripts/db/approved-migrations.json`, `scripts/db/function-acl-policy.mjs`, test | **Yes** | New journal entry; candidate re-freeze; Production apply after approval | Real 0000-0007 apply; no PUBLIC execute; negative global default test |
| S19-07/S19-08 | Amend 0005 role checks; update preflight tests/verification | `drizzle/0005_second_admin_provisioning.sql`, `database/12-second-admin-provisioning/01-verification.sql`, `scripts/provisioning/provisioning-core.test.mjs` | **Yes** (0005 hash) | 0005 not yet Production; reapproval required | Incoming unexpected/replication rejected; exact bootstrap accepted |
| S19-09 | Add `NOREPLICATION`, strict preflight output | `database/12-second-admin-provisioning/00-provisioning-roles.sql`, `database/01-roles-and-privileges/01-bootstrap-roles.sql`, docs | No | Role creation is separate approved operation | Catalog preflight |
| S19-10 | Full function matrix and global default row assertions | `scripts/db/function-acl-policy.mjs`, tests, 0007 DO block | **Yes** if in 0007 | Candidate re-freeze | Positive/negative disposable tests |
| S19-11 | Add `IF NOT FOUND OR v_role_key IS NULL THEN RAISE` to 0006 function via 0007 replacement | `drizzle/0007_*.sql` | **Yes** | New forward migration | Trigger denial test |
| S19-12 | Add missing 0006/0007 snapshots and verify `db:generate` no diff | `drizzle/meta/*_snapshot.json` | No | Tooling consistency | `db:generate` no diff |
| S19-13/S19-14 | Issuer preflight DB check; token failure remediation | `scripts/provisioning/issue-second-admin-receipt.mjs`, token/helper tests, runbook | No | Local CLI; Production operator tool | Preflight catches role/URL; no stranded issued receipt |
| S19-15 | Runtime TLS verify/full CA | `scripts/production-env-core.mjs`, `.env.example`, docs | No | Runtime deployment | Env verifier tests |
| S19-16 | Default-deny route/headers and GUC write review | `src/proxy.ts`, `next.config.mjs`, RLS migration indicates separate scope | Maybe separate | Production app security | Security review |

### 22.3 Exact `0007` proposal

`[OWNER-APPROVAL-REQUIRED]` Create
`drizzle/0007_function_acl_and_default_hardening.sql` with the review marker:

```sql
-- DHOIP-REVIEWED-MIGRATION
-- Stage 20: global function default ACL and explicit trigger-function revokes.

ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_owner text;
BEGIN
  SELECT pg_get_userbyid(p.proowner) INTO v_owner
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'dhoip'
    AND p.proname = 'prevent_final_consultation_change';
  IF v_owner IS DISTINCT FROM 'dhoip_owner' THEN
    RAISE EXCEPTION USING errcode = '55000',
      message = 'Ownership must be dhoip_owner before ACL remediation; platform-admin intervention required.';
  END IF;
END;
$$;

ALTER FUNCTION dhoip.prevent_final_consultation_change()
  OWNER TO dhoip_owner;
REVOKE ALL ON FUNCTION dhoip.prevent_final_consultation_change()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION dhoip.enforce_system_admin_permission_separation()
  FROM PUBLIC, anon, authenticated;

ALTER FUNCTION dhoip.prevent_final_consultation_change()
  SET search_path = pg_catalog, dhoip, pg_temp;

CREATE OR REPLACE FUNCTION dhoip.enforce_system_admin_permission_separation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
DECLARE
  v_role_key text;
BEGIN
  SELECT r.key INTO v_role_key FROM dhoip.roles r WHERE r.id = NEW.role_id;
  IF NOT FOUND OR v_role_key IS NULL THEN
    RAISE EXCEPTION USING errcode = '42501',
      message = 'Role visibility is required for the separation guard.';
  END IF;
  IF v_role_key = 'system_admin'
     AND NEW.permission_key NOT IN (
       'employee.manage', 'department.manage', 'department.create',
       'department.admin.all', 'role.manage', 'system.admin'
     ) THEN
    RAISE EXCEPTION USING errcode = '42501',
      message = 'System administrator permissions are limited to administration.';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION dhoip.enforce_system_admin_permission_separation()
  OWNER TO dhoip_owner;
REVOKE ALL ON FUNCTION dhoip.enforce_system_admin_permission_separation()
  FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_count integer;
  v_global_public integer;
BEGIN
  SELECT count(*) INTO v_count
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  CROSS JOIN LATERAL aclexplode(
    coalesce(p.proacl, acldefault('f', p.proowner))
  ) a
  WHERE n.nspname = 'dhoip'
    AND a.grantee = 0
    AND a.privilege_type = 'EXECUTE';
  IF v_count <> 0 THEN
    RAISE EXCEPTION USING errcode = '55000',
      message = 'Public EXECUTE remains on dhoip functions.';
  END IF;

  SELECT count(*) INTO v_global_public
  FROM pg_roles r
  CROSS JOIN LATERAL aclexplode(
    coalesce(
      (SELECT d.defaclacl
         FROM pg_default_acl d
        WHERE d.defaclrole = r.oid
          AND d.defaclobjtype = 'f'
          AND d.defaclnamespace = 0),
      acldefault('f', r.oid)
    )
  ) a
  WHERE r.rolname = 'dhoip_owner'
    AND a.grantee = 0
    AND a.privilege_type = 'EXECUTE';
  IF v_global_public <> 0 THEN
    RAISE EXCEPTION USING errcode = '55000',
      message = 'Global function defaults still grant PUBLIC EXECUTE.';
  END IF;
END;
$$;
```

If `anon`/`authenticated` do not exist in a disposable fixture, replace that part with a conditional `DO` block or revoke from `PUBLIC` only; the Production/canonical database has both roles.

The `0007` `DO` block above is intentionally the **global** baseline check. It is not alone sufficient for per-schema future defaults. The corrected audit in Section 22.4 must separately reject any `pg_default_acl` row for `dhoip_owner` in `dhoip` or `drizzle` that grants PUBLIC EXECUTE, and the Stage 20 test matrix must include a per-schema negative test.

### 22.4 Exact audit change

`scripts/db/function-acl-policy.mjs` must:

- compute the **effective global future default** using `coalesce(global_default_acl, acldefault('f', owner))`;
- compute per-schema `dhoip`/`drizzle` default PUBLIC grants;
- require zero PUBLIC effective function EXECUTE;
- require zero PUBLIC effective future default;
- scan `dhoip` (and assert no functions in `drizzle` or audit it);
- optionally verify the expected function-grant matrix.

Do not use the current "count existing offending `pg_default_acl` rows" as the only default check.

### 22.5 Exact runner change

Refactor `scripts/db/migrate.mjs` so:

- `applyPending` runs all statements and journal inserts;
- before commit, inside the same transaction, run every check on the **transaction handle** (`tx`, not the outer `sql`), with `dhoip_owner` still active:
  - journal completeness and prefix;
  - schema/object/function/type ownership;
  - effective function ACL/default audit;
  - legacy table RLS;
  - advisory lock and identity assertions;
- only then commit;
- after commit, retain only a non-gating reconciliation/unknown-commit observation; it must not be the fail-closed security gate;
- remove the misleading "before a confirmed commit" label for a zero-pending existing-state failure;
- require `MIGRATION_EXPECTED_DATABASE` for `--status` too;
- when `--status` sees `applied == catalog.length`, run the same read-only final verification and exit non-zero on failure;
- add `--verify` if the CLI contract must keep status purely informational.

### 22.6 Exact file list for Stage 20

**Create**

- `drizzle/0007_function_acl_and_default_hardening.sql`
- `drizzle/meta/0006_snapshot.json`
- `drizzle/meta/0007_snapshot.json`
- `scripts/db/function-acl-policy.integration.test.mjs`
- `scripts/db/migrate-real-catalog.test.mjs` (or equivalent opt-in test)

**Modify**

- `drizzle/0005_second_admin_provisioning.sql` (owner approval; role checks)
- `drizzle/meta/_journal.json`
- `scripts/db/approved-migrations.json`
- `scripts/db/migrate.mjs`
- `scripts/db/function-acl-policy.mjs`
- `scripts/db/function-acl-policy.test.mjs`
- `scripts/db/migrate-postcommit.test.mjs`
- `scripts/db/migration-concurrency.test.mjs` if lock/verify ordering changes
- `scripts/provisioning/issue-second-admin-receipt.mjs`
- `scripts/provisioning/provisioning-core.mjs` if preflight semantics change
- `scripts/provisioning/provisioning-core.test.mjs`
- `database/12-second-admin-provisioning/00-provisioning-roles.sql`
- `database/12-second-admin-provisioning/01-verification.sql`
- `database/01-roles-and-privileges/01-bootstrap-roles.sql`
- `database/02-schemas-and-extensions/01-schemas.sql`
- `docs/02-architecture/P0_A_IMPLEMENTATION_PLAN.md`
- `docs/02-architecture/PRODUCTION_FOUNDATION_P0.md`
- `docs/03-delivery/SUPABASE_MIGRATION_RUNBOOK.md`
- `docs/03-delivery/SECOND_PRODUCTION_ADMIN_PROVISIONING_RUNBOOK.md`
- `database/LOCAL_TESTING.md`
- `package.json` if test commands change
- `.github/workflows/ci.yml` if real-catalog tests are added
- `.env.example` for migration TLS/runtime policy, if approved
- `scripts/production-env-core.mjs` and tests for runtime TLS, if approved

**Do not change**

- `drizzle/0000`-`0004` (already applied in Production; hash-frozen).
- `database/drizzle-migrations/0000` and `0001` (documented exact copies of the applied migrations; update only through a separately approved reconciliation, not as part of `0007`).
- `drizzle/0006` unless a separate owner-approved reason exists; prefer `0007` for replacement/hardening.
- Existing Production credentials, roles, data, journal, or settings.

### 22.7 Test and acceptance matrix

| Test | Type | Expected |
|---|---|---|
| Real `0000`-`0007` apply on disposable PostgreSQL 17.12 | Integration | `applied=8`, 0 pending, ACL audit PASS |
| Remove global revoke from disposable test | Negative integration | ACL audit FAIL and transaction rollback |
| Add per-schema default PUBLIC grant in disposable test | Negative integration | Corrected audit FAIL before commit |
| No explicit revoke on a test function | Negative integration | ACL audit FAIL before commit |
| Pre-existing provisioning role with wrong attributes or `REPLICATION` | Integration | Bootstrap/preflight FAIL closed |
| Unexpected incoming provisioning role | Unit/live | 0005 and preflight FAIL |
| Exact Supabase bootstrap incoming | Unit/live | PASS |
| `rolreplication=true` | Unit/live | 0005 and preflight FAIL |
| `--status` on complete safe state | CLI | exit 0, verified=true |
| `--status` on complete unsafe state | CLI | exit 1, verified=false |
| `--apply` zero pending unsafe state | CLI | exit 1, correct existing-state label |
| Injected postcondition failure | Integration | full rollback, journal unchanged |
| Concurrent runners | Integration | serialized, no stale apply |
| PGP round trip | Integration | encrypt/decrypt disposable data PASS |
| HMAC round trip | Integration | PASS |
| Full function grant matrix | Integration | exact allowlist only |
| Provisioning issuer/provisioner preflight | Integration | exact role state only |
| Drizzle direct command guard | CLI | migrate/push blocked; option-before-command blocked |
| Typecheck/build/Vitest | Local | PASS |

Acceptance for Stage 20:

- The real catalog applies atomically and passes all final checks **before commit**.
- A complete unsafe state cannot report green status.
- `0005` and the provisioning preflight agree on all role/membership cases.
- The two PUBLIC functions and the global function default are corrected by an approved forward migration.
- PGP and HMAC are proven.
- No Production operation is performed.

---

## 23. Remaining Production prerequisites

- Explicit Production execution authorization.
- Stage 20 implementation, ECC review, and local disposable proof.
- Exact Production owner graph and bootstrap membership verification.
- Provisioning-role creation with exact attributes and memberships.
- Verify `dhoip_owner` owns every `dhoip` function needed by `0007`, including `prevent_final_consultation_change`; otherwise platform-admin ownership repair is required before ACL remediation.
- `dhoip_owner` `extensions` USAGE and exact HMAC/PGP EXECUTE.
- PGP round trip and HMAC proof.
- Migration credential with `verify-ca`/`verify-full`; no transaction pooling.
- Journal timestamp/order proof and candidate freeze.
- **Blocking:** a verified pre-change backup/PITR restore point and a restore test (or an owner-signed, reviewed restore procedure) must be recorded before applying non-idempotent `0005`-`0007`; failure aborts the apply.
- Signing-key ceremony and custody.
- Deployment identity and Hostinger/Clerk bindings.
- Administrator identity repair sequencing.
- Postconditions and smoke tests.
- Acceptance of the platform-admin trust boundary.

---

## 24. Risks and unresolved questions

- The platform-admin trust boundary is real; `postgres`/`supabase_admin` can delegate or bypass application controls.
- The exact Supabase bootstrap shape could differ from the Stage 15 historical observation.
- A real transaction-pooler endpoint cannot be safely exercised without a disposable provider replica.
- The public pgcrypto fallback remains a shadowing risk if `public` is writable.
- The application's `request.dhoip.*` GUC trust and direct department writes are outside the migration runner but remain a production security concern.
- The current candidate is uncommitted and dirty; freezing and hashing must follow successful Stage 20.
- Adding `0007` and amending `0005` changes canonical hashes and invalidates earlier freeze certificates.

---

## 25. Reviewer findings versus own analysis

### Database reviewer

Confirmed all five preliminary findings, including the real-catalog post-commit failure mechanism. Recommended a forward `0007`, corrected default-ACL audit, verify-in-transaction, status verification, 0005 role alignment, and real-catalog test. The reviewer did not execute the disposable run in its own session.

### Security reviewer

Confirmed the ACL/default failures and the post-commit exposure. Rated direct exploitability of the two trigger functions low, but the control failure high. Added related concerns: runtime TLS `require`, client-settable `request.dhoip.*` policies, direct department writes, application principal assertion, route allowlist, and token/nonce hygiene. These are distinguished from the migration/ACL core findings.

### Architecture reviewer

Confirmed commit-before-verify as **CRITICAL**, 0005 role checks as **HIGH**, and recommended `0007` for ACL hardening plus amending 0005 for role preconditions. The reviewer incorrectly stated that 0006's function was protected by 0001's default ACL; the disposable catalog proves the opposite. That discrepancy is recorded rather than accepting the reviewer's statement.

This author independently confirmed the decisive disposable results and treats the real-catalog `0000`-`0006` failure as the controlling finding.

### Final review outcome

All three reviewers completed a final read-only pass over this report.

- **No CRITICAL factual error** remains in the report.
- Database reviewer: decision-ready; **HIGH gate** before editing 0005 (fresh read-only Production journal proof), plus per-schema default negative test and bootstrap fail-closed test.
- Security reviewer: decision-ready; add explicit exploitability/control wording (now in Section 19), and make backup/PITR a blocking acceptance gate (now in Section 23).
- Architecture reviewer: decision-ready; corrected its earlier incorrect 0006/0001 claim, required transaction-handle verification and non-gating post-commit behavior (now in Section 22.5), and noted the duplicate migration-copy conflict (now under "Do not change" in Section 22.6).

The final reviewer outcome is: **Stage 20 local implementation GO, conditional on the gates in this report; Production NO-GO.**

---

## 26. Final working-tree state

Before report creation:

- Entries: **122**
- Modified: **37**
- Untracked: **85**
- Deleted: **0**
- `git diff --check`: **PASS**

After report creation, the report is the only new repository artifact. Because `docs/production-admin/` is already an untracked directory, the status entry count remains 122; no existing file was removed or overwritten. `git diff --check` is rerun at finalization.

---

## 27. Explicit confirmation

No Production connection, SQL, role, grant, membership, migration, journal, credential, signing key, employee, Clerk, Hostinger, Supabase Dashboard, environment, deployment, commit, push, branch switch, reset, clean, or stash operation occurred.

The disposable PostgreSQL cluster was loopback-only, temporary, and stopped after use. No Production credential was used.

**Stage 20 has not started.**

---

## 28. Stage 20 decision records

**ADR-19-1 [ACCEPTED]:** Security postconditions must run before commit on the transaction handle; post-commit verification is non-gating and only for unknown-commit/reconciliation.

**ADR-19-2 [ACCEPTED]:** Amend 0005 for `rolreplication` and exact incoming-membership checks, subject to owner approval **and** a fresh read-only Production journal proof that 0005/0006 are absent. If present, use a forward role-precondition migration instead.

**ADR-19-3 [ACCEPTED]:** Add `NOREPLICATION` to role bootstrap and make the bootstrap verification fail closed.

**ADR-19-4 [ACCEPTED]:** Make `--status` verify complete applied state and require expected database for all connected modes.

**ADR-19-5 [ACCEPTED]:** Add a forward `0007` for global function-default and explicit function ACL hardening; do not edit frozen `0002`/`0004`.

**ADR-19-6 [ACCEPTED]:** Add a fail-closed `NOT FOUND` guard to the 0006 separation trigger via an additive migration.

**ADR-19-7 [ACCEPTED]:** Require a real `0000`-`0007` disposable rehearsal and no-duplicate-DDL snapshot check before Production.

---

## 29. Report hash

The SHA-256 of this final report is emitted in the completion message after finalization so that embedding it does not change the file.

**No Production execution is authorized by this report. Stage 20 is the next permitted work.**
