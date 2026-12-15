# Stage 16 - Provisioning Role Requirements and SQL Plan

**Date:** 2026-12-09  
**Status:** **INVESTIGATION COMPLETE ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â SQL PREPARED ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â NOT EXECUTED**  
**Production execution:** **NOT AUTHORIZED**  
**Repository:** `C:\Projects\DHOIP-V1.0-Worktree`  
**Branch:** `feature/hostinger-production-readiness`  
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`  
**Production project:** `hdxjlkhhvjdyrhmquvho`

## 1. Executive decision

The two missing roles are required by migration `0005` and must exist **before** it runs:

- `dhoip_provisioning_issuer`
- `dhoip_provisioner`

Both must be `LOGIN`, `NOINHERIT`, `NOBYPASSRLS`, `NOSUPERUSER`, `NOCREATEDB`, and
`NOCREATEROLE`. `NOREPLICATION` is not checked by 0005 but is required by the least-privilege
design. Both must have **zero outgoing role memberships**. `0005` itself grants `USAGE ON SCHEMA
dhoip` and exactly four provisioning-role function `EXECUTE` privileges (plus `staff_write` to
`authenticated`); the role-creation script must not add grants.

The supplied Production facts confirm both roles are absent. The prepared strict SQL is a
fail-if-exists, create-only transaction with no memberships and no grants. It does **not** include a
password; both LOGIN roles must receive credentials through the approved secret process.

**Creating the two roles alone does not make migration 0005 ready.** The migration will still fail its
HMAC self-check unless `dhoip_owner` has `USAGE` on the `extensions` schema and EXECUTE on the
required pgcrypto functions (or equivalent PUBLIC privileges). PGP is not self-tested by 0005.
Production also still needs journal timestamp/order proof, an explicit candidate freeze, backup/PITR,
keys, deployment identity, administrator repair, and postconditions described in later sections. The
current owner-graph and approval-hash files are consistent with the runner, but the Stage 16 facts do
not re-run the Production owner-graph query.

**Role requirements:** PASS  
**Prepared SQL correctness:** PASS (prepared only; not executed)  
**Migration 0005 readiness:** **NO-GO** until the non-role prerequisites are complete.

## 2. ECC activation evidence

ECC is active in OpenCode through `.opencode/opencode.json` and the ECC plugin.

- ECC version: **2.2.3**
- Source commit: `4adeee6732a12d1540f49a4d50a38ce8c97f9a53`
- Schema: `ecc.install.v1`
- Installed: `2026-11-27T08:43:43.832Z`
- Profile: `full`
- Hook consent: `enabled`
- Installed surface: 19 agent files, 327 skill directories, 105 command files

Available and invoked reviewers:

- `database-reviewer` ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â available and invoked
- `security-reviewer` ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â available and invoked
- `architect` ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â available and invoked

No reviewer was represented as having run when it did not.

## 3. Files and source sections inspected

Source:

- `drizzle/0005_second_admin_provisioning.sql` (1,967 lines)
- `drizzle/0006_system_admin_permission_separation.sql` (475 lines)
- `scripts/db/migrate.mjs`
- `scripts/db/migration-concurrency.test.mjs`
- `drizzle/meta/_journal.json`
- `database/LOCAL_TESTING.md`
- `docs/03-delivery/SUPABASE_MIGRATION_RUNBOOK.md`
- `database/12-second-admin-provisioning/00-provisioning-roles.sql`
- `database/12-second-admin-provisioning/01-verification.sql`
- `database/12-second-admin-provisioning/README.md`
- `database/01-roles-and-privileges/01-bootstrap-roles.sql`
- `scripts/provisioning/issue-second-admin-receipt.mjs`
- `scripts/provisioning/provision-second-admin.mjs`
- `docs/03-delivery/SECOND_PRODUCTION_ADMIN_PROVISIONING_RUNBOOK.md`
- `docs/production-admin/STAGE-13-TARGETED-BLOCKER-RESOLUTION-AND-MIGRATION-INTEGRITY-REPORT.md`
- `docs/production-admin/STAGE-14-AUTONOMOUS-REMEDIATION-AND-READINESS-REPORT.md`
- `docs/production-admin/STAGE-15-SUPABASE-ROLE-MODEL-AND-MIGRATION-READINESS-REPORT.md`
- Stage 10/11/12 supporting reports where relevant

Repository search covered every occurrence of `dhoip_provisioning_issuer`, `dhoip_provisioner`,
`staff_write`, `provisioning_issuer`, `SET ROLE`, `SECURITY DEFINER`, `GRANT`, `REVOKE`,
`ALTER DEFAULT PRIVILEGES`, and the provisioning functions.

## 4. Production facts supplied by H-15-02 / Stage 16

`[PROD-OBSERVED]` The following were supplied by the project owner through read-only Production SQL
for `hdxjlkhhvjdyrhmquvho`, database `postgres`, PostgreSQL `17.12`:

| Role | LOGIN | SUPERUSER | INHERIT | CREATEROLE | CREATEDB | REPLICATION | BYPASSRLS |
|---|---:|---:|---:|---:|---:|---:|---:|
| `dhoip_migrator` | true | false | false | false | false | false | false |
| `dhoip_owner` | false | false | false | false | false | false | false |
| `postgres` | true | false | true | true | true | true | true |
| `supabase_admin` | true | true | true | true | true | true | true |

`[PROD-OBSERVED]` Exact membership rows:

| Member | Granted role | Grantor | ADMIN | INHERIT | SET |
|---|---|---|---:|---:|---:|
| `postgres` | `dhoip_migrator` | `supabase_admin` | true | false | false |
| `dhoip_migrator` | `dhoip_owner` | `postgres` | false | false | true |
| `postgres` | `dhoip_owner` | `supabase_admin` | true | false | false |

`[PROD-OBSERVED]` `postgres_can_set_owner=false`, `postgres_uses_owner=false`,
`migrator_can_set_owner=true`, `migrator_uses_owner=false`.

`[PROD-OBSERVED]` A query explicitly checking both names returned:

- `dhoip_provisioning_issuer`: `role_exists = false`
- `dhoip_provisioner`: `role_exists = false`

`[UNVERIFIED]` `dhoip_owner` current `USAGE` on `extensions`, the extension/function owners, pgcrypto
PGP usability, journal timestamps/order, signing keys, deployment identity, and backup/PITR state
were not supplied in the Stage 16 result set. Earlier reports indicate an extension USAGE gap, but
that is not a new Stage 16 Production observation.

## 5. Exact requirements for `dhoip_provisioning_issuer`

### 5.1 Role attributes

| Attribute | Required value | Evidence |
|---|---|---|
| `LOGIN` | true | `[SRC]` 0005:1839-1843 requires `rolcanlogin`; `[SRC]` `database/12/00:13` creates LOGIN |
| `SUPERUSER` | false | `[SRC]` 0005:1841-1843 |
| `INHERIT` | false | `[SRC]` 0005:1841-1843 |
| `CREATEROLE` | false | `[SRC]` 0005:1841-1843 |
| `CREATEDB` | false | `[SRC]` 0005:1841-1843 |
| `BYPASSRLS` | false | `[SRC]` 0005:1841-1843 |
| `REPLICATION` | false | `[INFERENCE]` not checked by 0005; required by least-privilege design and Stage 12 |
| `PASSWORD` | set outside this SQL; `NULL` initially | `[INFERENCE]` LOGIN role needs credential; no secret in prepared SQL |
| `CONNECTION LIMIT` | default | `[UNVERIFIED]` no source requirement; do not change without separate approval |
| `VALID UNTIL` | not set | `[UNVERIFIED]` no source requirement; credential lifecycle remains separate |

`[SRC]` 0005 does **not** check `rolreplication`; the explicit `NOREPLICATION` in the prepared SQL is
a security default and does not conflict with 0005.

### 5.2 Memberships

`[SRC]` 0005:1851-1857 requires zero rows where the issuer is the **member**. The issuer must not be a
member of:

- `dhoip_owner`
- `dhoip_migrator`
- `postgres`
- `service_role`
- `authenticated`
- `anon`
- `authenticator`
- any other role

`[INFERENCE]` The role can be granted membership in another role only if a later approved change
justifies it; none is required here.

`[DOC]` Supabase's PG16+ bootstrap may create an incoming ADMIN row `postgres -> custom role` with
grantor `supabase_admin`, `ADMIN=true`, `INHERIT=false`, `SET=false` (Supabase KB). `[INFERENCE]`
That row is not an outgoing membership of the issuer and does not make the issuer able to act as
owner. It is a platform trust row and must be verified exactly; any other incoming member is
unexpected.

### 5.3 Grants and privileges

Before 0005: no grants. `[SRC]` `0005` issues the grants itself.

After `0005`:

- `[SRC]` 0005:1821 `USAGE ON SCHEMA dhoip`
- `[SRC]` 0005:1824 `EXECUTE ON FUNCTION dhoip.issue_system_admin_receipt(text, text)`
- `[SRC]` 0005:1825 `EXECUTE ON FUNCTION dhoip.void_system_admin_receipt(text, text)`

The issuer must **not** have:

- direct `SELECT`/`INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` on any `dhoip` table
- `EXECUTE` on `provision_system_admin` or `provisioning_receipt_status`
- `EXECUTE` on `staff_write`
- `EXECUTE` on signing-key, audit-append, permission lookup, or trigger functions
- `USAGE`/`CREATE` on `extensions` beyond what its owner-owned functions need
- ownership of any `dhoip` object

`[SRC]` 0005's role-attribute/function verification only checks part of this; the complete negative
matrix is in Section 11.

### 5.4 Function authorization

`[SRC]` `issue_system_admin_receipt` is `SECURITY DEFINER`, owned by `dhoip_owner`, with pinned
`search_path = pg_catalog, dhoip, pg_temp` (0005:759-1018, 1764). It verifies a signed
`provisioning-attestation` HMAC, deployment binding, timestamps, nonce, employee-number uniqueness,
and inserts the receipt/audit rows. It does not check `session_user` itself; the database boundary is
the EXECUTE grant to the issuer plus the separate attestation key.

`[SRC]` `void_system_admin_receipt` has the same owner/security/search-path pattern and grants
(0005:1232-1302, 1766, 1825). It can void only an unconsumed, unexpired receipt.

`[SRC]` `staff_write` is not granted to the issuer. It remains an `authenticated` runtime function
(0005:1828).

## 6. Exact requirements for `dhoip_provisioner`

### 6.1 Role attributes

Same approved attributes as the issuer:

- `LOGIN=true`
- `SUPERUSER=false`
- `INHERIT=false`
- `CREATEROLE=false`
- `CREATEDB=false`
- `BYPASSRLS=false`
- `REPLICATION=false` (`[INFERENCE]`; not checked by 0005)
- `PASSWORD=NULL` initially; set by approved secret process
- no connection limit or validity change unless separately approved

### 6.2 Memberships

`[SRC]` zero outgoing memberships (0005:1851-1857). The provisioner must not be a member of
`dhoip_owner`, `dhoip_migrator`, `postgres`, `service_role`, `authenticated`, `anon`,
`authenticator`, or any other role.

Incoming `postgres` platform ADMIN rows are the only candidate exception; they must match the exact
Supabase bootstrap shape or be absent. Any `authenticator -> provisioner` SET membership is a
prohibited pooler path unless separately reviewed and explicitly approved (Section 8).

### 6.3 Grants and privileges

After `0005`:

- `[SRC]` 0005:1822 `USAGE ON SCHEMA dhoip`
- `[SRC]` 0005:1826 `EXECUTE ON FUNCTION dhoip.provision_system_admin(text)`
- `[SRC]` 0005:1827 `EXECUTE ON FUNCTION dhoip.provisioning_receipt_status(text)`

The provisioner must **not** have:

- direct table access of any kind
- `EXECUTE` on `issue_system_admin_receipt` or `void_system_admin_receipt`
- `EXECUTE` on `staff_write`
- function ownership or signing-key/audit/support-function EXECUTE
- memberships or `SET` access to owner/migrator/provisioning roles

### 6.4 Function authorization

`[SRC]` `provision_system_admin` is `SECURITY DEFINER`, owner `dhoip_owner`, pinned search path
(0005:1020-1230, 1765). It validates the receipt token hash and receipt lifecycle, deployment binding,
PII key, PII integrity, employee uniqueness, and consumes the receipt. The boundary is the EXECUTE
grant to the provisioner plus possession of the one-time receipt token.

`[SRC]` `provisioning_receipt_status` returns state/receipt/employee number but no raw PII; granted to
the provisioner (0005:1304-1347, 1767, 1827).

## 7. Membership and delegation analysis

### 7.1 Required memberships: none

`[SRC]` 0005:1851-1857 explicitly fails if either role is a member of any role. No membership in
`dhoip_owner`, `dhoip_migrator`, `postgres`, `service_role`, `authenticated`, `anon`, or
`authenticator` is justified.

### 7.2 Incoming memberships

`[INFERENCE]` 0005 checks only the roles-as-member direction. The complementary query is mandatory:

```sql
select member.rolname as member, granted.rolname as granted_role,
       grantor.rolname as grantor,
       m.admin_option, m.inherit_option, m.set_option
from pg_auth_members m
join pg_roles member on member.oid = m.member
join pg_roles granted on granted.oid = m.roleid
join pg_roles grantor on grantor.oid = m.grantor
where granted.rolname in ('dhoip_provisioning_issuer','dhoip_provisioner')
order by granted.rolname, member.rolname, grantor.rolname;
```

Allowed result: zero rows, or exactly the exact Supabase bootstrap row(s):

- `member=postgres`
- `granted_role` is one of the two exact roles
- `grantor=supabase_admin`
- `admin_option=true`
- `inherit_option=false`
- `set_option=false`

Any `authenticator`, `dhoip_app`, `dhoip_owner`, `dhoip_migrator`, `service_role`, or other member
is a failure. The `postgres` ADMIN row is a platform trust row: `postgres` can administer/delegate the
role but does not inherit or directly assume it. It does not create a runtime path for the issuer or
provisioner functions. If the actual platform row has a different grantor or options, stop; do not
silently accept it. Use `supabase_admin`/PA to normalize or document the exact platform shape.

**Pooler conflict:** the existing runbook (`SECOND_PRODUCTION_ADMIN_PROVISIONING_RUNBOOK.md:93-98`)
and both CLIs (`issue-second-admin-receipt.mjs:58`, `provision-second-admin.mjs:55`) currently permit
`session_user=authenticator` and a runbook-directed `authenticator -> issuer/provisioner` SET
membership. That is a real shared-role path and is **not approved by this Stage 16 plan**. The direct
connection (session user equals the provisioning role) is the only Stage 16 baseline. Before any
Production execution, the runbook and CLIs must either be changed to reject `authenticator`, or the
pooler path must receive a separate explicit security approval and compensating controls. Do not
follow the old pooler instruction while using this report.

### 7.3 Delegation consequences

- `postgres` can grant/revoke the provisioning roles because it is the platform ADMIN member. This is
  the Stage 15 platform trust boundary, not an issuer/provisioner application capability.
- `supabase_admin` is a superuser and outside the application boundary.
- Neither provisioning role can create/alter roles; both are `NOCREATEROLE`.
- Neither provisioning role can `SET ROLE` to `dhoip_owner` or `dhoip_migrator`; no membership.
- Compromise of one role does not grant the other role's function set.

## 8. Privilege and function dependency matrix

### 8.1 Provisioning functions and grants

| Function | Owner | Security | Search path | Runtime grantee | Purpose |
|---|---|---|---|---|---|
| `dhoip.hmac_sha256` | `dhoip_owner` | DEFINER | pinned | none | HMAC wrapper; extension `hmac` |
| `dhoip.pgp_encrypt` | `dhoip_owner` | DEFINER | pinned | none | PII encryption |
| `dhoip.pgp_decrypt` | `dhoip_owner` | DEFINER | pinned | none | PII decryption |
| `dhoip.ensure_signing_key` | `dhoip_owner` | DEFINER | pinned | none | Owner key seed helper |
| `dhoip.verify_signed_payload` | `dhoip_owner` | DEFINER | pinned | none | Attestation/staff-write MAC |
| `dhoip.employee_has_permission` | `dhoip_owner` | DEFINER | pinned | none | Staff permission lookup |
| `dhoip.is_protected_employee` | `dhoip_owner` | DEFINER | pinned | none | Admin A/protected guard |
| `dhoip.employee_has_active_system_admin` | `dhoip_owner` | DEFINER | pinned | none | Admin guard |
| `dhoip.append_provisioning_audit` | `dhoip_owner` | DEFINER | pinned | none | Append-only audit |
| `dhoip.expire_matching_receipts` | `dhoip_owner` | DEFINER | pinned | none | Receipt expiry |
| `dhoip.issue_system_admin_receipt` | `dhoip_owner` | DEFINER | pinned | issuer | Signed receipt issuance |
| `dhoip.void_system_admin_receipt` | `dhoip_owner` | DEFINER | pinned | issuer | Void active receipt |
| `dhoip.provision_system_admin` | `dhoip_owner` | DEFINER | pinned | provisioner | Consume receipt/create admin |
| `dhoip.provisioning_receipt_status` | `dhoip_owner` | DEFINER | pinned | provisioner | Receipt state |
| `dhoip.staff_write` | `dhoip_owner` | DEFINER | pinned | authenticated | Controlled staff writes |

`[SRC]` The ownership and `SECURITY DEFINER`/search-path assertions are in 0005:1751-1787 and
1921-1946. `[SRC]` `staff_write` is granted only to `authenticated` at 1828; neither provisioning role
receives it.

### 8.2 Direct object privileges

`[SRC]` 0005:1821-1827 does not grant table access to either provisioning role. `[SRC]` 0005 revokes
all table access from runtime roles at 1793-1807; its final check only samples two tables at
1897-1902. Stage 16 therefore requires the broader read-only verification in Section 11.

### 8.3 Extension dependency

`[SRC]` `dhoip.hmac_sha256`, `dhoip.pgp_encrypt`, and `dhoip.pgp_decrypt` call
`extensions.hmac`/`extensions.pgp_sym_*` first, then `public.*` (0005:227-303). The owner executes
these SECURITY DEFINER functions, so `dhoip_owner` needs:

- `USAGE` on the `extensions` schema
- `EXECUTE` on `extensions.hmac(bytea, bytea, text)`
- `EXECUTE` on `extensions.pgp_sym_encrypt(text, text)`
- `EXECUTE` on `extensions.pgp_sym_decrypt(bytea, text)`

`[SRC]` 0005:1837 tests HMAC only. `[SRC]` PGP is not self-tested; `database/12/README.md` and the
runbook require a separate owner-only PGP round trip.

## 9. Trust-boundary analysis

| Principal | Intended role | Can create roles? | Can assume owner? | Direct PHI access? | Function path |
|---|---|---:|---:|---:|---|
| `postgres` | Supabase platform administrator | yes (`CREATEROLE`) | via platform ADMIN/delegation; trusted | yes (`BYPASSRLS`) | not the application path |
| `supabase_admin` | Supabase bootstrap/superuser | yes | yes | yes | platform only |
| `dhoip_owner` | Object/function owner, NOLOGIN | no | owns owner session | owns table access | all owner functions |
| `dhoip_migrator` | Timed migration login | no | yes via SET membership | no direct table access except owner window | migration only |
| `dhoip_provisioning_issuer` | Two-party issuance | no | no | no direct table privileges | issue/void only |
| `dhoip_provisioner` | Two-party receipt application | no | no | no direct table privileges | provision/status only |
| `dhoip_app`/`authenticated` | Application runtime | no | no | through RLS/staff_write | staff_write only |

The provisioning roles are deliberately **not** owner or migrator members. They cannot create or
alter roles, grant memberships, assume owner, bypass RLS, read/write protected tables directly, seed
signing keys, or use `staff_write`. They can only call their exact owner-owned functions after 0005.

Compromise effects:

- `issuer` compromise: can **issue** only with the separate attestation key. It can **void** an
  active, unconsumed, unexpired receipt using its receipt token hash and reason; `void` does not
  verify the attestation key. It cannot consume a receipt or create the admin directly. The void path
  is a denial-of-service capability, not an escalation.
- `provisioner` compromise: can consume a valid one-time receipt if it has the token; cannot issue.
- Both compromises together do not create a general owner role; the database functions still enforce
  receipt/attestation/PII/lifecycle checks.
- A compromised `dhoip_owner` or `dhoip_migrator` can read signing keys because `signing_keys` is
  owner-owned and policies are owner-only. `dhoip_migrator` currently has a standing `SET` grant on
  owner and is a LOGIN role; the control is to revoke the `SET` grant and disable/rotate the migrator
  credential, not merely wait for a "window" to end. This is an owner/migrator key-custody issue, not
  caused by creating the two roles; seed keys only in a controlled owner ceremony and close the
  migrator capability afterward.

## 10. Exact prepared Production SQL

**Do not execute this report's SQL as part of Stage 16.** These are prepared statements for separate
owner review and approval.

### 10.1 Role creation (strict, fail-if-exists)

Execution principal: `postgres` (it has `CREATEROLE` and is not a superuser) or `supabase_admin`.
`postgres` is preferred to avoid a superuser session; the platform will record its bootstrap ADMIN row
on the new roles.

```sql
-- PREPARED ONLY. Do not execute in Stage 16.
-- Execution principal: postgres (CREATEROLE) or supabase_admin.
-- No passwords, secrets, memberships, or grants are included.

BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_roles
    WHERE rolname IN ('dhoip_provisioning_issuer', 'dhoip_provisioner')
  ) THEN
    RAISE EXCEPTION
      'Refusing to create provisioning roles: at least one already exists.';
  END IF;
END
$$;

CREATE ROLE dhoip_provisioning_issuer
  WITH LOGIN
       NOINHERIT
       NOBYPASSRLS
       NOSUPERUSER
       NOCREATEDB
       NOCREATEROLE
       NOREPLICATION
       PASSWORD NULL;

CREATE ROLE dhoip_provisioner
  WITH LOGIN
       NOINHERIT
       NOBYPASSRLS
       NOSUPERUSER
       NOCREATEDB
       NOCREATEROLE
       NOREPLICATION
       PASSWORD NULL;

COMMIT;
```

Postcondition: both roles exist; `rolcanlogin=true`; the other checked attributes are false;
`rolreplication=false`; no explicit memberships/grants were added by this script. `PASSWORD NULL`
means password authentication will fail until the approved credential process sets a password.

Why no grants here:

- `[SRC]` 0005:1821-1827 grants schema USAGE and the exact function EXECUTE privileges.
- Granting early is not required and would create privileges before the functions exist.
- No direct table grant is ever justified for these roles.

### 10.2 Separate owner/extension prerequisite

Execution principal: the owner of the `extensions` schema for `GRANT USAGE`, and the owner of each
pgcrypto function or `supabase_admin` for `GRANT EXECUTE`. Do not assume `postgres` owns them; verify
with the read-only query below first. `postgres` is not a superuser.

Preflight:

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

Then, only if the exact `extensions` functions exist and the execution principal has authority:

```sql
-- PREPARED ONLY. Do not execute in Stage 16.
-- Execution principal: extensions schema owner (USAGE) and function owner/supabase_admin (EXECUTE).
GRANT USAGE ON SCHEMA extensions TO dhoip_owner;
GRANT EXECUTE ON FUNCTION extensions.hmac(bytea, bytea, text) TO dhoip_owner;
GRANT EXECUTE ON FUNCTION extensions.pgp_sym_encrypt(text, text) TO dhoip_owner;
GRANT EXECUTE ON FUNCTION extensions.pgp_sym_decrypt(bytea, text) TO dhoip_owner;
```

If `pgcrypto` is in `public` instead of `extensions`, the corresponding prepared grants must use
`public.hmac`/`public.pgp_sym_*`; do not blindly run the `extensions` variant. Production Stage 9/13
reported pgcrypto in `extensions`, but Stage 16 did not independently re-verify it.

### 10.3 Credentials (separate from SQL; do not put secrets in this report)

`PASSWORD NULL` is intentional. Set credentials only through the approved secret process, not in the
prepared SQL, shell history, `psql -c`, or a report. A direct TLS-controlled `psql` session can use
the interactive command:

```text
\password dhoip_provisioning_issuer
\password dhoip_provisioner
```

Run only from an approved host against the exact Production endpoint after role creation is
authorized. Do not send the passwords or connection strings back. The exact Production credential
mechanism (secret manager, password rotation, connection limit) is `[UNVERIFIED]` and must be recorded
by the platform owner.

## 11. Read-only verification SQL and expected outputs

Run only after the relevant stage. Do not run the prepared mutation SQL in Stage 16.

### 11.1 Pre-0005 role attributes

```sql
select rolname, rolcanlogin, rolinherit, rolbypassrls, rolsuper,
       rolcreatedb, rolcreaterole, rolreplication
from pg_roles
where rolname in ('dhoip_provisioning_issuer', 'dhoip_provisioner')
order by rolname;
```

Expected: exactly two rows.

| role | canlogin | inherit | bypassrls | super | createdb | createrole | replication |
|---|---:|---:|---:|---:|---:|---:|---:|
| issuer | true | false | false | false | false | false | false |
| provisioner | true | false | false | false | false | false | false |

### 11.2 Outgoing memberships ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â must be zero

```sql
select member.rolname as member, granted.rolname as granted_role,
       grantor.rolname as grantor,
       m.admin_option, m.inherit_option, m.set_option
from pg_auth_members m
join pg_roles member on member.oid = m.member
join pg_roles granted on granted.oid = m.roleid
join pg_roles grantor on grantor.oid = m.grantor
where member.rolname in ('dhoip_provisioning_issuer', 'dhoip_provisioner')
order by member.rolname, granted.rolname, grantor.rolname;
```

Expected: **0 rows**.

`[SRC]` This is the exact direction 0005:1851-1857 checks.

### 11.3 Incoming memberships ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â exact platform exception only

```sql
select member.rolname as member, granted.rolname as granted_role,
       grantor.rolname as grantor,
       m.admin_option, m.inherit_option, m.set_option
from pg_auth_members m
join pg_roles member on member.oid = m.member
join pg_roles granted on granted.oid = m.roleid
join pg_roles grantor on grantor.oid = m.grantor
where granted.rolname in ('dhoip_provisioning_issuer', 'dhoip_provisioner')
order by granted.rolname, member.rolname, grantor.rolname;
```

Expected: **0 rows**, or only this exact optional platform row for each role:

| member | granted role | grantor | ADMIN | INHERIT | SET |
|---|---|---|---:|---:|---:|
| `postgres` | issuer or provisioner | `supabase_admin` | true | false | false |

Any other member, grantor, or option value is a failure. In particular, no
`authenticator -> issuer/provisioner` SET membership is allowed for the direct-connection design.

### 11.4 Effective membership checks

```sql
select 'dhoip_provisioning_issuer' as role_name,
       pg_has_role('dhoip_provisioning_issuer','dhoip_owner','set') as can_set_owner,
       pg_has_role('dhoip_provisioning_issuer','dhoip_owner','usage') as uses_owner,
       pg_has_role('dhoip_provisioning_issuer','dhoip_migrator','set') as can_set_migrator,
       pg_has_role('dhoip_provisioning_issuer','dhoip_migrator','usage') as uses_migrator
union all
select 'dhoip_provisioner',
       pg_has_role('dhoip_provisioner','dhoip_owner','set'),
       pg_has_role('dhoip_provisioner','dhoip_owner','usage'),
       pg_has_role('dhoip_provisioner','dhoip_migrator','set'),
       pg_has_role('dhoip_provisioner','dhoip_migrator','usage');
```

Expected: all booleans false.

Also verify no shared runtime/pooler role can assume them:

```sql
select
  case when to_regrole('authenticator') is null then false
       else pg_has_role('authenticator','dhoip_provisioning_issuer','set') end
    as authenticator_issuer,
  case when to_regrole('authenticator') is null then false
       else pg_has_role('authenticator','dhoip_provisioner','set') end
    as authenticator_provisioner,
  case when to_regrole('dhoip_app') is null then false
       else pg_has_role('dhoip_app','dhoip_provisioning_issuer','set') end
    as app_issuer,
  case when to_regrole('dhoip_app') is null then false
       else pg_has_role('dhoip_app','dhoip_provisioner','set') end
    as app_provisioner;
```

Expected: all false.

### 11.5 Direct table privileges ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â all `dhoip` tables, all relevant privileges

```sql
with roles(rolname) as (
  values ('dhoip_provisioning_issuer'), ('dhoip_provisioner')
),
privs(privilege_type) as (
  values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'),
         ('REFERENCES'), ('TRIGGER')
)
select r.rolname, c.relname, p.privilege_type
from roles r
cross join pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join privs p
where n.nspname = 'dhoip'
  and c.relkind in ('r','p')
  and has_table_privilege(
        r.rolname,
        format('%I.%I', n.nspname, c.relname),
        p.privilege_type
      )
order by r.rolname, c.relname, p.privilege_type;
```

Expected: **0 rows**. This covers `employees`, `employee_roles`, `employee_departments`,
`employee_audit_events`, `signing_keys`, `deployment_identity`, `protected_employees`,
`staff_write_nonces`, `system_admin_provisioning_receipts`, `provisioning_audit_events`, and the
remaining `dhoip` tables. `0005` only samples two SELECT checks.

Column-level privileges are separate from table ACLs. Run the complementary check:

```sql
with roles(rolname) as (
  values ('dhoip_provisioning_issuer'), ('dhoip_provisioner')
),
privs(privilege_type) as (
  values ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES')
)
select r.rolname, c.relname, p.privilege_type
from roles r
cross join pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join privs p
where n.nspname = 'dhoip'
  and c.relkind in ('r','p')
  and has_any_column_privilege(
        r.rolname,
        format('%I.%I', n.nspname, c.relname),
        p.privilege_type
      )
order by r.rolname, c.relname, p.privilege_type;
```

Expected: **0 rows**. A zero-row table-level check alone is not a complete direct-access gate.

### 11.6 Object ownership ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â must be zero

```sql
select 'relation' as kind, n.nspname, c.relname as object, r.rolname as owner
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
join pg_roles r on r.oid = c.relowner
where r.rolname in ('dhoip_provisioning_issuer','dhoip_provisioner')
union all
select 'function', n.nspname, p.proname,
       pg_get_userbyid(p.proowner)
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where pg_get_userbyid(p.proowner) in ('dhoip_provisioning_issuer','dhoip_provisioner')
union all
select 'schema', n.nspname, n.nspname, pg_get_userbyid(n.nspowner)
from pg_namespace n
where pg_get_userbyid(n.nspowner) in ('dhoip_provisioning_issuer','dhoip_provisioner');
```

Expected: **0 rows**.

### 11.7 Post-0005 schema and function matrix

After `0005`, verify:

```sql
select
  has_schema_privilege('dhoip_provisioning_issuer','dhoip','USAGE') as issuer_schema,
  has_schema_privilege('dhoip_provisioner','dhoip','USAGE') as provisioner_schema,
  has_function_privilege('dhoip_provisioning_issuer',
    'dhoip.issue_system_admin_receipt(text,text)','EXECUTE') as issuer_issue,
  has_function_privilege('dhoip_provisioning_issuer',
    'dhoip.void_system_admin_receipt(text,text)','EXECUTE') as issuer_void,
  has_function_privilege('dhoip_provisioner',
    'dhoip.provision_system_admin(text)','EXECUTE') as provisioner_provision,
  has_function_privilege('dhoip_provisioner',
    'dhoip.provisioning_receipt_status(text)','EXECUTE') as provisioner_status,
  has_function_privilege('dhoip_provisioning_issuer',
    'dhoip.provision_system_admin(text)','EXECUTE') as issuer_provision_negative,
  has_function_privilege('dhoip_provisioning_issuer',
    'dhoip.provisioning_receipt_status(text)','EXECUTE') as issuer_status_negative,
  has_function_privilege('dhoip_provisioner',
    'dhoip.issue_system_admin_receipt(text,text)','EXECUTE') as provisioner_issue_negative,
  has_function_privilege('dhoip_provisioner',
    'dhoip.void_system_admin_receipt(text,text)','EXECUTE') as provisioner_void_negative,
  has_function_privilege('dhoip_provisioning_issuer',
    'dhoip.staff_write(text,text)','EXECUTE') as issuer_staff_negative,
  has_function_privilege('dhoip_provisioner',
    'dhoip.staff_write(text,text)','EXECUTE') as provisioner_staff_negative,
  has_function_privilege('authenticated',
    'dhoip.staff_write(text,text)','EXECUTE') as authenticated_staff,
  has_function_privilege('authenticated',
    'dhoip.provision_system_admin(text)','EXECUTE') as authenticated_provision_negative;
```

Expected:

| Column | Expected |
|---|---|
| issuer_schema | true |
| provisioner_schema | true |
| issuer_issue | true |
| issuer_void | true |
| provisioner_provision | true |
| provisioner_status | true |
| issuer_provision_negative | false |
| issuer_status_negative | false |
| provisioner_issue_negative | false |
| provisioner_void_negative | false |
| issuer_staff_negative | false |
| provisioner_staff_negative | false |
| authenticated_staff | true |
| authenticated_provision_negative | false |

To catch an unexpected extra function grant in the `dhoip` schema, use:

```sql
select r.rolname, p.oid::regprocedure as function_name
from pg_roles r
cross join pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where r.rolname in ('dhoip_provisioning_issuer','dhoip_provisioner')
  and n.nspname = 'dhoip'
  and p.prokind = 'f'
  and has_function_privilege(r.rolname, p.oid, 'EXECUTE')
order by r.rolname, p.oid::regprocedure::text;
```

Expected rows:

- issuer: `issue_system_admin_receipt(text,text)`, `void_system_admin_receipt(text,text)`
- provisioner: `provision_system_admin(text)`, `provisioning_receipt_status(text)`

No other rows.

### 11.8 Owner extension prerequisites

Existence and schema privileges:

```sql
select
  to_regnamespace('extensions') is not null as extensions_exists,
  has_schema_privilege('dhoip_owner','extensions','USAGE') as owner_extensions_usage,
  has_schema_privilege('dhoip_owner','extensions','CREATE') as owner_extensions_create,
  to_regprocedure('extensions.hmac(bytea,bytea,text)') is not null as hmac_exists,
  to_regprocedure('extensions.pgp_sym_encrypt(text,text)') is not null as pgp_encrypt_exists,
  to_regprocedure('extensions.pgp_sym_decrypt(bytea,text)') is not null as pgp_decrypt_exists;
```

Expected: `extensions_exists=true`, `owner_extensions_usage=true`, `owner_extensions_create=false`,
and all three function existence flags true.

Then, only after confirming the three functions exist, check EXECUTE:

```sql
select
  has_function_privilege('dhoip_owner',
    'extensions.hmac(bytea,bytea,text)','EXECUTE') as owner_hmac,
  has_function_privilege('dhoip_owner',
    'extensions.pgp_sym_encrypt(text,text)','EXECUTE') as owner_pgp_encrypt,
  has_function_privilege('dhoip_owner',
    'extensions.pgp_sym_decrypt(bytea,text)','EXECUTE') as owner_pgp_decrypt;
```

Expected: all true. If a function is absent, the second query may error; treat that as a failure and
do not run the grant. If pgcrypto is in `public`, the equivalent `public` functions must be checked
and the prepared grants adjusted. Do not grant `CREATE` on `extensions`.

After `0005`, run an owner-only HMAC probe and a PGP encrypt/decrypt round trip with disposable data.
The migration HMAC self-check is at 0005:1837; PGP is not self-tested. Do not print keys or plaintext.

### 11.9 0005's own final checks

`[SRC]` 0005:1830-1966 checks role attributes/memberships, schema USAGE, positive/negative function
grants, runtime staff-write revokes, provisioning-table RLS/FORCE RLS, function ownership/security/
search path, and append-only triggers. Its role attribute check omits `rolreplication`; its direct
table check only samples two tables. Section 11 above closes those verification gaps.

## 12. Rollback and containment plan

### 12.1 Role creation transaction

- If `BEGIN`/`DO`/`CREATE ROLE`/`COMMIT` fails before commit, transaction rollback leaves no role.
- If one role exists, the precheck raises before either CREATE; no partial role.
- If `COMMIT` succeeds and verification fails before 0005, do not apply 0005. Verify no objects are
  owned by the roles and no outgoing memberships exist. A separately approved cleanup may `DROP ROLE`
  as the creator/`supabase_admin`; the platform `postgres` ADMIN row may require that authority.
- Do not add idempotent `ALTER ROLE` repair to the strict script. If attributes are wrong, stop and
  investigate; do not silently alter.

### 12.2 Extension grants

- Run the extension grants in a separate approved transaction. If they fail, no roles are dropped.
- Do not revoke a privilege that existed before this operation unless the preflight captured the
  prior state and the platform owner approved the rollback.
- If 0005 was not applied, the role-creation rollback is still available; if 0005 was applied, do not
  drop roles or revoke function grants without a separate owner-window change.

### 12.3 0005 failure

- 0005 is applied inside one migration runner transaction; a pre-commit failure rolls back its DDL and
  grants.
- Post-commit verification failure is not a rollback; follow the runner's operator reconciliation
  procedure. Do not rerun automatically.
- Roles remain after a failed 0005 and can be reused only after the failure is understood; do not
  recreate them (the strict script will fail).

## 13. Remaining migration 0005/0006 prerequisites

| Prerequisite | Status | Evidence |
|---|---|---|
| Both provisioning roles exist, exact attrs, zero outgoing memberships | **Pending** | Stage 16 prepared SQL; `[PROD-OBSERVED]` absent |
| Incoming membership exception verified | **Pending** | Section 11.3; 0005 does not check incoming |
| `dhoip_owner` USAGE on `extensions` | **UNVERIFIED / likely missing from prior evidence** | 0005:1837; Stage 13/15 prior |
| `dhoip_owner` EXECUTE on hmac/pgp functions | **UNVERIFIED** | 0005:227-303; function owner query |
| pgcrypto installed; HMAC/PGP usable | **UNVERIFIED current**; prior report says extensions | 0005:239-303; `[UNVERIFIED]` |
| 0000-0004 schema/grants intact | **UNVERIFIED current** | 0005:1892-1896; prior Stage 9/15 |
| Owner graph exact and runner gate | **NOT re-checked in Stage 16** | Stage 15 H-15-02 |
| Journal hashes + timestamps/order | **UNVERIFIED** | `migrate.mjs` 407-423; Stage 13 |
| Candidate freeze / canonical hashes | **Not complete** | Stage 15 H-15-05 |
| Backup/PITR/restore posture | **NO-GO** | PITR disabled/restore waived |
| Signing keys/deployment identity | **Missing/unverified** | 0005 creates tables; 02/03 later |
| Administrator repair | **Not executed** | Stage 15 H-15-10; 0006 dependency |
| Post-0005/0006 postcondition verifier | **Gap** | `migrate.mjs` generic checks |
| Role credentials | **Not created** | `PASSWORD NULL`; approved secret process |
| Direct connection / no authenticator membership | **Required by Stage 16; existing runbook/CLI conflict unresolved** | pooler path is separate HIGH risk |
| Role window/key custody | **Separate approval** | owner can read `signing_keys` |

Role creation is a necessary precondition, not a 0005 readiness claim. The 0005 HMAC self-check will
fail until the owner extension grant is proven. The current 0005/0006 approval hashes match the
manifest and the supplied owner graph matches the Stage 15 classifier, so those static/hash gates are
expected to pass; the remaining runner gates are the Production journal `created_at`/order proof,
the Production owner-graph recheck (H-15-02 was not run in Stage 16), and the governance candidate
freeze. The candidate remains uncommitted/unfrozen.

Stage 16 did not execute 0005 or 0006. Prior local combined-migration evidence exists in Stage 8,
but the Stage 15 40-test migration suite is a runner fixture suite, not a fresh 0005/0006 execution.
Do not treat Stage 16 as a local 0005/0006 validation.

## 14. Official documentation references

- PostgreSQL 17 `CREATE ROLE`: https://www.postgresql.org/docs/17/sql-createrole.html  
  Supports `LOGIN`, `NOINHERIT`, `NOREPLICATION`, `NOBYPASSRLS`, `NOSUPERUSER`, `NOCREATEDB`,
  `NOCREATEROLE`, `PASSWORD NULL`; roles created by non-superusers require `CREATEROLE`.
- PostgreSQL 17 `GRANT`: https://www.postgresql.org/docs/17/sql-grant.html  
  Supports role membership options and schema/function privileges; `GRANT EXECUTE ON FUNCTION` is the
  required syntax.
- PostgreSQL 17 Role Membership: https://www.postgresql.org/docs/17/role-membership.html  
  Defines `SET` and `INHERIT`; role attributes are not inherited.
- PostgreSQL 17 `CREATE FUNCTION`: https://www.postgresql.org/docs/17/sql-createfunction.html  
  Defines `SECURITY DEFINER`, safe search path, and default EXECUTE to PUBLIC.
- Supabase KB: https://supabase.com/kb/troubleshooting/cant-revoke-a-role-membership-granted-by-supabase_admin-d08922  
  Documents the PG16+ creator-ADMIN membership, `supabase_admin` grantor, disabled `INHERIT`/`SET`,
  and the platform bootstrap behavior.
- Supabase Postgres Roles: https://supabase.com/docs/guides/database/postgres/roles  
  Describes `postgres` as the default administrative role, `supabase_admin` as internal platform
  admin, and the role hierarchy.

## 15. ECC database reviewer findings

The database reviewer was available and reviewed the source and proposed SQL.

- CRITICAL: none.
- HIGH: extension `GRANT EXECUTE` needed the `FUNCTION` keyword; incoming provisioning-role memberships
  were not checked; verification covered only two tables and lacked negative/cross-grant checks.
- MEDIUM: `rolreplication` absent from the existing 0005/01 checks; create-only vs idempotent
  behavior differs from `00`; extension grant authority was imprecise; 0005 self-checks HMAC but not
  PGP; no automated role/extension prerequisite test.
- LOW: explicit extension EXECUTE may be redundant if PUBLIC already has it; `PASSWORD NULL` requires
  credential provisioning; 01-verification omitted positive status/schema/USAGE checks; 0006 raw vs
  canonical hash ambiguity is a freeze hazard.

A final reviewer pass also identified: column-level privileges were not covered by the table-level
matrix, and the issuer-void compromise description wrongly implied the attestation key was required.
Section 11.5 now adds `has_any_column_privilege`; Section 9 now states that `void` needs only a
receipt token hash/reason and can cause denial of service without the attestation key. Those fixes
were made after that reviewer pass and have not been independently re-reviewed.

**Resolution in this report:** the prepared SQL now uses `GRANT EXECUTE ON FUNCTION`; strict
fail-if-exists role creation; complete incoming/outgoing membership checks; full table/function
negative matrix; exact extension preflight; and explicit credential/PGP steps. The reviewer's HIGH
construction issue is corrected in the prepared SQL. The reviewer did not execute anything.

## 16. ECC security reviewer findings

- CRITICAL: none for the role DDL itself.
- HIGH: checked-in `00` is idempotent and not fail-closed; incoming memberships and full privilege
  matrix are not verified; pooler `authenticator` membership is a real shared-role path; signing-key
  material is readable by any owner session while a migrator SET window may remain; Admin A repair is
  not sequenced in the provisioning runbook.
- MEDIUM: direct `departments` writes remain outside `staff_write`; public pgcrypto fallback needs
  trusted schema review; `staff_write` key compromise gives non-admin clinical access; runtime
  principal checks omit full role attributes; extension USAGE is broader than the exact functions;
  owner key custody/backup/restore gaps.
- LOW: constant-time MAC comparison, explicit PUBLIC revokes, local role creation drift.

**Resolution in this report:** proposed role creation is strict/fail-closed; no memberships or grants;
direct connection is the required baseline; incoming `authenticator` membership is **not approved** and the existing runbook/CLI pooler contradiction remains unresolved; owner
extension grants are exact; PGP probe is required; signing keys must be seeded only in a controlled
owner window and the migrator window closed/rotated. The remaining platform trust and key-custody
items are explicit governance blockers, not silently accepted.

## 17. ECC architecture reviewer findings

- CRITICAL: role creation alone does not satisfy 0005's crypto prerequisite; owner extension
  USAGE/EXECUTE is missing/unknown; runner owner-graph/journal/candidate gates remain.
- HIGH: pooler path weakens the two-party boundary; `PASSWORD NULL` means credentials are missing
  until the approved process; Admin A repair is unsequenced; 0005/0006 postconditions are not in the
  runner.
- MEDIUM: `rolreplication` not checked by 0005; `00` drift; runbook ordering omits extension/0006;
  `02`/`03` order and admin repair inconsistent; canonical hash freeze hazard; backup/PITR unresolved.
- LOW: 0000-0004 grant-state dependency; runtime negative checks; `.env.example`; 0006 snapshot;
  `signing-keys.csv` path.

**Resolution in this report:** the plan adds the extension prerequisite, strict role SQL, exact
verification, direct-connection requirement, 0005/0006 postcondition gate, credential step, and
ordering. Role creation is explicitly classified as necessary but insufficient.

## 18. Resolved and unresolved findings

### Resolved in the prepared plan

- Exact role attributes are identified and justified.
- No memberships or grants are added by the role-creation SQL.
- The four grants made by 0005 are documented; `staff_write` remains runtime-only.
- The extension SQL uses the correct `GRANT EXECUTE ON FUNCTION` syntax and a separate
  schema/function-owner execution context.
- Incoming and outgoing membership checks and the full table/function privilege matrix are provided.
- Role credentials are excluded from SQL and assigned to the approved secret process.
- `NOREPLICATION` and `PASSWORD NULL` are explicit.

### Unresolved / external

- `dhoip_owner` `extensions` USAGE and EXECUTE are not verified current.
- PGP round trip is not run.
- Production owner-graph, journal timestamps, candidate freeze, backup/PITR, signing keys,
  deployment identity, Admin A repair, credentials, and 0005/0006 postconditions remain.
- Pooler/`authenticator` path is **not approved**; the existing runbook/CLI still permits it and the contradiction requires resolution.
- Signing-key custody while any owner/migrator SET window exists is not resolved by role creation.

## 19. Explicit Production execution decision

| Decision | Result |
|---|---|
| Role requirements | **PASS** |
| Prepared SQL correctness | **PASS** (prepared, not executed) |
| Database review | **INCOMPLETE** ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â initial HIGH extension/incoming/verification findings addressed in this report; no execution |
| Security review | **INCOMPLETE for Production** ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â role DDL is acceptable, but platform trust, key custody, pooler, and credential/owner-window items remain |
| Architecture review | **INCOMPLETE for Production** ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â role creation is necessary but 0005 prerequisites and postconditions remain |
| Migration 0005 readiness | **NO-GO** |
| Production role creation | **NOT AUTHORIZED** |
| Production migration | **NOT AUTHORIZED** |

No Production connection, role creation, role alteration, membership/grant/revoke, migration, key
generation/seed, credential change, Clerk/Hostinger change, deployment, commit, push, branch switch,
reset, clean, or stash was performed in Stage 16.

## 20. Worktree preservation evidence

Before the report:

- Branch: `feature/hostinger-production-readiness`
- HEAD: `686f025220e8a25d0539b071920762004ee620c1`
- `git status --short`: 114 entries
- Modified: 34
- Untracked: 80
- Deleted: 0
- `git diff --check`: PASS

No source, migration, recovery SQL, test, environment, configuration, or existing report was
modified. The only new file is this Stage 16 report. No Production or shared database was contacted.

## 21. User handoff

### Exact report path

`C:\Projects\DHOIP-V1.0-Worktree\docs\production-admin\STAGE-16-PROVISIONING-ROLE-REQUIREMENTS-AND-SQL-PLAN.md`

### Clipboard command

```powershell
Get-Content -LiteralPath "C:\Projects\DHOIP-V1.0-Worktree\docs\production-admin\STAGE-16-PROVISIONING-ROLE-REQUIREMENTS-AND-SQL-PLAN.md" -Raw | Set-Clipboard
```

### Next action

Do not execute the prepared SQL. Review this report, resolve H-15-01 platform trust, and run the
read-only extension/schema/function-owner preflight before authorizing role creation. The next
Production action, when authorized, is the strict role-creation SQL in Section 10.1, followed by the
separate extension grants in Section 10.2 and credentials through the approved secret process.

## 22. Final decisions

- **Role requirements:** PASS
- **Prepared SQL correctness:** PASS (not executed)
- **Database review:** INCOMPLETE (role SQL validated; final report fixes not re-reviewed)
- **Security review:** INCOMPLETE for Production
- **Architecture review:** INCOMPLETE for Production
- **Migration 0005 readiness:** NO-GO
- **Production role creation authorization:** **NOT AUTHORIZED**
- **Production migration authorization:** **NOT AUTHORIZED**
