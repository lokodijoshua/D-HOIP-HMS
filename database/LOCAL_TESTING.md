# Local PostgreSQL Integration Testing

**Status:** LOCAL VALIDATION COMPLETED on a disposable PostgreSQL 17.12 cluster. No production,
managed, or unidentified database has been contacted.
**Last evidence:** 2026-11-27.

## Verified local environment

- PostgreSQL 17.12 binaries: `C:\Program Files\PostgreSQL\17\bin`.
- PostgreSQL 18.7 at `C:\Program Files\PostgreSQL\18` is preserved and unchanged.
- Disposable cluster data directory:
  `C:\Users\USER\AppData\Local\Temp\opencode\dhoip-pg17\data`.
- Cluster log:
  `C:\Users\USER\AppData\Local\Temp\opencode\dhoip-pg17\postgres.log`.
- Listening address: `127.0.0.1` only.
- Port: `55432`.
- Authentication: SCRAM-SHA-256 for local and loopback TCP entries; no `trust` or `md5`.
- `password_encryption = 'scram-sha-256'`.
- `ssl = off` because this cluster is loopback-only and disposable.
- No Windows PostgreSQL service was registered.
- `psql`, `pg_ctl`, `initdb`, `pg_dump` and `postgres` are not on `PATH`; use absolute paths.

Superuser and test-role credentials are stored outside the repository with current-user read-only
ACLs. Password values are not recorded in this document, source files, or test output.

## Disposable cluster lifecycle

```powershell
$PGROOT = "$env:TEMP\opencode\dhoip-pg17"
$PGDATA = "$PGROOT\data"
$PGLOG  = "$PGROOT\postgres.log"

# Start
& "C:\Program Files\PostgreSQL\17\bin\pg_ctl.exe" `
  -D $PGDATA -l $PGLOG `
  -o "-p 55432 -c listen_addresses=127.0.0.1" start

# Status
& "C:\Program Files\PostgreSQL\17\bin\pg_ctl.exe" -D $PGDATA status

# Stop
& "C:\Program Files\PostgreSQL\17\bin\pg_ctl.exe" -D $PGDATA -m fast stop
```

The cluster remains running while the Phase 1 evidence is reviewed.

## Databases and roles

| Object | Purpose |
|---|---|
| `dhoip_test` | Manual SQL package deployment and live integration tests |
| `dhoip_test_drizzle` | Drizzle migration deployment for equivalence comparison |
| `authenticated` | NOLOGIN application session role |
| `anon` | NOLOGIN unauthenticated role |
| `dhoip_owner` | NOLOGIN object owner and policy owner |
| `dhoip_app` | LOGIN runtime role; NOBYPASSRLS; `SET ROLE authenticated` only |
| `dhoip_migrator` | LOGIN migration role; local timed `SET ROLE dhoip_owner` grant |
| `dhoip_provisioning_issuer` | LOGIN issuer role; only `issue_system_admin_receipt(...)` |
| `dhoip_provisioner` | LOGIN consumer role; only `provision_system_admin(...)` and status |

Verified role properties:

- `dhoip_app`: login, `noinherit`, `nobypassrls`, not superuser, no createdb/createrole.
- `dhoip_migrator`: login, `noinherit`, `nobypassrls`, not superuser, no createdb/createrole.
- `dhoip_provisioning_issuer` and `dhoip_provisioner`: login, `noinherit`, `nobypassrls`,
  not superuser, no createdb/createrole/replication, no outgoing memberships, and at
  most one exact platform-bootstrap incoming membership. They must exist before applying
  `drizzle/0005_second_admin_provisioning.sql`. The Stage 21 exact fixture (a
  non-superuser `postgres` created by `supabase_admin`) recorded
  `roleid=<provisioning role>, member=postgres, grantor=supabase_admin,
  ADMIN=true, INHERIT=false, SET=false`; only `supabase_admin` can revoke it.
  The generic live direction test uses a random non-superuser creator and proves
  the same edge/authority semantics, not the exact role names.
- `dhoip_owner`: nologin, `nobypassrls`, not superuser.
- `authenticated` and `anon`: nologin, `nobypassrls`.
- `dhoip_app` can `SET ROLE authenticated`.
- `dhoip_app` cannot `SET ROLE dhoip_owner`; PostgreSQL returns permission denied.
- `dhoip_migrator` has a local-only `SET ROLE dhoip_owner` membership for this disposable setup.

The `dhoip_owner` grant to `dhoip_migrator` must remain a timed migration-window operation in
staging and production; it is not part of the standing role bootstrap.

On an existing local database that predates migration 0005, apply
`database/12-second-admin-provisioning/00-provisioning-roles.sql` to add the two provisioning
roles without re-running the fresh-install bootstrap.

## Deployment sequence used

1. `00-preflight/01-preflight.sql` was reviewed as read-only.
2. `01-roles-and-privileges/01-bootstrap-roles.sql` was run as the local bootstrap administrator
   after creating `authenticated` and `anon`.
3. `02-schemas-and-extensions/01-schemas.sql` was run as the local bootstrap administrator.
4. Files `03` through `08` were run in documented order as `dhoip_migrator` with
   `SET ROLE dhoip_owner`.
5. `09-verification/01-patient-registry-verification.sql` was run read-only.
6. The Drizzle migrations `drizzle/0000_foundation.sql` and
   `drizzle/0001_foundation_security.sql` were applied to `dhoip_test_drizzle` through the same
   migration identity and `SET ROLE dhoip_owner` path.

## Equivalence evidence

`pg_dump --schema-only --no-comments` output from `dhoip_test` and `dhoip_test_drizzle` was
identical after normalising only PostgreSQL's random `\restrict` / `\unrestrict` guard tokens.

```text
Manual package lines:        899
Drizzle migration lines:     899
Normalised diff lines:       0
Normalised SHA-256:          f7c4f69480a716f40db5524df9524e24a03e0a2eebd5a89c4080c4997fad2d2d
```

The comparison included table definitions, constraints, indexes, policies, functions, ownership
and privileges. `npx drizzle-kit check` also passed.

## Verification results

- Patient tables `patients`, `patient_audit_events`, and `patient_submission_idempotency` are owned
  by `dhoip_owner`, with row-level security and forced row-level security enabled.
- Staff tables `departments`, `roles`, `permissions`, `role_permissions`, `employees`,
  `employee_roles`, and `employee_departments` are owned by `dhoip_owner`, with row-level security
  and forced row-level security enabled.
- `authenticated` has only the patient and staff privileges granted by the deployment package.
- `anon` and `PUBLIC` have no patient table privileges.
- `dhoip.allocate_hospital_id` is owned by `dhoip_owner` and executable by `authenticated`.
- Fresh deterministic counts: `employees = 0`; permission catalog = 11.
- No patient rows existed after deployment.

## Live integration test results

Run with the disposable database, restricted runtime role, separate admin role, and explicit
destructive-test opt-in:

```powershell
npm test -- --no-file-parallelism
```

Result:

```text
Test Files  13 passed | 1 skipped (14)
Tests       83 passed | 9 skipped (92)
Failed      0
```

The previously skipped 7 patient-registry database tests and 4 live staff identity tests now pass.
The remaining 9 skipped tests are the Stage B live tests, which require
`STAGE_B_LIVE_TESTS=1` and the Stage B probe schema; they were not executed in Phase 1.

Covered by the passing live tests:

- Patient persistence, hospital ID allocation, search and profile reload.
- Audit event persistence.
- Persistent duplicate detection at registration time.
- Idempotent replay for the same submission key.
- Concurrent same-identity registration with different keys.
- RLS and forced RLS on patient tables.
- Denial of patient reads without a subject claim.
- Denial of patient reads for inactive employees.
- Clerk subject to active employee mapping.
- Unprovisioned and inactive employee denial.
- Permission removal when the assigned role is deactivated.

Also passed:

```text
npm run typecheck     PASS
npm run build         PASS
git diff --check      PASS
npx drizzle-kit check PASS
```

## Environment variables

Use a local, ignored env file or process environment. Never commit real values. The runtime role must
remain `dhoip_app`; never use a superuser, owner, service-role, or `BYPASSRLS` credential for the
application.

```dotenv
DATABASE_URL=postgresql://dhoip_app:replace_with_password@127.0.0.1:55432/dhoip_test?sslmode=disable
MIGRATION_DATABASE_URL=postgresql://dhoip_migrator:replace_with_password@127.0.0.1:55432/dhoip_test?sslmode=disable
TEST_MIGRATION_DATABASE_URL=postgresql://dhoip_migrator:replace_with_password@127.0.0.1:55432/dhoip_test?sslmode=disable
TEST_DATABASE_URL=postgresql://dhoip_app:replace_with_password@127.0.0.1:55432/dhoip_test?sslmode=disable
TEST_DATABASE_ADMIN_URL=postgresql://postgres:replace_with_password@127.0.0.1:55432/dhoip_test?sslmode=disable
ALLOW_DESTRUCTIVE_DB_TESTS=1
```

- `DATABASE_URL` is the restricted runtime role.
- `MIGRATION_DATABASE_URL` is the exclusive migration connection and must authenticate directly as `dhoip_migrator`; it must differ from `DATABASE_URL`. No fallback to `DATABASE_URL`, `POSTGRES_URL`, `SUPABASE_DB_URL`, `authenticator`, or an application pooler is accepted. Direct or session-mode only; port `6543`, `pgbouncer=true`, and `pool_mode=transaction` are rejected before connecting, and the runner verifies session state survives one transaction. Non-loopback hosts must use `sslmode=verify-ca` or `verify-full`.
- `MIGRATION_EXPECTED_DATABASE` is required for `--apply` and must name the intended target.
- `TEST_MIGRATION_DATABASE_URL` is the migrator credential for the migration concurrency suite; it
  must point at the disposable cluster and must not be a production or managed URL.
- `TEST_DATABASE_URL` must use `dhoip_app`, not an owner or superuser, so RLS is actually tested.
- `TEST_DATABASE_ADMIN_URL` is only for disposable setup, truncation and verification.
- `ALLOW_DESTRUCTIVE_DB_TESTS=1` is the explicit per-run opt-in for truncating foundation tables.
- Never use a Supabase service-role key or production database for these tests.
- The Stage 15/17 owner-graph live tests additionally require an admin connection that can run
  `SET ROLE supabase_admin` and reproduce the exact Supabase bootstrap rows. The Phase 1
  `postgres` example above is not sufficient for those tests; use the Stage 15 fixture documented
  below or a bootstrap superuser with the same memberships.

## Test gating

The live PostgreSQL suites run only when all of these are true:

- `TEST_DATABASE_URL` and `TEST_DATABASE_ADMIN_URL` are set.
- `TEST_MIGRATION_DATABASE_URL` is set for the migration concurrency suite.
- `ALLOW_DESTRUCTIVE_DB_TESTS=1`.
- `NODE_ENV` is not `production`.
- The test and admin URLs differ.
- `TEST_DATABASE_URL` differs from `DATABASE_URL` when `DATABASE_URL` is set.

Otherwise the tests are skipped, not reported as passed.

`npm run db:migrate:test` runs the connection policy, function-ACL policy, Drizzle command guard,
migration policy, integrity, owner-graph unit tests, pre-commit rollback, real-catalog integration,
owner-graph live tests, and concurrency files with `--test-concurrency=1`. The live owner-graph,
real-catalog, rollback, and concurrency assertions require `TEST_MIGRATION_DATABASE_URL`; a green run
must show the concurrent-runner, owner-membership, incoming-member, upward-membership, held-lock,
session-continuity, exact Supabase bootstrap, real `0000`-`0007`, HMAC/PGP, and status-integrity
cases as executed, not skipped. The existing loopback cluster was initialized with `postgres` as the
bootstrap superuser, so the exact `supabase_admin` owner-graph fixture cannot run there; that
fixture requires the separate Stage 15 initialization documented below.

### Stage 15 owner-graph fixture

The Supabase bootstrap grantor is the bootstrap superuser. To reproduce the exact Production
membership shape on a disposable cluster, initialize it with `supabase_admin` as the bootstrap
superuser, then create a non-superuser `postgres` login and the D-HOIP roles. Do not use this fixture
against a shared or managed database.

```powershell
# Initialize a disposable PostgreSQL 17 cluster as the bootstrap superuser.
& "C:\Program Files\PostgreSQL\17\bin\initdb.exe" -D $PGDATA -U supabase_admin --auth-host=scram-sha-256 --auth-local=trust
```

The fixture requires:

- `supabase_admin` as the bootstrap superuser (the grantor recorded on the platform memberships);
- non-superuser `postgres` with the Production attributes (`LOGIN`, `INHERIT`, `CREATEROLE`,
  `CREATEDB`, `REPLICATION`, `BYPASSRLS`);
- `dhoip_owner` (`NOLOGIN`, `NOINHERIT`, `NOBYPASSRLS`, `NOSUPERUSER`, `NOCREATEDB`,
  `NOCREATEROLE`);
- `dhoip_migrator` (`LOGIN`, `NOINHERIT`, `NOBYPASSRLS`, `NOSUPERUSER`, `NOCREATEDB`,
  `NOCREATEROLE`);
- platform rows `postgres -> dhoip_owner` and `postgres -> dhoip_migrator` with
  `ADMIN=true, INHERIT=false, SET=false`, granted by `supabase_admin`;
- the application row `dhoip_migrator -> dhoip_owner` with
  `ADMIN=false, INHERIT=false, SET=true`, granted by `postgres`.

The live tests mutate only these three disposable memberships and restore the exact baseline in
their cleanup. On the Stage 15 fixture, the full suite must report 58 passing tests and zero skipped
tests. On the current Stage 20 loopback cluster, the non-live suite is 58 total (38 passed, 20
live-gated), and the selected real-catalog/rollback/concurrency suite passed 10/10; the owner-graph
live fixture is blocked by the cluster bootstrap identity:

```text
npm run db:migrate:test
```

## Cleanup

Stop and remove only the disposable cluster:

```powershell
& "C:\Program Files\PostgreSQL\17\bin\pg_ctl.exe" -D $PGDATA -m fast stop
Remove-Item -Recurse -Force -LiteralPath $PGROOT
```

Verify the path is the temporary cluster before removing it. Do not remove a system PostgreSQL
installation, service, production data directory, or another project database.

## Remaining limitations

- The cluster is loopback-only and disposable; it is not production evidence.
- Patient RLS currently grants read/write access to any active employee. Per-patient,
  per-department and per-encounter authorization remain to be implemented and tested.
- Staff administration is not yet a UI module; employees, roles, permissions and departments must be
  provisioned through controlled SQL.
- Encounter, longitudinal clinical record, and operational audit review modules are not implemented.
- Managed Supabase and Vercel environments have not been provisioned or contacted.
- The Stage B live suite remains intentionally skipped in this environment.

Next implementation phase: Phase 2 managed database and Vercel readiness investigation, without
deployment.
