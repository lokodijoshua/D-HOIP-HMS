# Stage 18 - Official-Documentation-Grounded Trust Remediation Report

**Status:** local remediation complete; Production remains **NO-GO**.

**Date:** 2026-12-09

**Repository:** `C:\Projects\DHOIP-V1.0-Worktree`

**Branch / HEAD:** `feature/hostinger-production-readiness` / `686f025220e8a25d0539b071920762004ee620c1`

**Production project:** `hdxjlkhhvjdyrhmquvho`

**Production PostgreSQL:** `17.12`

**Production execution:** none. No Production connection, role/grant/membership change, migration, credential change, identity repair, Clerk change, Hostinger change, commit, or push was performed.

---

## 1. Objective

Correct the remaining migration/provisioning trust boundaries using verified PostgreSQL 17, Supabase, and Drizzle behaviour:

1. Separate the PostgREST `authenticator` role from direct PostgreSQL/session identity.
2. Reject Supabase Supavisor transaction-mode pooling for migrations and dedicated provisioning.
3. Correct the effective function ACL/default-ACL model.
4. Prevent direct Drizzle `migrate`/`push` from bypassing the approved migration runner.
5. Keep the exact Stage 15 Supabase bootstrap exception.
6. Produce local tests, documentation, and a read-only Production preflight plan.

---

## 2. Official-source findings used

| Source | Applied conclusion |
|---|---|
| Supabase PostgreSQL connection/pooling documentation | Supavisor transaction mode does not preserve session state across transactions; session mode does. Direct/session connections are required where session advisory locks, `SET ROLE`, or session GUCs matter. |
| Supabase custom-role documentation | `authenticator` is a PostgREST JWT role-switch identity, not a dedicated migration/provisioning login and not the Supavisor mechanism. Legitimate API role-switch semantics must not be conflated with direct database identity. |
| PostgreSQL 17 `GRANT`/role documentation | `SET` defaults to true unless explicitly controlled. The accepted Production bootstrap shape must remain the exact observed `ADMIN=true, INHERIT=false, SET=false` record. |
| PostgreSQL 17 `aclexplode` / `pg_proc` / `pg_default_acl` documentation | `proacl IS NULL` means the default ACL applies, not "no privileges". Effective checks must use `acldefault('f', proowner)`; PUBLIC grantee is `0`. Global and schema-scoped default ACLs must be inspected separately. |
| PostgreSQL 17 `ALTER DEFAULT PRIVILEGES` documentation | A per-schema default ACL is additive and does not replace verification of the global/schema default state. Both scopes are audited. |
| PostgreSQL 17 `pgcrypto` documentation | `hmac` and `pgp_sym_encrypt`/`pgp_sym_decrypt` overloads are schema-dependent. Exact signatures and the installation schema must be discovered, not assumed. |
| Drizzle Kit `migrate` documentation | `drizzle-kit migrate`/`push` bypasses the custom runner and its identity, advisory-lock, journal, owner-graph, and function-ACL gates. Repository configuration must fail closed for these commands. |

---

## 3. Local changes

### 3.1 Shared connection policy

New `scripts/db/database-connection-policy.mjs`:

- Rejects malformed/non-PostgreSQL URLs.
- Rejects Supabase transaction-pooling indicators: port `6543`, `pgbouncer=true|1`, `pool_mode=transaction`, and `supavisor_pool_mode=transaction`.
- Rejects `host`, `hostaddr`, and `port` query overrides and duplicate `sslmode` values, which `postgres.js` otherwise resolves differently from a simple URL check.
- Requires non-loopback migration URLs to use `sslmode=verify-ca` or `verify-full`; loopback disposable databases may use `disable`.
- Evaluates direct principals so `session_user`, `current_user`, superuser state, and `BYPASSRLS` all match the protected expectation.

New test: `scripts/db/database-connection-policy.test.mjs`.

### 3.2 Migration runner

Updated `scripts/db/migrate.mjs`:

- Uses `assertSecureMigrationDatabaseUrl` before opening a connection.
- Adds a per-run random session-continuity probe: backend PID, a session GUC, and a session advisory lock must survive one transaction. This detects nonstandard transaction poolers that URL heuristics cannot identify.
- Adds the effective function ACL/default-ACL audit to final verification.
- Preserves the Stage 15 exact Supabase bootstrap exception and the Stage 14 lock/journal/post-commit behaviour.

New `scripts/db/function-acl-policy.mjs` and test:

- Expands null function ACLs with `acldefault('f', proowner)`.
- Rejects effective PUBLIC `EXECUTE` on `dhoip` functions.
- Rejects a global or `dhoip`-schema default ACL granting PUBLIC `EXECUTE` to future `dhoip_owner` functions.

### 3.3 Provisioning identity

Updated `scripts/provisioning/issuance-core.mjs`, `provisioning-core.mjs`, `issue-second-admin-receipt.mjs`, and `provision-second-admin.mjs`:

- Reject transaction-pooling URLs in issuance/provisioner environment validation.
- Require both `session_user` and `current_user` to be the intended dedicated role.
- Remove the old `authenticator` allowance.
- Require the dedicated role to be `LOGIN`, `NOINHERIT`, `NOBYPASSRLS`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOREPLICATION`.
- Reject outgoing memberships, unexpected incoming members, missing `dhoip_owner`, and any `SET`/`USAGE` on `dhoip_owner`.
- Permit exactly one exact Supabase bootstrap incoming membership using the shared `isExactPlatformBootstrapMembership` predicate; reject duplicates and every other incoming row.

New `scripts/provisioning/role-preflight.mjs` and evaluator tests.

### 3.4 Drizzle fail-closed guard

Updated `drizzle.config.ts`:

- Any invocation containing `migrate` or `push` as an argument fails before `defineConfig` can provide credentials.
- This covers command-first and option-before-command forms such as `--config drizzle.config.ts migrate`.
- `generate` and `check` remain available.

New test: `scripts/db/drizzle-command-policy.test.mjs`.

The guard is an operational guardrail, not a privilege boundary. The database role design remains the enforcement boundary.

### 3.5 Documentation

Updated:

- `docs/03-delivery/SUPABASE_MIGRATION_RUNBOOK.md`
- `docs/03-delivery/SECOND_PRODUCTION_ADMIN_PROVISIONING_RUNBOOK.md`
- `database/LOCAL_TESTING.md`
- `.env.example`

Corrected statements:

- No `authenticator` direct provisioning identity.
- No transaction-mode pooling for migrations/provisioning.
- Migration URLs for non-loopback hosts require certificate-verified TLS.
- Function ACL/default ACL verification is part of the migration gate.
- The provisioning CLI rechecks role attributes and memberships each run.

---

## 4. Verification evidence

| Check | Result |
|---|---|
| `npm run db:migrate:test` | exit 0; 55 tests total, 37 passed, 18 skipped (live DB tests gated), 0 failed |
| `npm run provision:test` | exit 0; 26 passed, 0 skipped, 0 failed |
| `npm test` | 18 files passed, 9 skipped; 110 tests passed, 52 skipped |
| `npx --no-install tsc --noEmit` | PASS |
| `npm run build` | PASS; 13 routes generated |
| `npm run test:production-env` | 9 passed |
| `node --check` on migration/provisioning CLIs and role preflight | PASS |
| `git diff --check` | PASS |
| Live PostgreSQL migration/provisioning suites | NOT EXECUTED; disposable DB variables were unset |

The 18 skipped migration tests are the live owner-graph, concurrency, post-commit, and session-dependent cases. They are not reported as passing.

### 4.1 Review gate

Final read-only reviews by the database, security, and architecture reviewers found:

- **No CRITICAL findings.**
- **No HIGH findings after remediation.**
- Remaining items are documented in Section 7.

An earlier review round identified and this stage fixed:

- fixed probe-lock contention;
- Drizzle option-before-command bypass;
- URL `host`/`port` override and duplicate `sslmode` bypass;
- provisioning incoming-membership false rejection;
- migration TLS minimum.

---

## 5. Production read-only preflight additions

All statements below are read-only. They are not authorization to connect to Production.

### 5.1 Effective function ACL and PUBLIC default ACL

```sql
select p.proname,
       pg_get_function_identity_arguments(p.oid) as identity_arguments,
       a.grantee,
       a.privilege_type
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
cross join lateral aclexplode(
  coalesce(p.proacl, acldefault('f', p.proowner))
) a
where n.nspname = 'dhoip'
  and a.grantee = 0
  and a.privilege_type = 'EXECUTE'
order by p.proname, identity_arguments;

select d.defaclnamespace,
       r.rolname as default_owner,
       a.grantee,
       a.privilege_type
from pg_default_acl d
join pg_roles r on r.oid = d.defaclrole
cross join lateral aclexplode(d.defaclacl) a
where d.defaclobjtype = 'f'
  and r.rolname = 'dhoip_owner'
  and (d.defaclnamespace = 0 or d.defaclnamespace = 'dhoip'::regnamespace)
  and a.grantee = 0
  and a.privilege_type = 'EXECUTE'
order by d.defaclnamespace;
```

Expected: zero rows. `grantee = 0` is PUBLIC. A null `proacl` must not be interpreted as "no privileges".

### 5.2 Provisioning role state

```sql
select rolname, rolcanlogin, rolinherit, rolbypassrls, rolsuper,
       rolcreatedb, rolcreaterole, rolreplication
from pg_roles
where rolname in ('dhoip_provisioning_issuer', 'dhoip_provisioner')
order by rolname;

select member.rolname as member,
       granted.rolname as granted_role,
       grantor.rolname as grantor,
       m.admin_option, m.inherit_option, m.set_option
from pg_auth_members m
join pg_roles member on member.oid = m.member
join pg_roles granted on granted.oid = m.roleid
join pg_roles grantor on grantor.oid = m.grantor
where member.rolname in ('dhoip_provisioning_issuer', 'dhoip_provisioner')
   or granted.rolname in ('dhoip_provisioning_issuer', 'dhoip_provisioner')
order by granted.rolname, member.rolname, grantor.rolname;

select pg_has_role('dhoip_provisioning_issuer', 'dhoip_owner', 'SET') as issuer_owner_set,
       pg_has_role('dhoip_provisioning_issuer', 'dhoip_owner', 'USAGE') as issuer_owner_use,
       pg_has_role('dhoip_provisioner', 'dhoip_owner', 'SET') as provisioner_owner_set,
       pg_has_role('dhoip_provisioner', 'dhoip_owner', 'USAGE') as provisioner_owner_use;
```

Expected: both roles `LOGIN`, `NOINHERIT`, `NOBYPASSRLS`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOREPLICATION`; no outgoing memberships; no unexpected incoming members; at most one exact Supabase bootstrap incoming row per role; all owner SET/USAGE checks false.

### 5.3 pgcrypto discovery

```sql
select n.nspname as schema_name,
       p.proname,
       pg_get_function_identity_arguments(p.oid) as identity_arguments,
       pg_get_userbyid(p.proowner) as owner
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where p.proname in ('hmac', 'pgp_sym_encrypt', 'pgp_sym_decrypt')
order by n.nspname, p.proname, identity_arguments;
```

Expected: the extension schema is known and `dhoip_owner` has schema `USAGE` and function `EXECUTE`. The exact migration signatures in `drizzle/0005_second_admin_provisioning.sql` are:

- `dhoip.hmac_sha256(bytea, text)`
- `dhoip.pgp_encrypt(text, text)`
- `dhoip.pgp_decrypt(text, text)`
- `dhoip.issue_system_admin_receipt(text, text)`
- `dhoip.provision_system_admin(text)`
- `dhoip.void_system_admin_receipt(text, text)`
- `dhoip.provisioning_receipt_status(text)`
- `dhoip.staff_write(text, text)`

### 5.4 Connection mode

When authorized, `npm run db:migrate:status` now:

1. enforces `MIGRATION_DATABASE_URL` as direct/session and certificate-verified TLS;
2. verifies the direct `dhoip_migrator` identity;
3. acquires a random session probe lock and proves backend PID, session GUC, and advisory lock survive a transaction.

A successful status is evidence for that connection window only. It does not establish Production migration state.

---

## 6. Production readiness decision

**NO-GO remains.**

Required before any authorized Production execution:

1. Obtain explicit Production execution authorization.
2. Replace a `MIGRATION_DATABASE_URL` that uses `sslmode=require` (or has no `sslmode`) with `verify-ca` or `verify-full` and the required CA. This is a new fail-closed prerequisite.
3. Verify the actual Production Supabase bootstrap membership shape against the exact predicate; the local synthetic tests are not a substitute.
4. Create or verify `dhoip_provisioning_issuer` and `dhoip_provisioner` using the approved create-only plan; they are currently absent.
5. Verify `extensions` schema `USAGE`, pgcrypto installation schema, HMAC/PGP round trip, and absence of a writable `public` shadowing path.
6. Rehearse the real `0000`-`0006` catalog on a disposable PostgreSQL 17 database with the new function-ACL gate.
7. Reconcile journal timestamps/order, candidate freeze, backup/PITR, signing keys, deployment identity, administrator repair, and postconditions.
8. Run the authorized read-only Production preflight in Section 5 and record hashes without secrets.
9. Use only `npm run db:migrate`; direct Drizzle `migrate`/`push` is now blocked by configuration but remains an operational guardrail, not a privilege boundary.

---

## 7. Remaining risks and disclosures

### Medium

- The exact Supabase bootstrap membership shape is still verified only by synthetic local grants and prior Production catalog evidence. A real non-production replica or authorized read-only Production check is required.
- The current Production migration secret may use `sslmode=require`; the new local code requires `verify-ca`/`verify-full`.
- The real `0000`-`0006` catalog is not applied end-to-end in CI. The new function-ACL gate has unit coverage and runs on synthetic catalogs, but not on the real function set.
- Final ownership/RLS/function-ACL verification still occurs after commit. A defective approved migration can be committed before reconciliation; the runner reports this explicitly.
- Function ACL auditing covers effective PUBLIC exposure, not the complete explicit runtime-role grant matrix. Explicit grants to `anon`, `service_role`, or `dhoip_app` require the manual preflight.
- `drizzle/0005` retains a conditional `public.hmac`/`public.pgp_sym_*` fallback for environments without the `extensions` schema. Production must install pgcrypto in `extensions` and prevent writable `public` shadowing.
- Provisioning uses URL/principal/role preflight but not the migration runner's runtime session-continuity probe. Its operations are single-transaction and principal-bound, but the "direct/session" claim is not runtime-proven.
- The issuer `--preflight` mode does not connect to the database or exercise the role preflight; only `--issue` does.

### Low

- `drizzle/meta/_journal.json` lists `0006` but no `0006_snapshot.json` exists; the snapshot chain must be reconciled before the next `db:generate`.
- The Drizzle guard rejects any argv token `migrate`/`push`, including an unlikely `generate --name migrate|push`; it is fail-closed but noisy.
- `studio`, `up`, and alternate-config invocations are not the approved migration boundary.
- The session probe still omits `objsubid` in its advisory-lock identity check; the int8 key space does not overlap the int4 form.
- Provisioning allows `PGSSLMODE=disable` only with the local insecure opt-in but does not itself restrict that opt-in to loopback.
- The one-time receipt token file is left on disk after successful consumption.
- Runtime `DATABASE_URL` still accepts `sslmode=require`; that is outside Stage 18 and remains the pre-existing runtime TLS policy.
- Windows token-file ACL hardening has a local create-then-harden window.

---

## 8. Artifact hashes

| File | SHA-256 |
|---|---|
| `drizzle.config.ts` | `7ee38be4aad0014a16e05aad06cccbf056c720eb3f34eb7118228db3c07a7c2c` |
| `package.json` | `69c6e8c7f64c6dec5b2634f9a11fc4704b47ecbd0c2dc7a33e56c16c2ba5c2ad` |
| `scripts/db/migrate.mjs` | `ba87dfabc900928f184da86b99a54178720a916ac51ae40813e202116f7b2446` |
| `scripts/db/database-connection-policy.mjs` | `eaaf218f0b85911680e8b1ea015e730e5752d5750940f93e25e10d29190de64a` |
| `scripts/db/database-connection-policy.test.mjs` | `8b10fa842f385da2fc0f4910684cb674f45dab700f79f155cd6f4c5f33bc7a19` |
| `scripts/db/function-acl-policy.mjs` | `918f047523733db99d56c8ed2ee34c82967aa6feee15bde03a1257af05160851` |
| `scripts/db/function-acl-policy.test.mjs` | `ccc8defdb455029f688545933e52cf3f907777916d058306e2f3ae3dcee16604` |
| `scripts/db/drizzle-command-policy.test.mjs` | `966be108266b79963620c2cdc86f261af99272ab8b1364e3b2446dfa23cf9498` |
| `scripts/db/migration-policy.test.mjs` | `06fe3b75b6821947737971cd890a0e7d654f991e2f63a74e2bda151a4aeb3118` |
| `scripts/provisioning/issuance-core.mjs` | `0fdc22e56d77fbc2c22a3d8dd9f25d079aeada3d19115e0a3c6510a3e1c7f8c7` |
| `scripts/provisioning/provisioning-core.mjs` | `3b82ae7b99a4d3961a5b9a23d34ee0774106331b5ada0e6d1341faffcea72fd8` |
| `scripts/provisioning/provisioning-core.test.mjs` | `1c1c307402d31ad774eb913818644950ca95fc5ac8c57c54f7818c616cd95533` |
| `scripts/provisioning/role-preflight.mjs` | `98ec6049957ae5b9de101f2823365a4e64240ab84123568d4f93d2036b26e580` |
| `scripts/provisioning/issue-second-admin-receipt.mjs` | `3366f58d350b1f5672981efee6934bae7ef01f1cb640d08fcaf79667c4ad6fa5` |
| `scripts/provisioning/provision-second-admin.mjs` | `5081f592a7c0a13da44208084655dc5f6874d0f0994bc517693882db246b0f5d` |
| `database/LOCAL_TESTING.md` | `54c74a095b3bf7116ba34782b65cd1ee68325daa20582a7e5169bfd2dc92845d` |
| `docs/03-delivery/SUPABASE_MIGRATION_RUNBOOK.md` | `7bd6cf5d042038ebe0a2e0e8968b5184da5192cfa6e2988d4f79dacb04e4c741` |
| `docs/03-delivery/SECOND_PRODUCTION_ADMIN_PROVISIONING_RUNBOOK.md` | `71cb2051a4d3f6e39a3cef416b8aca7e9530fcab66e5a9a6baea675a46af605e` |
| `.env.example` | `c53674f7281b6ef9ba90f167bd0c68c485a3553852a95032f59fc697080dac38` |

These are the hashes at report creation. Later edits invalidate them.

---

## 9. Evidence boundaries

- Local checks do not establish Production state, Production compatibility, or Production acceptance.
- Skipped live tests are not passing tests.
- No Production credential, pooled endpoint, bootstrap membership, extension, role, grant, migration journal, or function ACL was observed in Stage 18.
- No Production remediation, migration, role creation, identity repair, or deployment is authorized by this report.
- The only safe next action is an authorized, read-only preflight after the prerequisites in Section 6 are satisfied.
