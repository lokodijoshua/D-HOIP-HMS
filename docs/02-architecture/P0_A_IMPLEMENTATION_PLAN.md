# D-HOIP P0-A Implementation Plan

**Status:** PROPOSED - P0-A-G0 OWNER-APPROVED (REVIEW ONLY); G1 PREPARATION AUTHORIZED; G1 NOT
APPROVED OR EXECUTED. This is a reviewed implementation plan, not a gate approval for execution.
Gate 3, Gate 4, and Gate 5 remain BLOCKED.

**Prepared:** 2026-11-26.
**Updated:** 2026-11-27 for PostgreSQL 17.12 development-environment verification.
**Target review:** 2026-11-27.
**Repository:** `C:/Projects/DHOIP-V1.0-Worktree`
**Branch:** `feature/v1.0-patient-registry-encounter`
**Baseline commit:** `0a01240`
**Parent design:** [`PRODUCTION_FOUNDATION_P0.md`](PRODUCTION_FOUNDATION_P0.md)

**Verified development database:** PostgreSQL `17.12` (`server_version_num` `170012`,
`aarch64-unknown-linux-gnu`), development Supabase project only. Staging and production remain
unverified.

## 1. Purpose and boundaries

P0-A proves the production database foundation in a fresh, isolated, non-production Supabase
environment:

- PostgreSQL 17.12 development verification and PG17 role-membership semantics, with staging and
  production checks kept separate;
- dedicated or documented bootstrap identity;
- three-role model and pre-created schemas;
- timed migration membership and controlled migration runner;
- owner-owned migration journal;
- FORCE RLS and runtime role restrictions;
- Data API denial;
- migration failure, lock contention, idempotency, and cleanup behavior;
- evidence collection without secrets or patient data.

P0-A does **not** create patient tables, implement patient persistence, start Increment 2B, configure
Clerk/Vercel, deploy, or use real data. The synthetic probe is the only application-data table; the
journal table is migration metadata.

## 2. Execution gates

No state-changing step may run without its gate being recorded by the authorized human.

| Gate | Required before | Authorized by | Evidence |
|---|---|---|---|
| P0-A-G0 | P0 design and this plan reviewed - **OWNER-APPROVED — REVIEW ONLY**; authorizes G1 preparation only, not project creation or SQL | Owner | Owner approval recorded in §2.2 |
| P0-A-G1 | Creating the fresh non-production project | Owner + security | Project ref/region, isolation statement, no production data |
| P0-A-G2 | Bootstrap identity selection and state-changing role/schema SQL | Owner + security + DBA | Identity limitation record, reviewed SQL, Gate 3/4 evidence |
| P0-A-G3 | Migration-window membership grant and synthetic migration execution | Owner + security + DBA | P0-A project version, PG17 grant SQL, runner checks, Gate 4/5 evidence |
| P0-A-G4 | Data API dashboard change and verification | Owner + security | Exposed-schema setting, anon request result |
| P0-A-G5 | Failure/lock/idempotency tests and synthetic probe | Owner + security + DBA | Test records, rollback evidence |
| P0-A-G6 | Membership revoke, secret rotation/cleanup, project cleanup | Owner + security + DBA | Revoke proof, session check, secret rotation record |
| P0-A-G7 | Gate 3/4/5 review and P0-A closure | Authorized gate reviewers | Complete evidence bundle |

Gate 5 remains blocked until its own evidence and authorization are recorded. P0-A-G3/G5 are not
blanket production authorizations.

### 2.1 Blocker and decision status

| Item | Status | Effect on P0-A |
|---|---|---|
| PostgreSQL version uncertainty — development Supabase project | **CLOSED** | 17.12 (`server_version_num` 170012, `aarch64-unknown-linux-gnu`) verified read-only by the owner on 2026-11-27; PG17 membership syntax may be planned |
| PostgreSQL version uncertainty — staging | **RETAINED** | Verify staging version and membership semantics before any PG17-specific SQL there |
| PostgreSQL version uncertainty — production | **RETAINED** | Verify production version and membership semantics before any PG17-specific SQL there |
| PostgreSQL version uncertainty — P0-A fresh non-production project | **RETAINED** | Record the P0-A project's own read-only version result at §3 step 3 before execution |
| All other P0-A gates, blockers, and authorizations in §2 and §12 | **RETAINED** | Closing the development-version item changes no gate and authorizes no step |

### 2.2 P0-A-G0 approval record

```text
Decision / gate: P0-A-G0 - P0 design and P0-A plan review
Status: OWNER-APPROVED — REVIEW ONLY
Approver role: Project owner
Approver name: Not restated in this approval instruction; project records identify the project owner
Date: 2026-11-27
Scope:
  - owner review and approval of the P0 design and this P0-A implementation plan for review only;
  - authorization to prepare the G1 approval package and perform safe read-only discovery;
  - authorization to correct the G0/G1 records.
Exclusions:
  - no creation of the Supabase project;
  - no database connection, SQL, GRANT, REVOKE, CREATE, ALTER, DROP, role, schema, or migration action;
  - no Supabase, Clerk, Vercel, or CI configuration change;
  - no secret or credential creation, storage, or inspection;
  - no migration-runner implementation, application-code change, dependency change, or deployment;
  - no staging, commit, push, reset, stash, clean, or discard of existing work;
  - G1 is not approved and has not been executed.
Evidence links: owner instruction in the current conversation, 2026-11-27:
  "I approve P0-A-G0 for review only. Proceed to prepare G1, but do not create the Supabase project
  or execute database operations."
Gate effect: P0-A-G0 is satisfied for review only. G1 remains unapproved and unexecuted. Gate 3,
Gate 4, and Gate 5 remain BLOCKED. This record does not approve any gate or production action.
Expiry or review date: Review when the G1 approval package is decided or this plan is superseded.
Risk accepted: None recorded beyond the read-only preparation scope.
```

## 3. P0-A.0 - Preflight (read-only)

**State:** READ-ONLY. No database or external state change.

1. Confirm a **fresh, isolated non-production Supabase project** is approved and has no patient data,
   staging data, production data, or shared preview data.
2. Record the project reference and region in the environment inventory. Do **not** record database
   URLs, passwords, API keys, or project secrets.
3. Record the P0-A project PostgreSQL version:

```sql
-- READ-ONLY
select version(), current_setting('server_version_num');
```

The development project is verified at PostgreSQL 17.12 (`server_version_num` 170012, platform
`aarch64-unknown-linux-gnu`). Re-run this query in the P0-A project and record its result. If the
P0-A project is not PostgreSQL 17.12, stop and update the plan before executing PG17-specific SQL.
Staging and production are separate environments and are not covered by this verification.

4. Verify the chosen bootstrap identity and its actual platform capabilities:

```sql
-- READ-ONLY
select current_user::text as current_user,
       session_user::text as session_user,
       rolsuper, rolcreaterole, rolcreatedb, rolbypassrls
from pg_roles
where rolname = current_user;
```

If a dedicated bootstrap identity cannot create roles/schemas, stop and document the exact Supabase
limitation. The platform administrative identity may then be used only for the approved bootstrap
steps, never for application runtime or routine migration execution.

5. Confirm the project has no `dhoip`/`drizzle` schemas or D-HOIP objects:

```sql
-- READ-ONLY
select to_regnamespace('dhoip') as dhoip_schema,
       to_regnamespace('drizzle') as drizzle_schema;
```

6. Verify the Supabase RLS helper exists and is executable by `authenticated`:

```sql
-- READ-ONLY
select has_function_privilege('authenticated', 'auth.jwt()', 'EXECUTE')
  as authenticated_can_execute_auth_jwt;
```

7. Confirm the migration secret store and the runtime test secret are available through the approved
   CI/operations process. Do not print or store their values.
8. Confirm Data API current state with the owner/security operator. Do not change it yet.

**Exit:** P0-A-G1/P0-A-G2 evidence recorded.

## 4. P0-A.1 - Bootstrap roles and schemas (STATE-CHANGING)

**State:** STATE-CHANGING. Requires P0-A-G2. Run only through the approved bootstrap identity.

### 4.1 Role creation

Passwords are set only through the approved secret process and never appear in SQL.

```sql
-- STATE-CHANGING - approved bootstrap only.
CREATE ROLE dhoip_app LOGIN NOINHERIT NOBYPASSRLS
  NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE dhoip_owner NOLOGIN NOINHERIT NOBYPASSRLS
  NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE dhoip_migrator LOGIN NOINHERIT NOBYPASSRLS
  NOSUPERUSER NOCREATEDB NOCREATEROLE;

-- PostgreSQL 17.12 development/P0-A semantics; staging/production must be verified first.
GRANT authenticated TO dhoip_app WITH INHERIT FALSE, SET TRUE;

-- Deliberately no permanent GRANT dhoip_owner TO dhoip_migrator.
```

Create roles without a password literal. Set passwords through the approved platform/secret process
before the credentials are used. Verify `dhoip_app` membership has `admin_option = false`,
`inherit_option = false`, and `set_option = true`. If a role already exists, stop and inspect it. Do
not silently alter an existing role.

### 4.2 Pre-created schemas and ownership

```sql
-- STATE-CHANGING - approved bootstrap only.
CREATE SCHEMA IF NOT EXISTS dhoip AUTHORIZATION dhoip_owner;
CREATE SCHEMA IF NOT EXISTS drizzle AUTHORIZATION dhoip_owner;

REVOKE ALL ON SCHEMA dhoip, drizzle FROM PUBLIC;
GRANT USAGE ON SCHEMA dhoip TO authenticated;
-- No runtime or migrator grants on drizzle.
```

Verify schema owners and fail if either schema is owned by any other identity.

### 4.3 Default privilege hardening

Default-privilege statements require acting as `dhoip_owner`. If the bootstrap identity cannot
already `SET ROLE dhoip_owner`, use an approved platform-admin session or a narrowly scoped
bootstrap-only membership in `dhoip_owner` and revoke it after bootstrap. This is a separate,
narrowly scoped privilege operation and is **not R-01**. Do not combine it with the migration-window
membership.

```sql
-- STATE-CHANGING - approved bootstrap only.
-- BOOTSTRAP-ONLY; this is not R-01.
-- PostgreSQL 17.12 development/P0-A semantics; staging/production verify first.
GRANT dhoip_owner TO <bootstrap_identity> WITH INHERIT FALSE, SET TRUE;
SET ROLE dhoip_owner;

-- Run while acting as dhoip_owner for this setup only.
ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner IN SCHEMA dhoip
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner IN SCHEMA dhoip
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner IN SCHEMA dhoip
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner IN SCHEMA drizzle
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner IN SCHEMA drizzle
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner IN SCHEMA drizzle
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
```

After bootstrap, if a bootstrap-only membership was used:

```sql
-- STATE-CHANGING - revoke the bootstrap-only membership.
REVOKE dhoip_owner FROM <bootstrap_identity>;
```

Verify that the bootstrap-only membership no longer exists using the §4.4 `pg_auth_members` query with
`<bootstrap_identity>` substituted for `dhoip_migrator`; the expected result is zero rows. This
verification is separate from the R-01 migration-window membership check.

### 4.4 Post-bootstrap verification (read-only)

```sql
-- READ-ONLY
select rolname, rolcanlogin, rolinherit, rolbypassrls, rolsuper,
       rolcreatedb, rolcreaterole
from pg_roles
where rolname in ('dhoip_app', 'dhoip_owner', 'dhoip_migrator')
order by rolname;

select n.nspname, pg_get_userbyid(n.nspowner) as owner
from pg_namespace n
where n.nspname in ('dhoip', 'drizzle')
order by n.nspname;

SELECT
    member_role.rolname AS member,
    granted_role.rolname AS granted_role,
    membership.admin_option,
    membership.inherit_option,
    membership.set_option
FROM pg_auth_members AS membership
JOIN pg_roles AS member_role
    ON member_role.oid = membership.member
JOIN pg_roles AS granted_role
    ON granted_role.oid = membership.roleid
WHERE member_role.rolname = 'dhoip_migrator'
  AND granted_role.rolname = 'dhoip_owner';
```

Expected: roles have the approved attributes; schemas owned by `dhoip_owner`; the migrator owner
membership query returns zero rows before the migration window; no bootstrap-only owner membership
remains. Substitute the exact approved bootstrap identity in the same query to verify its owner
membership is absent after bootstrap.

```sql
-- READ-ONLY
SELECT
    member_role.rolname AS member,
    granted_role.rolname AS granted_role,
    membership.admin_option,
    membership.inherit_option,
    membership.set_option
FROM pg_auth_members AS membership
JOIN pg_roles AS member_role
    ON member_role.oid = membership.member
JOIN pg_roles AS granted_role
    ON granted_role.oid = membership.roleid
WHERE member_role.rolname = 'dhoip_app'
  AND granted_role.rolname = 'authenticated';
```

Expected: one row with `admin_option = false`, `inherit_option = false`, and `set_option = true`.

**Exit:** P0-A-G2 evidence. If any check fails, stop and use the approved cleanup/recovery procedure.

## 5. P0-A.2 - Migration runner and static checks (no database state)

**State:** FILE/CODE PREPARATION, not database execution. Requires separate code-review authorization.

Future files:

- `scripts/db/migrate.ts` - controlled runner.
- `scripts/db/check-migrations.ts` - static migration policy check.
- `scripts/db/verify.ts` - read-only verification.
- `drizzle.config.ts` - migration-only configuration using `MIGRATION_DATABASE_URL`.
- `package.json` scripts - `db:generate`, `db:check`, `db:migrate`, `db:verify`.

### 5.1 Runner requirements

The runner must:

1. Require `MIGRATION_DATABASE_URL`; refuse if it is absent or equals `DATABASE_URL`.
2. Open one direct or session-pooled connection as `dhoip_migrator` with `max: 1`,
   `prepare: false`.
3. Acquire a session-level advisory lock with the fixed D-HOIP key `293270931792`
   (hex `0x44484F4950`, the bytes `DHOIP`) using `pg_try_advisory_lock`; fail closed if not acquired.
   Record the constant in the runner; it is not a secret.
4. Execute **session-level** `SET ROLE dhoip_owner`; never rely on inheritance.
5. Verify `session_user = dhoip_migrator` and `current_user = dhoip_owner`.
6. Verify the P0-A server version, schema ownership, and required membership.
7. Call the Drizzle ORM migrator with:
   - `migrationsFolder: "./drizzle"`
   - `migrationsSchema: "drizzle"`
   - `migrationsTable: "__drizzle_migrations"`
8. Run read-only verification after migration.
9. Release the advisory lock and close the connection in `finally`.

The runner must not be imported by Next.js, must not use the runtime `DATABASE_URL`, and must not
run through a transaction pooler.

### 5.2 Static migration checks

Reject:

- a bare `CREATE SCHEMA "dhoip";` or `CREATE SCHEMA "drizzle";`;
- `CREATE ROLE`, `ALTER ROLE`, `DROP ROLE`;
- `DISABLE ROW LEVEL SECURITY`, `NO FORCE ROW LEVEL SECURITY`;
- `GRANT ... TO PUBLIC`, `anon`, or `service_role`;
- `DROP SCHEMA`, `DROP DATABASE`, `TRUNCATE`, or destructive statements without an approved
  rollback marker;
- role or extension provisioning in application migrations (extensions require separate review).

### 5.3 Drizzle configuration

Future config should read `MIGRATION_DATABASE_URL`, target the future schema path, write to
`./drizzle`, use `schemaFilter: ["dhoip"]`, and configure the `drizzle.__drizzle_migrations` journal.
The existing Stage B config must not be reused for production migrations.

### 5.4 First migration normalization

Drizzle Kit 0.31.11 emits a bare `CREATE SCHEMA "dhoip";`. Because `dhoip` is pre-created by
bootstrap, the first generated migration must:

- replace that statement with `CREATE SCHEMA IF NOT EXISTS "dhoip";`, or remove it; and
- pass `db:check` with no bare schema creation.

The final migration SQL, not the generator output, is the reviewed source. Do not edit an applied
migration.

**Exit:** code review and static checks pass; no database state changed.

## 6. P0-A.3 - Synthetic probe migration (STATE-CHANGING on execution)

**State:** PLAN MATERIAL ONLY. Execution requires P0-A-G3/G5. No patient data.

The synthetic migration should create one harmless probe table in `dhoip`, enforce RLS, add a
policy for `authenticated`, and grant only the minimum read access. It must not create patient,
employee, department, encounter, financial, or audit tables.

Illustrative reviewed SQL plan:

```sql
-- STATE-CHANGING - synthetic probe only; no patient data.
CREATE TABLE dhoip.p0_migration_probe (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject text NOT NULL,
  label text NOT NULL
);

ALTER TABLE dhoip.p0_migration_probe ENABLE ROW LEVEL SECURITY;
ALTER TABLE dhoip.p0_migration_probe FORCE ROW LEVEL SECURITY;

CREATE POLICY p0_migration_probe_select_own
  ON dhoip.p0_migration_probe
  FOR SELECT
  TO authenticated
  USING (subject = auth.jwt() ->> 'sub');

REVOKE ALL ON dhoip.p0_migration_probe FROM PUBLIC;
REVOKE ALL ON dhoip.p0_migration_probe FROM anon;
REVOKE ALL ON dhoip.p0_migration_probe FROM authenticated;
GRANT SELECT ON dhoip.p0_migration_probe TO authenticated;
```

The reviewed migration file is generated/normalized under section 5. The probe may remain in the
isolated non-production project as evidence or be removed by a separate approved cleanup migration.
Do not manually delete journal rows.

**Exit:** P0-A-G3/G5 approval before application.

## 7. P0-A.4 - Timed migration window and execution (STATE-CHANGING)

**State:** STATE-CHANGING. Requires P0-A-G3.

### 7.1 Open the migration window

The bootstrap administrator, not the runner, grants the owner membership:

```sql
-- STATE-CHANGING - approved migration window only.
-- PostgreSQL 17.12 development/P0-A semantics; staging/production verify first.
GRANT dhoip_owner TO dhoip_migrator WITH INHERIT FALSE, SET TRUE;
```

Verify the membership and role attributes with read-only queries. Do not grant admin option. Expected:
one row with `admin_option = false`, `inherit_option = false`, and `set_option = true`.

```sql
-- READ-ONLY
SELECT
    member_role.rolname AS member,
    granted_role.rolname AS granted_role,
    membership.admin_option,
    membership.inherit_option,
    membership.set_option
FROM pg_auth_members AS membership
JOIN pg_roles AS member_role
    ON member_role.oid = membership.member
JOIN pg_roles AS granted_role
    ON granted_role.oid = membership.roleid
WHERE member_role.rolname = 'dhoip_migrator'
  AND granted_role.rolname = 'dhoip_owner';
```

### 7.2 Execute the controlled runner

The migration secret is retrieved from the dedicated CI/operations secret store into an ephemeral
process. No value is printed.

```powershell
# STATE-CHANGING - applies pending synthetic migration.
# MIGRATION_DATABASE_URL is injected by the approved CI/operations secret store.
npm run db:migrate
```

The runner must acquire the advisory lock, execute the explicit session role switch, call the ORM
migrator, and verify in the same PostgreSQL session:

```sql
SET ROLE dhoip_owner;
```

Verify its preflight identity and schema-owner checks. Confirm the migration applies in one
transaction and the journal row is inserted. Do not rely on inheritance.

### 7.3 Verify after migration (read-only)

```sql
-- READ-ONLY
select session_user::text, current_user::text;

select n.nspname, c.relname, c.relrowsecurity, c.relforcerowsecurity,
       pg_get_userbyid(c.relowner) as owner
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'dhoip'
order by c.relname;

select n.nspname, c.relname, pg_get_userbyid(c.relowner) as owner
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'drizzle';
```

Expected: probe table and journal table owned by `dhoip_owner`; RLS enabled and forced on the probe;
no runtime/migrator ownership.

The `session_user`/`current_user` query is meaningful only when executed by the runner's own
verification connection; a separate administrator session reports its own identity.

### 7.4 Runtime negative checks (read-only to data, state-changing session role only)

Connect as `dhoip_app` and verify:

- `SET LOCAL ROLE authenticated` succeeds inside a transaction;
- `SET ROLE dhoip_owner` fails;
- the `drizzle` journal is inaccessible;
- the probe table returns only the matching synthetic subject under RLS;
- unlinked/inactive/revoked synthetic employee claims return no rows (using the Stage B test pattern
  if an employee-link probe is present).

Do not use a real Clerk session or real patient data.

### 7.5 Lock contention and failure tests

**Lock contention:**

```sql
-- STATE-CHANGING session state only (advisory lock); no persistent schema change.
select pg_advisory_lock(293270931792);
```

With that approved session holding the lock, run the controlled migration runner. The runner must
fail closed or wait according to its design. Release the lock and verify no duplicate application:

```sql
-- SESSION STATE ONLY
select pg_advisory_unlock(293270931792);
```

**Failure test:** Use a temporary synthetic migration that creates a probe table and then raises an
intentional error. Example reviewed test-only SQL (not part of the final migration set):

```sql
-- STATE-CHANGING ON EXECUTION, expected to roll back; TEST-ONLY.
CREATE TABLE dhoip.p0_failure_probe (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid()
);
DO $$
BEGIN
  RAISE EXCEPTION 'intentional P0-A rollback test';
END
$$;
```

Apply it through the runner; verify the DDL transaction rolled back and the journal did not advance.
Remove the failing test migration from the final migration set through review. Do not edit an applied
migration.

**Idempotency:** Run `npm run db:migrate` again with no pending migrations; verify it applies nothing
and the journal is unchanged.

### 7.6 Close the migration window

After all migrations and verification:

```sql
-- STATE-CHANGING - revoke after successful migration and verification.
REVOKE dhoip_owner FROM dhoip_migrator;
```

Verify the §7.1 membership query returns zero rows. Verify no live `dhoip_migrator` session retains
the owner role. Close the migration connection before verification; revocation does not
retroactively change an existing session. Do not terminate unrelated sessions without approval.

**Exit:** P0-A-G3/G5 evidence and membership revoke evidence.

## 8. P0-A.5 - Data API denial verification (STATE-CHANGING dashboard setting)

**State:** Dashboard setting change requires P0-A-G4. The verification request is read-only.

1. In the Supabase Dashboard, confirm `dhoip` and `drizzle` are not in the exposed schema list.
2. Confirm no `anon`/`service_role` access to D-HOIP tables; no Supabase Auth for staff identity.
3. Run an anon request against the synthetic probe from an approved verification shell. Do not print
   or store the anon key.

```bash
# READ-ONLY verification requests; require an approved ephemeral anon key.
# Expected: 404/401/403 or another non-2xx denial, and no data for both schemas.
curl -sS -o /dev/null -w "%{http_code}\n" \
  -H "apikey: $SUPABASE_ANON_KEY" \
  -H "Accept-Profile: dhoip" \
  "$SUPABASE_URL/rest/v1/p0_migration_probe?select=*"

curl -sS -o /dev/null -w "%{http_code}\n" \
  -H "apikey: $SUPABASE_ANON_KEY" \
  -H "Accept-Profile: drizzle" \
  "$SUPABASE_URL/rest/v1/__drizzle_migrations?select=*"
```

4. Record only the status code, redacted response shape, date, and operator. Do not record the key.
5. If the request returns data, stop, disable exposure, rotate affected keys, and record an incident.

**Exit:** P0-A-G4 evidence.

## 9. P0-A.6 - Cleanup, secret rotation, and evidence

**State:** STATE-CHANGING for cleanup/rotation; requires P0-A-G6.

- Revoke `dhoip_owner` from `dhoip_migrator` if not already revoked.
- Verify no membership and no live migrator session with owner role.
- Remove the temporary migration secret from the ephemeral process/environment; do not write it to
  `.env.local`, source, logs, or `.local-work`.
- Rotate the `dhoip_migrator` password after the window if the credential was exposed, shared, or
  retained longer than approved. Record rotation in the secret store.
- Rotate the `dhoip_app` test password if it was exposed; production runtime credentials remain
  separate.
- Rotate the anon key if it was exposed; do not use it in the app.
- The synthetic probe table may remain in the isolated project as evidence, or be removed by a
  separate approved cleanup migration. Do not manually delete journal rows. No automatic rollback.
- Record redacted evidence:
  - P0-A project PostgreSQL version; development is verified at 17.12, staging/production are separate;
  - role attributes and membership before/during/after;
  - schema/object/journal owners;
  - RLS/force flags and policy list;
  - grants/default privileges;
  - runner identity, advisory-lock result, migration hash, journal rows;
  - lock/failure/idempotency results;
  - runtime negative results;
  - Data API setting/status;
  - secret rotation/cleanup and no-live-session evidence.

**Exit:** P0-A-G6 evidence; no patient tables; no deployment.

## 10. Acceptance criteria

P0-A is accepted only if:

- P0-A project PostgreSQL version is recorded and is 17.12; if it differs, stop and update the plan;
- PG17 membership uses `admin_option = false`, `inherit_option = false`, `set_option = true`;
- staging and production versions are not assumed and must be verified before their use;
- bootstrap identity is dedicated or the platform limitation is documented and restricted;
- roles have the approved attributes and memberships;
- `dhoip` and `drizzle` are owned by `dhoip_owner`;
- `dhoip_migrator` has no standing owner membership before/after the window;
- timed grant, `SET ROLE`, migration, verification, revoke are all evidenced;
- the first migration has no bare `CREATE SCHEMA "dhoip"` and passes static checks;
- the runner uses same-session advisory lock and session-level `SET ROLE`;
- journal schema/table are owner-owned and inaccessible to runtime;
- synthetic probe has ENABLE and FORCE RLS and approved policy/grant;
- `dhoip_app` cannot assume owner or read the journal; it can use `SET LOCAL ROLE authenticated`;
- `auth.jwt()` exists and is executable by `authenticated`;
- Data API requests cannot reach `dhoip`/`drizzle`;
- lock contention, failure rollback, and idempotency pass;
- no secrets are printed/stored in source, `.local-work`, docs, or screenshots;
- no patient tables or real data were introduced;
- no Vercel/Clerk production configuration or deployment occurred.

Preview database isolation is a P0 environment design requirement. P0-A does not deploy Vercel
Preview and does not claim preview isolation is verified; that requires the separate preview
environment verification.

## 11. Rollback and recovery

- P0-A is isolated non-production; no production rollback is involved.
- Before migration, a failure requires: revoke membership, remove temporary credentials, and either
  fix forward or destroy/recreate the isolated project under approval.
- If a synthetic migration fails, the runner transaction rolls back; the journal does not advance.
  Fix forward or remove the temporary test migration before retry.
- If a synthetic migration succeeds, do not manually delete journal rows. Remove the probe with a
  separate approved cleanup migration or leave it in the isolated project.
- If the role or schema bootstrap is wrong, stop; do not mutate existing roles casually. Use the
  approved cleanup/recreate path.
- If ownership is wrong, do not use `ALTER ... OWNER` as a casual fix. Review and approve an ownership
  correction plan.
- If a secret is exposed: revoke/rotate the affected credential, revoke the membership, inspect
  access/logs, and record an incident.
- If Data API exposure is found: disable it, rotate keys if needed, verify again, and record the
  incident.
- No automatic rollback of applied migrations. No destructive production operation.

## 12. Explicit owner authorizations still required

1. Create the fresh non-production Supabase project (P0-A-G1).
2. Use the selected bootstrap identity and execute role/schema/default-privilege SQL (P0-A-G2).
3. Grant the timed `dhoip_owner` membership and execute the controlled synthetic migration
   (P0-A-G3).
4. Run the synthetic failure/lock tests (P0-A-G5).
5. Change the Supabase Data API setting and run the anon verification (P0-A-G4).
6. Revoke membership, rotate/cleanup credentials, and remove/retain the synthetic probe (P0-A-G6).
7. Approve Gate 3/4/5 evidence and close P0-A (P0-A-G7).
8. Any production data, Vercel/Clerk production configuration, deployment, or patient persistence is
   outside P0-A and requires separate approval.

## 13. Related documents

- [`PRODUCTION_FOUNDATION_P0.md`](PRODUCTION_FOUNDATION_P0.md)
- [`STAGE_B_DATABASE_SECURITY_REMEDIATION.md`](STAGE_B_DATABASE_SECURITY_REMEDIATION.md)
- [`STAGE_B_DATABASE_SECURITY_SPIKE.md`](STAGE_B_DATABASE_SECURITY_SPIKE.md)
- [`../00-governance/STATUS_AND_APPROVAL.md`](../00-governance/STATUS_AND_APPROVAL.md)
- [`../00-governance/CONFLICT_REGISTER.md`](../00-governance/CONFLICT_REGISTER.md)
- [`../00-governance/V1_0_DECISION_AND_APPROVAL_REGISTER.md`](../00-governance/V1_0_DECISION_AND_APPROVAL_REGISTER.md)
