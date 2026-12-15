# Supabase Production Setup Runbook

**Status:** preparation only. No Supabase project was contacted, no managed SQL or migration was
executed, and no role or setting was changed.

## 1. What is evidenced locally

- PostgreSQL 17.12 local disposable cluster.
- Migrations `0000_foundation`, `0001_foundation_security`, `0002_optimal_human_robot`,
  `0003_faulty_scorpion`, `0004_unknown_shotgun` replay successfully on a clean local database.
- 17 `dhoip` tables; 16 have ENABLE + FORCE ROW LEVEL SECURITY. `hospital_id_sequences` is the
  intentional non-row protection exception.
- Runtime tests connect as `dhoip_app` and use `SET LOCAL ROLE authenticated` with transaction-local
  claims.
- RLS and permission tests pass locally for patient, staff, department, encounter, consultation and
  audit tables.

This is **not** managed Supabase evidence.

## 2. Required role model

| Role | Purpose | Required attributes/constraints |
|---|---|---|
| `dhoip_app` | Next.js runtime login | `LOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE`; member of `authenticated`; must not own objects or set `dhoip_owner` |
| `authenticated` | Request-scoped capability role | Platform non-login role; granted USAGE/SELECT where approved; never owns objects |
| `dhoip_owner` | Object owner | `NOLOGIN NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE`; owns `dhoip`/`drizzle` and objects |
| `dhoip_migrator` | Controlled migration login | `LOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE`; timed or controlled membership in `dhoip_owner` |
| `postgres` | Platform/admin/bootstrap only | Never in the application runtime path |

Do not use a Supabase `service_role` key as the application runtime credential.

## 3. Feasibility status

### `dhoip_app`

Feasible only if the managed project provisions the role with the attributes above and grants the
migration-created privileges. The local trial proves the runtime SQL works when the role model
exists; it does not prove the platform will permit the role setup.

### `dhoip_owner` and `dhoip_migrator`

The migration files do **not** create roles. They require a prior controlled bootstrap. Previous
managed-bootstrap review found unresolved questions:
- whether an approved PA/superuser channel exists;
- who removes the implicit creator ADMIN grant;
- whether `ALTER SCHEMA` ownership can be performed by the available identity;
- whether the migrator can receive a timed SET-only owner membership;
- how the migrator password is stored and rotated.

Do not assume these are resolved.

### `authenticated` and Data API

`authenticated` is a Supabase platform role. The application depends on it but does not create it.
`authenticator` may be able to `SET ROLE authenticated` through the platform. Direct ACL checks do
not prove the Data API is disabled. The Supabase Data API must be configured to exclude `dhoip` and
`drizzle`; verify the dashboard and an unauthenticated request using an approved ephemeral key.
Never place the anon or service-role key in the application.

## 4. Migration procedure

The current source of truth is `drizzle/0000`-`0004`.

1. Approve the target project, environment, PostgreSQL version, backup/PITR state and migration
   window.
2. Open a read-only preflight; record role attributes, memberships, schema ownership, ACLs, RLS,
   policies and the Drizzle journal state.
3. Apply the reviewed migrations with `npm run db:migrate:status` and `npm run db:migrate`
   through the migration-only credential and timed owner window.
4. Do not run migrations in the Vercel build or application runtime.
5. Verify table ownership, RLS/FORCE RLS, grants, role memberships, Data API exclusion and the
   migration journal.
6. Revoke the timed owner membership.
7. Record redacted evidence and close the migration window.

The local `.local-work/managed-bootstrap` package is a separate preparation package; it is not a
substitute for managed execution approval. The untracked `database/` package is not the current
source of truth and must not be run blindly.

## 5. Connection model

| Purpose | Identity | Connection | Runtime |
|---|---|---|---|
| Next.js | `dhoip_app` | `DATABASE_URL`; TLS; managed pooler | Vercel server-side only |
| Migrations | `dhoip_migrator` | `MIGRATION_DATABASE_URL`; direct/session connection only, `session_user` must be `dhoip_migrator`; no `authenticator`/application pooler | Controlled migration job only |
| Bootstrap | PA/approved admin | `BOOTSTRAP_DATABASE_URL` | One-time operations only |

`src/server/db/client.ts` uses `max: 1`, `prepare: false`, and bounded idle/lifetime/connect
settings from `src/server/db/connection-options.ts`. Transaction-pooler compatibility with
`SET LOCAL ROLE authenticated` must be tested on the actual managed endpoint; do not assume it.

## 6. RLS and authorization

- Policies are permission-backed for patient, staff, department and clinical access.
- `FORCE ROW LEVEL SECURITY` is required on protected tables.
- `dhoip_owner` owns objects and is non-login; migration is explicit and controlled.
- Deactivation removes effective application access on the next protected request and requests Clerk
  session revocation; a revocation failure leaves the employee inactive and blocks reactivation.
- `patient_audit_events`, `clinical_audit_events`, `department_audit_events` and
  `employee_audit_events` are append-only by grants/policy; production retention/tamper evidence is
  not implemented.

## 7. Backups and recovery

Before any real data:
- approve backup frequency and retention;
- enable point-in-time recovery where the plan requires it;
- perform and record a restore drill into an isolated project;
- define RPO/RTO;
- record who can invoke restore and who approves it;
- verify no restore operation overwrites Production without approval.

## 8. First production administrator

Use the controlled CLI documented in `FIRST_PRODUCTION_ADMIN_RUNBOOK.md`. It requires a verified
Clerk user, the Clerk secret, a controlled `BOOTSTRAP_DATABASE_URL` and a unique employee number.
There is no public bootstrap route. It must run after the role/schema/migration state is verified.

## 9. Human approvals required

- Supabase project owner and platform administrator access.
- Database/security approval for role ownership and timed migrator membership.
- Backup/PITR and restore drill approval.
- Data API denial approval.
- Privacy/DPIA, retention, residency and processor approval.
- Migration SQL review and execution approval.




