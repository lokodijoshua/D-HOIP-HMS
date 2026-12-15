# D-HOIP Production Foundation P0

**Status:** PROPOSED DESIGN; OWNER-APPROVED DIRECTION FOR R-01..R-05 AND PREVIEW ISOLATION;
P0-A-G0 OWNER-APPROVED — REVIEW ONLY; G1 PREPARATION AUTHORIZED; G1 NOT APPROVED OR EXECUTED;
IMPLEMENTATION AND VERIFICATION OPEN; EXECUTION NOT AUTHORIZED. Not a Gate 3/4/5 approval, and not
authorization to create database roles, execute SQL, apply migrations, configure
Supabase/Clerk/Vercel, deploy, or use real patient data.

**Prepared:** 2026-11-26.
**Updated:** 2026-11-27 for PostgreSQL 17.12 development-environment verification.
**Target review date:** 2026-11-27.
**Repository:** `C:/Projects/DHOIP-V1.0-Worktree`
**Branch:** `feature/v1.0-patient-registry-encounter`
**Baseline commit:** `0a01240`
**Related design:** `docs/02-architecture/STAGE_B_DATABASE_SECURITY_REMEDIATION.md`

**P0-A plan:** `docs/02-architecture/P0_A_IMPLEMENTATION_PLAN.md`

**Verified development database:** PostgreSQL `17.12` (`server_version_num` `170012`,
`aarch64-unknown-linux-gnu`), development Supabase project only. Staging and production remain
unverified.

## 0. Decision status

These are owner-approved directions. They are not implementation evidence and do not authorize
execution.

| Decision | Approved direction | Implementation / verification | Execution authorization |
|---|---|---|---|
| R-01 | `dhoip_migrator` receives `dhoip_owner` membership only for an approved migration window; revoke after successful execution and verification | Open; test grant/revoke and revocation behavior | Not authorized |
| R-02 | Use a dedicated, controlled bootstrap administrator where Supabase supports it; otherwise document the exact platform limitation and restrict the Supabase administrative identity to bootstrap operations | Open; Supabase constraint verification required | Not authorized |
| R-03 | Pre-create `dhoip` and `drizzle` schemas owned by `dhoip_owner`; normalize the first generated migration so it does not perform an unauthorized bare `CREATE SCHEMA` | Open; migration normalization and static check required | Not authorized |
| R-04 | Store migration credentials in a dedicated CI/operations secret store, separate from Vercel runtime environment variables | Open; secret store and rotation procedure required | Not authorized |
| R-05 | Deny Supabase Data API exposure of both `dhoip` and `drizzle`; verify through the dashboard and an unauthenticated request | Open; verification evidence required | Not authorized |
| Preview isolation | Use an isolated preview database environment; preview deployments must not share unrestricted mutable data with staging or production | Open; exact preview database mechanism required | Not authorized |

**Gate status:** Gate 3, Gate 4, and Gate 5 remain BLOCKED. P0-A is prepared but not authorized to
execute.

**Version blocker status:**

| Scope | Status | Evidence / remaining action |
|---|---|---|
| Development Supabase project | **CLOSED** | Read-only owner-supplied result: PostgreSQL `17.12`, `server_version_num` `170012`, `aarch64-unknown-linux-gnu`, recorded 2026-11-27 |
| Staging | **RETAINED** | Version and membership semantics must be verified in the staging project before any PG17-specific SQL |
| Production | **RETAINED** | Version and membership semantics must be verified in the production project before any PG17-specific SQL |
| P0-A fresh non-production project | **RETAINED** | Re-run the read-only version query in the P0-A project and record its own result before execution |

All other blockers in §13.1 remain open. Closing the development-project version uncertainty does not
close any gate, authorize SQL, or establish staging or production compatibility.

## 1. Purpose and scope

P0 resolves the technical uncertainty that blocks safe persistent patient data:

- the three-role PostgreSQL model;
- PostgreSQL 17.12 development verification and PG17 migration-role membership semantics, with
  staging/production versions verified separately;
- the exact controlled migration execution mechanism;
- separation of runtime and migration credentials;
- the Vercel/Supabase/Clerk environment model;
- the Supabase Data API decision;
- secret ownership and rotation;
- migration verification, rollback, and security evidence.

P0 does **not** implement patient persistence, patient tables, department configuration, encounters,
Increment 2B, Vercel deployment, or Supabase/Clerk configuration.

## 2. Architecture and trust boundaries

### 2.1 Trust boundaries

```text
Browser
  -> Vercel Next.js application
     -> Clerk server-side session verification
     -> D-HOIP employee link / permission boundary (future)
     -> Supabase PostgreSQL as dhoip_app
        -> transaction-local claims
        -> SET LOCAL ROLE authenticated
        -> forced RLS
        -> approved table policies

Operator / approved migration runner
  -> MIGRATION_DATABASE_URL only
  -> Supabase PostgreSQL as dhoip_migrator
     -> SET ROLE dhoip_owner
     -> controlled DDL and migration journal
     -> never reachable from application runtime
```

### 2.2 Boundary rules

1. The Vercel application never receives `MIGRATION_DATABASE_URL`.
2. `dhoip_app` is the only application runtime database identity.
3. `dhoip_migrator` is used only by the approved migration runner and never by Next.js.
4. `dhoip_owner` is non-login and is reached only through `SET ROLE` by the migrator.
5. The Supabase Data API is not a D-HOIP application access path.
6. Clerk is the authentication provider; D-HOIP owns employee, role, permission, and scope data.
7. No Supabase Auth identity, `auth.uid()`, service-role key, or anon key is used for application
   authorization.
8. No real patient data is used in P0.

## 3. Three-role PostgreSQL design

### 3.1 Role catalog

| Attribute | `dhoip_app` | `dhoip_owner` | `dhoip_migrator` |
|---|---|---|---|
| Purpose | Application runtime | Object owner | Controlled migrations |
| LOGIN | Yes | **No** | Yes |
| SUPERUSER | No | No | No |
| CREATEDB | No | No | No |
| CREATEROLE | No | No | No |
| INHERIT | **No** | No | **No** |
| BYPASSRLS | **No** | **No** | **No** |
| Owns D-HOIP objects | No | **Yes** | No |
| Membership | `authenticated` (permanent) | none | `dhoip_owner` (time-boxed migration window; no admin option) |
| Direct D-HOIP table privileges | None; uses `SET LOCAL ROLE authenticated` | Owner privileges | None; uses `SET ROLE dhoip_owner` |
| Credential location | Vercel runtime secret store | No login credential | Migration secret store / controlled CI |
| Used by | Next.js runtime | Only via migrator `SET ROLE` | Migration runner only |

### 3.2 Required role behavior

- `dhoip_app` is `LOGIN NOINHERIT NOBYPASSRLS`, non-owner, and a member of `authenticated`.
- The application opens a transaction, sets transaction-local claims, executes
  `SET LOCAL ROLE authenticated`, performs the protected query, and commits or rolls back.
- `dhoip_owner` is `NOLOGIN NOINHERIT NOBYPASSRLS`; it owns the `dhoip` schema and all D-HOIP
  objects, plus the private migration journal schema.
- `dhoip_migrator` is `LOGIN NOINHERIT NOBYPASSRLS`; it receives membership in `dhoip_owner` only
  for an approved migration window, without an admin option, and cannot create roles or databases.
  It has no standing owner membership outside that window.
- `dhoip_migrator` does not own objects directly. During the approved window, the migration runner
  must execute `SET ROLE dhoip_owner` before any DDL or journal-table creation. After verification,
  the bootstrap administrator revokes the owner membership.
- `NOINHERIT` does **not** automatically grant owner privileges. Ownership is assumed only through
  the explicit `SET ROLE dhoip_owner` performed by the controlled runner.

### 3.3 Prohibited combinations

The bootstrap and verification must reject:

- `dhoip_app` owning the schema or any table;
- `dhoip_app` being able to `SET ROLE dhoip_owner` or any administrative role;
- `dhoip_owner` being loginable, superuser, or `BYPASSRLS`;
- `dhoip_migrator` owning schema objects directly;
- any D-HOIP role holding `BYPASSRLS` or `SUPERUSER`;
- `authenticated`, `anon`, `service_role`, `authenticator`, or platform administrative roles owning
  D-HOIP objects;
- runtime access to the migration journal schema;
- `MIGRATION_DATABASE_URL` appearing in the application runtime or `NEXT_PUBLIC_` variables.

### 3.4 Bootstrap responsibilities

#### 3.4.1 Permanent bootstrap (R-02, R-03)

Use a dedicated, controlled bootstrap administrator where Supabase supports one. If the platform
requires a Supabase administrative identity, record the exact limitation and restrict that identity
to bootstrap operations only. The bootstrap identity is never the application runtime, never the
migration runner, and never used for patient-data operations.

The permanent bootstrap creates the roles, the application's permanent membership in
`authenticated`, the pre-created `dhoip` and `drizzle` schemas owned by `dhoip_owner`, and the default
privilege hardening. It does **not** grant `dhoip_migrator` a standing membership in
`dhoip_owner`.

Default-privilege statements must be executed as `dhoip_owner`. If the dedicated bootstrap identity is
not a superuser/platform administrator able to `SET ROLE dhoip_owner`, use an approved platform-admin
session or a narrowly scoped bootstrap-only membership in `dhoip_owner`, and revoke it after the
default-privilege setup. This bootstrap-only membership is **separate from R-01** and must never be
combined with, substituted for, or left in place as the migration-window membership. It is evidenced
as its own privilege operation, executed only after the roles and schemas exist and only for the
default-privilege setup (see the bootstrap-only statement after the reviewed bootstrap SQL plan).

Passwords are set only through the approved secret process. They are not written into this document,
SQL, source control, command history, or shell history.

Reviewed bootstrap SQL plan (STATE-CHANGING; not executed by this design):

```sql
-- STATE-CHANGING — reviewed bootstrap plan only.
-- Roles: passwords are set only through the approved secret process.
CREATE ROLE dhoip_app LOGIN NOINHERIT NOBYPASSRLS
  NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE dhoip_owner NOLOGIN NOINHERIT NOBYPASSRLS
  NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE dhoip_migrator LOGIN NOINHERIT NOBYPASSRLS
  NOSUPERUSER NOCREATEDB NOCREATEROLE;

-- PostgreSQL 17.12 verified for the development project only.
-- Staging and production must verify their version before using this syntax.
GRANT authenticated TO dhoip_app WITH INHERIT FALSE, SET TRUE;

-- Pre-created schemas, owned by the non-login owner (R-03).
CREATE SCHEMA IF NOT EXISTS dhoip AUTHORIZATION dhoip_owner;
CREATE SCHEMA IF NOT EXISTS drizzle AUTHORIZATION dhoip_owner;

REVOKE ALL ON SCHEMA dhoip, drizzle FROM PUBLIC;
GRANT USAGE ON SCHEMA dhoip TO authenticated;
-- No runtime or migrator grants on the journal schema.

-- Default privilege hardening, performed while acting as dhoip_owner.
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

-- Deliberately absent: no permanent GRANT dhoip_owner TO dhoip_migrator.
```

The development project is verified as PostgreSQL 17.12, which supports this membership syntax. This
does not establish the staging or production version; verify each environment before using the same
grant.

The `drizzle` schema is private migration metadata. It is not a D-HOIP application schema and must
not be exposed through the Data API or granted to runtime roles.

If default-privilege setup requires it, the bootstrap-only membership is a separate, narrowly scoped
privilege operation:

```sql
-- BOOTSTRAP-ONLY — separate from R-01; requires explicit bootstrap authorization.
-- PostgreSQL 17.12 development semantics; staging/production must verify their version first.
-- Execute only after the roles and schemas above exist.
GRANT dhoip_owner TO <bootstrap_identity> WITH INHERIT FALSE, SET TRUE;

-- Act as dhoip_owner only for the default-privilege statements in this subsection.
-- Then revoke the bootstrap-only membership and verify zero rows with the §4.2 membership query
-- (substituting <bootstrap_identity> for 'dhoip_migrator').
REVOKE dhoip_owner FROM <bootstrap_identity>;
```

#### 3.4.2 Timed migration membership (R-01)

The bootstrap administrator, not the migration runner, opens the approved migration window:

```sql
-- STATE-CHANGING — migration-window grant only; requires explicit owner authorization.
-- PostgreSQL 17.12 development semantics; staging/production must verify their version first.
GRANT dhoip_owner TO dhoip_migrator WITH INHERIT FALSE, SET TRUE;
```

The migration runner must fail closed if this membership is absent. It must not grant membership to
itself. In the same PostgreSQL session, after acquiring the advisory lock, the runner executes the
explicit role switch:

```sql
SET ROLE dhoip_owner;
```

After successful migration and verification:

```sql
-- STATE-CHANGING — revoke after successful migration and verification.
REVOKE dhoip_owner FROM dhoip_migrator;
```

Verify that the membership no longer exists using the query in §4.2; the expected result is zero rows.

The revocation does not retroactively change the current role of an already-open session. The runner
must close its migration connection before revocation is verified, and the operator must verify that
no `dhoip_migrator` session remains with an owner role. Do not terminate unrelated sessions without
approval. Verify that the membership is absent and that a new migration connection cannot execute
`SET ROLE dhoip_owner`.

#### 3.4.3 Bootstrap identity constraints (R-02)

- Preferred: a dedicated, controlled bootstrap login with only the privileges needed for role and
  schema bootstrap.
- If Supabase requires `postgres` or another platform identity for role/schema bootstrapping, the
  exact limitation must be recorded in the P0-A evidence. That identity is used only for the approved
  bootstrap steps, never for application runtime, never for routine migrations, and never exposed to
  Vercel or application configuration.
- The bootstrap identity's credentials are held in the approved platform/secret store and rotated
  under the operations procedure.
- The bootstrap identity does not run patient-data queries or application workloads.

### 3.5 Runtime request path

```text
Clerk server-side session
  -> verified Clerk subject only
  -> transaction on DATABASE_URL as dhoip_app
  -> transaction-local request.jwt.claims / request.jwt.claim.sub
  -> SET LOCAL ROLE authenticated
  -> employee-link lookup under RLS
  -> permission/scope check
  -> protected operation under forced RLS
  -> commit or rollback
```

The runtime role does not become the owner, does not use the migration URL, and does not see the
journal schema.

### 3.6 Residual risks

- The runtime database credential can set arbitrary transaction claims and `SET ROLE authenticated`;
  credential custody, network restriction, and non-exposure remain controls, not cryptographic proof.
- `dhoip_owner` owns objects and could alter or disable RLS. It is non-login and reachable only through
  the migrator, so the migrator credential is highly privileged.
- R-01 approves time-boxed `dhoip_migrator -> dhoip_owner` membership, not standing membership.
  Revocation must be verified after closing the migration connection; an existing session does not
  lose its already-assumed role automatically.
- The platform administrator (`postgres`) can bypass platform controls and must remain outside the
  application and migration paths.
- Default-privilege drift must be prevented and verified.
- Durable audit for provisioning, revocation, and DDL does not exist until M5.

These risks are inherited from the Stage B remediation and are not closed by the P0 design.

## 4. PostgreSQL 17 version and membership semantics

### 4.1 Verified development version

**Development project verified: PostgreSQL 17.12.**

The owner supplied this read-only result on 2026-11-27:

| Fact | Value |
|---|---|
| PostgreSQL | 17.12 |
| `server_version_num` | 170012 |
| Platform | aarch64-unknown-linux-gnu |

This verifies the development Supabase project only. Staging and production must be verified before
their use; do not copy this version assumption or the PG17-specific SQL to them without that check.
The P0-A fresh non-production project must also run the read-only query and record its own result. If
the P0-A project is not PostgreSQL 17.12, stop and update the plan before executing PG17-specific SQL.

```sql
-- READ-ONLY
select version(), current_setting('server_version_num');
```

Do not record database URLs, credentials, project secrets, or patient data.

### 4.2 PostgreSQL 17 membership semantics

R-01 uses the PostgreSQL 17 membership option that prevents inheritance but permits an explicit
role switch:

```sql
GRANT dhoip_owner TO dhoip_migrator WITH INHERIT FALSE, SET TRUE;
```

The migrator does not inherit owner privileges. In the same PostgreSQL session, it explicitly
switches role after acquiring the advisory lock:

```sql
SET ROLE dhoip_owner;
```

Verify the membership with PostgreSQL 17's `pg_auth_members` fields:

```sql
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

Expected during the approved migration window: one row with `admin_option = false`,
`inherit_option = false`, and `set_option = true`. After revocation, the query must return zero rows.

R-01 is owner-approved: `dhoip_migrator` membership in `dhoip_owner` exists only for the approved
migration window. Verification must cover the grant, the successful `SET ROLE`, migration and
verification, the revoke, the absence of membership afterward, and the absence of a live migration
session still holding the owner role. There is no standing membership.

`dhoip_app` must also be verified to have permanent membership in `authenticated` with
`admin_option = false`, `inherit_option = false`, and `set_option = true`, permitting
`SET LOCAL ROLE authenticated`.

## 5. Migration execution mechanism

### 5.1 Findings from the installed tooling

Local package inspection of the pinned versions produced these findings:

- Drizzle Kit is `0.31.11`; Drizzle ORM is `0.45.4`; `postgres` is `4.1.1`.
- Drizzle Kit's configuration exposes connection credentials and migrations table/schema/prefix but
  no connection-initialization or `SET ROLE` hook:
  `node_modules/drizzle-kit/api.d.ts:361-381`.
- Drizzle ORM provides a programmatic migrator:
  `node_modules/drizzle-orm/postgres-js/migrator.d.ts` and
  `node_modules/drizzle-orm/postgres-js/migrator.js`.
- The PostgreSQL migrator creates the migrations schema and journal table **before** entering the
  migration transaction:
  `node_modules/drizzle-orm/pg-core/dialect.js:45-71`.
- Drizzle Kit generates a bare `CREATE SCHEMA "name";` statement for a new schema:
  `node_modules/drizzle-kit/api.mjs:15090`.
- Drizzle Kit's RLS generation emits `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` but does not
  generate `FORCE ROW LEVEL SECURITY`:
  `node_modules/drizzle-kit/api.mjs:13053-13059`.

Consequences:

1. The Drizzle Kit `migrate` CLI alone cannot safely establish `dhoip_owner`; a controlled runner is
   required.
2. `SET LOCAL ROLE dhoip_owner` is insufficient because the journal schema/table creation occurs
   outside the migrator's transaction. The runner must execute **session-level**
   `SET ROLE dhoip_owner` on the single migration connection before calling the ORM migrator.
3. The first generated migration's bare schema creation must be reviewed/normalized because the
   bootstrap owns the schemas.
4. `FORCE ROW LEVEL SECURITY` must be added by explicit reviewed SQL; it cannot be assumed from
   Drizzle's `enableRLS()`.

### 5.2 Controlled migration runner

Proposed runner location (future implementation): `scripts/db/migrate.ts`.

Exact algorithm:

1. Refuse to run unless `MIGRATION_DATABASE_URL` is set and differs from `DATABASE_URL`.
2. Open one direct or session-pooled connection as `dhoip_migrator` with `max: 1` and
   `prepare: false`; never use the application runtime URL or a transaction pooler.
3. Acquire a session-level PostgreSQL advisory lock with a fixed D-HOIP migration key using
   `pg_try_advisory_lock`; fail closed if another migration holds it.
4. Execute `SET ROLE dhoip_owner` at session level. Do not use `SET LOCAL ROLE`.
5. Verify `session_user = dhoip_migrator` and `current_user = dhoip_owner`; abort if not.
6. Verify the `dhoip` and `drizzle` schemas exist and are owned by `dhoip_owner`; abort otherwise.
7. Verify the migration folder and preflight checks have passed.
8. Call the Drizzle ORM migrator:
   `migrate(drizzle(client), { migrationsFolder: "./drizzle", migrationsSchema: "drizzle", migrationsTable: "__drizzle_migrations" })`.
9. Run the read-only verification routine from section 11.
10. Release the advisory lock and close the connection in `finally`.

Illustrative shape, not implemented by this design:

```ts
// Future design sketch only.
const client = postgres(migrationUrl, { max: 1, prepare: false });
let locked = false;
try {
  const [lock] = await client`select pg_try_advisory_lock(${MIGRATION_LOCK_KEY}) as locked`;
  if (!lock.locked) throw new Error("Another migration is running");
  locked = true;
  await client.unsafe("SET ROLE dhoip_owner");
  // Verify session_user/current_user/server_version/schema ownership.
  const db = drizzle(client);
  await migrate(db, {
    migrationsFolder: "./drizzle",
    migrationsSchema: "drizzle",
    migrationsTable: "__drizzle_migrations",
  });
  // Run read-only verification.
} finally {
  if (locked) await client`select pg_advisory_unlock(${MIGRATION_LOCK_KEY})`;
  await client.end({ timeout: 5 });
}
```

The runner is not imported into the Next.js application. It is an operator/CI-only script.

### 5.3 Schema creation strategy

**Owner-approved direction (R-03):**

- The bootstrap administrator pre-creates `dhoip` and `drizzle` schemas with
  `AUTHORIZATION dhoip_owner`.
- `dhoip_owner` does not receive `CREATE` on the database.
- The first Drizzle-generated migration is reviewed and its bare `CREATE SCHEMA "dhoip";` statement
  is replaced with `CREATE SCHEMA IF NOT EXISTS "dhoip";` or removed. A static migration check fails
  if a bare `CREATE SCHEMA "dhoip";` remains.
- Later migrations create tables, indexes, sequences, functions, types, and policies inside the
  owner-owned schemas. The runner's session role ensures those objects are owned by `dhoip_owner`.

**Not selected:** temporary database `CREATE` for `dhoip_owner`. The pre-created-schema direction
avoids that standing/temporary database privilege.

Implementation and verification remain open: the first migration normalization, static check,
ownership verification, and non-production rehearsal must be completed under separate authorization.

### 5.4 Journal schema and table

- Journal schema: `drizzle`.
- Journal table: `__drizzle_migrations`.
- Owner: `dhoip_owner`.
- Runtime access: none.
- Data API exposure: denied.
- The ORM migrator creates `drizzle`/journal if absent; the bootstrap pre-creates them to avoid
  requiring database `CREATE`. The migrator's `CREATE SCHEMA IF NOT EXISTS drizzle` becomes a no-op.
- The journal table is operational metadata, not patient data.

### 5.5 Transaction boundaries, ordering, and idempotency

- The ORM migrator reads the journal's latest `created_at`, then applies all pending migrations in
  one PostgreSQL transaction and inserts the journal rows in the same transaction.
- PostgreSQL DDL is transactional; a failed migration rolls back the pending migration statements
  and journal inserts.
- The journal schema/table creation occurs before that transaction. It is idempotent (`IF NOT
  EXISTS`) but is not part of the migration transaction; the advisory lock covers it.
- Migration ordering follows the Kit-generated `meta/_journal.json` and folder order.
- Applied migration files must never be edited after application.
- No `drizzle-kit push` in production. No `drizzle-kit migrate` CLI as the production migration
  mechanism.
- A migration must not contain non-transactional DDL such as `CREATE INDEX CONCURRENTLY` in the
  initial transactional path. Large-index or other non-transactional work needs a separate approved
  design.
- The runner must be serialized by the advisory lock; the ORM migrator has no built-in lock.

### 5.6 Migrations and security SQL

Drizzle schema definitions may declare `pgSchema`, `pgPolicy`, and `enableRLS()`. They do not
provide everything required:

- `FORCE ROW LEVEL SECURITY` must be explicit reviewed SQL.
- Table/sequence/function grants and default-privilege hardening must be explicit reviewed SQL.
- Role creation/alteration must not be placed in application migrations; roles are bootstrap-only.
- The migration authoring policy must reject `CREATE ROLE`, `ALTER ROLE`, `DROP ROLE`,
  `DISABLE ROW LEVEL SECURITY`, `NO FORCE ROW LEVEL SECURITY`, `GRANT ... TO anon/public/
  service_role`, and destructive statements without an explicit approved rollback plan.

## 6. Runtime and migration environment contract

### 6.1 Environment variables

| Variable | Environment | Consumer | Secret | Rule |
|---|---|---|---|---|
| `DATABASE_URL` | Local, Preview, Staging, Production | Next.js runtime | Yes | Dedicated `dhoip_app`; never used for migrations |
| `MIGRATION_DATABASE_URL` | Controlled CI/operations migration job; optionally an approved local migration shell | Migration runner only | Yes | Dedicated `dhoip_migrator`; credential in the dedicated CI/ops secret store; never in Vercel runtime, never in `NEXT_PUBLIC_`, never in `.env.local` |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Local, Preview, Staging, Production | Browser/Clerk | Public | Environment-specific Clerk value; not a secret |
| `CLERK_SECRET_KEY` | Local, Preview, Staging, Production | Server only | Yes | Environment-specific; never exposed to the browser |
| `NEXT_PUBLIC_APP_URL` | Preview, Staging, Production | Browser/server URL construction | Public | Exact environment URL; no secret |
| Supabase project URL/anon key | Not an application dependency; P0-A Data API verification shell only | Verification operator | Yes for the key | Never used for authentication or the application; never stored in repository or Vercel app configuration |
| Supabase service-role key | Never in application | None | Yes | Prohibited in application, Preview, and client code |
| `STAGE_B_LIVE_TESTS` | Local/CI test shell only | Vitest live suite | No | Synthetic probe only; never production |

`.env.example` should eventually document placeholder names only. It must not contain real values.
R-04 is owner-approved: `MIGRATION_DATABASE_URL` is held in a dedicated CI/operations secret store,
separate from Vercel runtime variables. It must not be loaded by the Next.js runtime and must not be
stored in `.env.local`. The migration credential is retrieved only for an approved migration job and
is removed from the ephemeral process after the job.

### 6.2 Environment separation

| Environment | Application | Database | Authentication | Data |
|---|---|---|---|---|
| Local | Local Next.js | Development Supabase | Clerk development | Synthetic only |
| Preview | Protected Vercel Preview | Dedicated preview database/branch; no production data; migration lane separate | Clerk development | Synthetic only; no shared unrestricted mutable data |
| Staging/UAT | Protected staging deployment | Dedicated staging Supabase | Clerk staging | Synthetic/UAT only |
| Production | Vercel production | Production Supabase | Clerk production | Real data only after all approvals |

Preview isolation is owner-approved direction: use an isolated preview database environment. Preview
deployments must not share unrestricted mutable data with staging or production. The baseline is a
dedicated preview Supabase project/database with synthetic data, controlled reset, protected Vercel
Preview access, and a controlled CI/operations migration lane.

A Supabase branch or per-preview database/schema mechanism may be used only if separately validated
and approved. The exact mechanism is a P0-A/infrastructure plan detail, not an authorization to
share one mutable database across unrestricted preview deployments.

### 6.3 Next.js environment loading

- Local runtime uses `.env.local` for runtime variables only.
- Migration variables are injected into a separate migration shell/CI process from an approved
  secret store.
- Vercel Preview, Staging, and Production have separate environment variables.
- No server secret is prefixed `NEXT_PUBLIC_`.
- The application build must not run migrations.
- The custom migration runner must not be imported into the Next.js bundle.

## 7. Drizzle migration configuration and scripts design

### 7.1 Future config

The migration tooling should use `MIGRATION_DATABASE_URL` and the `drizzle` journal schema:

```ts
// Future design sketch; not implemented in P0.
export default defineConfig({
  schema: "./src/server/db/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.MIGRATION_DATABASE_URL! },
  schemaFilter: ["dhoip"],
  migrations: {
    schema: "drizzle",
    table: "__drizzle_migrations",
  },
  strict: true,
  verbose: true,
});
```

The existing Stage B `drizzle.config.ts` currently targets `stage-b-schema.ts` and uses
`DATABASE_URL`; that configuration must not be reused for production migrations.

### 7.2 Future scripts

Proposed scripts, subject to approval and a separate implementation increment:

| Script | Purpose | Constraints |
|---|---|---|
| `db:generate` | Run Drizzle Kit generate | Does not connect; uses migration config; no runtime credentials |
| `db:check` | Static scan of migration SQL | Reject bare `CREATE SCHEMA "dhoip"`, role DDL, RLS weakening, public/anon/service-role grants, destructive statements without approval markers |
| `db:migrate` | Run the controlled migration runner | Requires `MIGRATION_DATABASE_URL`; session role owner; advisory lock; no app import |
| `db:verify` | Run read-only catalog/security verification | No DDL; checks owners, RLS, grants, journal, version |
| `db:rollback` | Controlled forward-fix/rollback procedure | Requires explicit approval; no automatic down; backup/PITR first |

No package dependency is added by P0. These scripts are future implementation work.

### 7.3 Migration authoring rules

1. Generate SQL with Drizzle Kit; review every statement.
2. Normalize the first bare `CREATE SCHEMA "dhoip";` because bootstrap owns the schema.
3. Every protected application table must have `ENABLE` and `FORCE ROW LEVEL SECURITY` in reviewed
   SQL.
4. Add explicit grants/default privileges; do not rely on owner defaults.
5. No role creation or alteration in application migrations.
6. No `drizzle-kit push`; no automatic production schema synchronization.
7. No applied-migration edits; use a new migration.
8. Destructive changes require a backup/PITR plan, a reviewed forward-fix, and named approval.
9. Do not use non-transactional DDL in the initial transactional migration path.

## 8. Vercel environment and release design

### 8.1 Matrix

| Concern | Local | Preview | Staging/UAT | Production |
|---|---|---|---|---|
| Next.js | Local dev server | Vercel Preview | Vercel staging | Vercel production |
| Database | Dev Supabase | Dedicated isolated preview project/database (branch optional only if approved) | Staging Supabase | Production Supabase |
| Clerk | Development app | Development app | Staging app | Production app |
| Runtime `DATABASE_URL` | `dhoip_app` dev | Preview `dhoip_app` | Staging `dhoip_app` | Production `dhoip_app` |
| Migration lane | Approved local migration shell | Controlled CI/operations job | Controlled CI/operations job | Controlled CI/operations job |
| `MIGRATION_DATABASE_URL` | Dedicated CI/ops secret store, ephemeral shell | Dedicated CI/ops secret store | Dedicated CI/ops secret store | Dedicated CI/ops secret store |
| Data | Synthetic | Synthetic | Synthetic/UAT | Real only after approvals |
| Migration policy | Dev only | Serialized, isolated | Serialized, approved | Serialized, backup, named approval |
| Deployment protection | N/A | Vercel protection/SSO/password | Staging protection | Production access control |

### 8.2 Deployment and migration sequencing

- Never run migrations in the Vercel build or application runtime.
- Run the migration runner from a controlled operator/CI environment with the migration secret.
- Use expand/contract migrations: additive/compatible changes first, app deployment second, destructive
  contract changes only after compatibility and approval.
- Apply migrations before a compatible application deploy; verify; deploy; smoke test.
- Roll back the Vercel deployment independently when needed.
- Database rollback is forward-fix or approved down-script; never automatic. Destructive changes need
  a backup/PITR point and explicit approval.
- Production migrations require a named release approval, a backup check, advisory-lock serialization,
  and the verification matrix.

### 8.3 Vercel environment requirements

- Separate Vercel environments for Preview, Staging, and Production.
- Preview and staging use synthetic data and protected deployments.
- Production uses separate Clerk and Supabase configuration.
- No production database URL, Clerk secret, or migration URL in Preview.
- Deployment promotion to production is a separate approved action.
- Vercel rollback is deployment-level; database compatibility is decided by the migration design.

## 9. Supabase Data API exposure decision

**Owner-approved decision (R-05):** deny Data API exposure for both `dhoip` and `drizzle`; use the
server-side PostgreSQL path only. Implementation and verification remain open.

Required verification:

1. Confirm in the Supabase Dashboard that `dhoip` and `drizzle` are not in the exposed schema list.
2. Confirm no `anon`, `service_role`, or `authenticated` Data API access to D-HOIP tables beyond the
   approved server path.
3. Do not use Supabase Auth for staff identity.
4. Do not expose a service-role key to the browser or Vercel client configuration.
5. Test with an unauthenticated/anon API request that `dhoip` and `drizzle` are not reachable.
6. Record the dashboard setting and test evidence in the environment inventory.

The runtime `authenticated` role is used inside the transaction for RLS, not as a Data API
credential. The anon key, if used for verification, is used only in the approved verification shell
and is never placed in the application or repository.

## 10. Secret ownership and rotation

| Secret / setting | Owner | Store | Rotation | Prohibited |
|---|---|---|---|---|
| `DATABASE_URL` / `dhoip_app` password | Security + Operations | Vercel environment secret store | Scheduled and on incident | Git, `.env.example`, logs, browser, `.local-work` |
| `MIGRATION_DATABASE_URL` / `dhoip_migrator` password | DBA + Operations | Dedicated CI/operations secret store, separate from Vercel runtime | After each approved migration window and on incident/rotation schedule | Vercel runtime, `NEXT_PUBLIC_`, `.env.local`, Git, logs |
| Clerk secret key | Security + Identity administrator | Vercel server env / Clerk dashboard | Per Clerk policy and on incident | Browser, `NEXT_PUBLIC_`, Git, logs |
| Clerk publishable key | Security + Identity administrator | Vercel per environment | Per Clerk policy | Never treat as a secret; still environment-specific |
| Vercel/GitHub deployment tokens | Engineering | Vercel/GitHub secret stores | Per provider policy | Source, logs, client code |
| Bootstrap administrator credentials (R-02) | DBA + Security | Dedicated bootstrap identity or restricted platform-admin store | Per bootstrap window and on incident | Application runtime, Vercel, migration runner, browser |
| Supabase platform administration credentials | Platform/DBA | Platform admin only | Per provider policy; bootstrap operations only | Application runtime, Vercel, browser |
| Supabase service-role key | Security | Not used by the application | N/A | Application runtime, Vercel client env, repository |

No secrets may be recorded in `.local-work/`, committed to Git, printed in terminal output, or
included in evidence bundles or screenshots.

## 11. Migration verification and rollback

### 11.1 Verification matrix

Run read-only verification after bootstrap and after each migration:

| Check | Expected |
|---|---|
| Migration identity | `session_user = dhoip_migrator`; `current_user = dhoip_owner` |
| Server version | P0-A environment version recorded; development verified 17.12; staging/production separately verified |
| Role attributes | app/migrator `LOGIN NOINHERIT NOBYPASSRLS`; owner `NOLOGIN NOBYPASSRLS`; none superuser/createdb/createrole |
| Memberships | app permanently in `authenticated`; migrator in `dhoip_owner` only during the approved migration window; owner none; no admin option; PG17 `inherit_option = false`, `set_option = true` |
| Membership revocation | After the window: migrator has no `dhoip_owner` membership; no live migrator session retains the owner role |
| Bootstrap identity | Dedicated controlled identity, or documented Supabase limitation with platform identity restricted to bootstrap |
| Schema owners | `dhoip` and `drizzle` owned by `dhoip_owner` |
| Object owners | Tables, indexes, sequences, functions, types in `dhoip`/`drizzle` owned by `dhoip_owner`; no runtime/migrator ownership |
| RLS | `relrowsecurity` and `relforcerowsecurity` true on every protected application table |
| Policies | Approved policies only; no PUBLIC policy; runtime access only through `authenticated` |
| Grants | No PUBLIC/anon table access; `authenticated` only approved table grants; runtime no journal grants |
| Default privileges | No future PUBLIC/anon/authenticated table, sequence, or function privileges without explicit grant |
| Runtime identity | `dhoip_app` cannot `SET ROLE dhoip_owner`; cannot read journal; can `SET LOCAL ROLE authenticated` |
| Migrator identity | Cannot create roles/databases; can `SET ROLE dhoip_owner` only through membership; no table grants of its own |
| Claim/role lifecycle | Claims/role do not survive commit, rollback, or later transaction |
| Supabase helper | `auth.jwt()` exists and is executable by `authenticated`; no `auth.uid()` identity path |
| Data API | `dhoip`/`drizzle` not exposed; anon request denied |
| Preview isolation | Preview database/environment is separate from staging/production; no shared unrestricted mutable data |
| Migration lock | Concurrent runner fails or waits; no race |
| Migration journal | Owner-owned; hash/created_at recorded; idempotent rerun applies nothing |
| Migration failure | Pending migration transaction rolls back; journal not advanced |
| Pooling | Direct/session for migration; transaction-pooler runtime behavior validated before production |
| Backup/restore | Approved backup and restore drill for the environment |

### 11.2 Rollback procedure

1. Prefer forward-fix.
2. Before destructive migration, create/verify a backup/PITR point and record approval.
3. Apply destructive changes only with an approved migration and rollback plan.
4. If rollback is necessary:
   - remove/revert the application deployment first where compatible;
   - apply a reviewed down-script as `dhoip_owner` through the controlled runner, if safely
     reversible;
   - if not safely reversible, restore to the approved backup/PITR point and document data-loss
     implications;
   - verify catalogs, ownership, RLS, grants, and runtime behavior.
5. No automatic rollback; no `drizzle-kit` destructive push.
6. Record the incident, migration reference, backup reference, approver, and outcome.

## 12. Security test matrix

Planned tests for the subsequent implementation increment (not executed by P0):

| Area | Test |
|---|---|
| Role attributes | Verify app/migrator/owner attributes; reject superuser/BYPASSRLS/createdb/createrole |
| Membership | Verify app→authenticated and migrator→owner; PG17 `inherit_option = false`, `set_option = true`; no admin option |
| Ownership | Verify schema/table/index/sequence/function/type/journal owners |
| Runtime RLS | Positive/negative own-subject, cross-patient, cross-employee, inactive/revoked/unlinked denial |
| Policy scope | No PUBLIC policy; `authenticated` only; no bypass |
| Runtime role separation | `dhoip_app` cannot `SET ROLE dhoip_owner`; cannot read journal |
| Migrator separation | `dhoip_migrator` cannot create roles/databases; has no direct table grants; uses owner only in runner |
| Claims lifecycle | Claims/role cleared after commit/rollback and not visible in a later transaction |
| Migration lock | One migration runner at a time; second fails or waits |
| Migration failure | Failed migration rolls back; journal not advanced |
| Migration idempotency | Re-running applies nothing |
| Data API | Anon/unauthenticated request cannot reach `dhoip`/`drizzle` |
| Pooling | Runtime transaction-pooler validation; migration direct/session only |
| Restore | Backup restore drill and post-restore verification |
| Secret handling | No secrets in logs, client bundles, `.local-work`, docs, or screenshots |

## 13. Required approvals and blocked operations

### 13.1 Approval status

Owner-approved direction, with implementation and verification open:

- R-01 timed migration membership.
- R-02 dedicated controlled bootstrap identity, or documented platform limitation.
- R-03 pre-created `dhoip` and `drizzle` schemas with first-migration normalization.
- R-04 dedicated CI/operations migration secret store.
- R-05 denial of Data API exposure for `dhoip` and `drizzle`.
- Preview isolation using a separate preview database environment.
- **P0-A-G0:** OWNER-APPROVED — REVIEW ONLY on 2026-11-27; authorizes G1 preparation and read-only
  discovery only. It does not approve or execute G1 and does not authorize SQL, roles, schemas,
  credentials, configuration changes, deployment, or production work.

Still required before execution:

- Gate 3 (security and permissions) evidence for the role model, RLS, Data API, and secrets.
- Gate 4 (data model and migration) evidence for schema, migration, ownership, and rollback.
- Gate 5 (implementation readiness) for the P0-A increment.
- Project owner approval for the fresh non-production Supabase project and bootstrap actions.
- **RETAINED — staging and production PostgreSQL versions and membership semantics** verified before
  their use. The development project is CLOSED at PostgreSQL 17.12 (`server_version_num` 170012) for
  the development Supabase project only; staging and production remain unverified.
- **RETAINED — P0-A fresh non-production project version** recorded from its own read-only query
  before executing any PG17-specific SQL.
- Supabase confirmation of whether a dedicated bootstrap administrator can create roles/schemas, or
  the exact platform limitation requiring a restricted Supabase administrative identity.
- R-06 audit timing relative to first real provisioning.
- P0-A phase-by-phase execution authorization.
- Any production data, pilot, or deployment approval.

### 13.2 Blocked operations

Not authorized by P0:

- creating roles or schemas;
- executing SQL or migrations;
- configuring Supabase, Vercel, or Clerk;
- deploying to Preview, Staging, or Production;
- using real patient data;
- starting patient persistence, Increment 2B, or encounters;
- adding dependencies or application code.

## 14. Ordered implementation plan

The detailed, executable P0-A plan — including execution gates, proposed commands, SQL, acceptance
criteria, evidence, and rollback/recovery — is in
[`P0_A_IMPLEMENTATION_PLAN.md`](P0_A_IMPLEMENTATION_PLAN.md). It is prepared but not authorized.

### P0.1 — Record decisions and remaining approvals

R-01 through R-05 and preview isolation are owner-approved directions. Record development PostgreSQL
17.12, R-06 audit timing, the Supabase bootstrap-identity limitation if any, and the phase
authorizations. No execution.

### P0.2 — Verify the P0-A non-production PostgreSQL version and membership

In the approved fresh non-production Supabase project, run read-only version/role/membership checks.
Record the P0-A project version. Development is verified at PostgreSQL 17.12; if the P0-A project
differs, stop and update the plan. Use PostgreSQL 17 membership syntax with the explicit `SET ROLE`
and same-session requirement. No application tables.

### P0.3 — Bootstrap the non-production roles and schemas

Under the approved bootstrap identity, create the three roles, permanent app membership, `dhoip` and
`drizzle` schemas owned by `dhoip_owner`, and default privileges. Do not grant a standing migrator
membership and do not create patient tables. Verify the role/ownership matrix.

### P0.4 — Timed migration window, controlled runner, and static checks

Grant `dhoip_owner` to `dhoip_migrator` only for the approved window. Implement/run the controlled
runner, advisory lock, role/identity checks, Drizzle config split, first-migration normalization, and
static checks. Rehearse with a synthetic migration. Revoke the membership after verification. Do not
use patient data.

### P0.5 — Implement schema/RLS/grants verification

Add/run the verifier, FORCE-RLS authoring rules, default-privilege checks, runtime negative tests,
migration failure/lock tests, and restore procedure. Do not create patient tables yet.

### P0.6 — Establish Vercel/Supabase/Clerk environment separation

Configure protected Preview, Staging/UAT, and Production environment definitions without deploying
production. Preview uses a dedicated isolated preview database/environment. Migration credentials
remain in the dedicated CI/operations secret store. Define Data API denial and migration sequencing.

### P0.7 — Prepare Gate 3/4/5 evidence

Assemble role/ownership/RLS/Data API/secret/migration/rollback evidence for human review. Gate 5
remains blocked until approved.

### P0.8 — Persistent patient registry increment (separate approval)

Only after P0 is approved and verified: implement the persistent patient schema, hospital-ID
sequence, duplicate-review reference, audit, and repository replacement. This is not P0.

## 15. Smallest safe next increment

After P0 review and approval, the smallest safe implementation increment is:

**P0-A — Isolated non-production role/schema bootstrap and migration-runner verification.**

The detailed plan is in
[`P0_A_IMPLEMENTATION_PLAN.md`](P0_A_IMPLEMENTATION_PLAN.md). It covers:

- PostgreSQL 17.12 development verification and PG17 membership semantics, with staging/production
  versions verified separately;
- dedicated bootstrap identity or documented Supabase limitation;
- pre-created `dhoip`/`drizzle` schemas and ownership;
- timed `dhoip_owner` membership grant and post-verification revoke;
- controlled migration runner with same-session advisory lock and session-level `SET ROLE`;
- first-migration schema normalization and journal ownership;
- FORCE RLS, runtime role restrictions, grants, and Data API denial verification;
- synthetic migration, lock contention, failure rollback, cleanup, and credential teardown;
- acceptance criteria and recovery procedure.

P0-A does not create patient tables, deploy, or use real data. It requires phase-by-phase owner
authorization before any state-changing step.

## 16. Related documents

- [`P0_A_IMPLEMENTATION_PLAN.md`](P0_A_IMPLEMENTATION_PLAN.md)
- [`STAGE_B_DATABASE_SECURITY_REMEDIATION.md`](STAGE_B_DATABASE_SECURITY_REMEDIATION.md)
- [`STAGE_B_DATABASE_SECURITY_SPIKE.md`](STAGE_B_DATABASE_SECURITY_SPIKE.md)
- [`../00-governance/STATUS_AND_APPROVAL.md`](../00-governance/STATUS_AND_APPROVAL.md)
- [`../00-governance/CONFLICT_REGISTER.md`](../00-governance/CONFLICT_REGISTER.md)
- [`../00-governance/V1_0_DECISION_AND_APPROVAL_REGISTER.md`](../00-governance/V1_0_DECISION_AND_APPROVAL_REGISTER.md)
- [`../03-delivery/V1_0_MILESTONE_AND_DEPENDENCY_PLAN.md`](../03-delivery/V1_0_MILESTONE_AND_DEPENDENCY_PLAN.md)
- [`../06-design/REGISTRY_REGISTRATION_INCREMENT_2.md`](../06-design/REGISTRY_REGISTRATION_INCREMENT_2.md)
