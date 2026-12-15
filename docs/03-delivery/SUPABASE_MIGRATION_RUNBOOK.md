# D-HOIP V1.0 - Supabase Migration Runbook

**Status:** local preparation. No managed migration has been approved or executed.

## 1. Migration set

| Order | File | Purpose |
|---|---|---|
| 0000 | `drizzle/0000_foundation.sql` | Foundation tables |
| 0001 | `drizzle/0001_foundation_security.sql` | RLS, roles, grants, security functions |
| 0002 | `drizzle/0002_optimal_human_robot.sql` | Clinical and department support |
| 0003 | `drizzle/0003_faulty_scorpion.sql` | Audit/FK hardening and owner policies |
| 0004 | `drizzle/0004_unknown_shotgun.sql` | Employee session invalidation timestamps |
| 0005 | `drizzle/0005_second_admin_provisioning.sql` | Owner-only second-administrator provisioning, receipts, signing keys, audit, and controlled staff writes |
| 0006 | `drizzle/0006_system_admin_permission_separation.sql` | System Administrator permission separation, separation trigger, and active-department RLS |
| 0007 | `drizzle/0007_function_acl_and_default_hardening.sql` | Global function default ACL, explicit trigger-function revokes, and fail-closed ACL assertions |

`drizzle/meta/_journal.json` must contain exactly these eight entries. Do not edit an already-applied
migration file: its journal hash is part of the migration identity.

The tracked runner is `scripts/db/migrate.mjs`. It requires exact SHA-256 approval entries in
`scripts/db/approved-migrations.json`. The pre-0005 migrations are marked as the approved legacy
baseline because they predate the review marker. New migrations must contain
`-- DHOIP-REVIEWED-MIGRATION` and must be added to the approval manifest with their exact checksum.
The runner fails closed for an unlisted migration, a changed file, a journal checksum mismatch, or a
database with application tables but no journal.

## 2. Preconditions

- `SUPABASE_ROLE_AND_SECURITY_VALIDATION.md` is complete.
- `dhoip_owner` owns the `dhoip` and `drizzle` schemas and the migration journal; for a fresh database
  it must be allowed by the database owner to create those schemas.
- PostgreSQL 16 or later is required because the runner reads `pg_auth_members.inherit_option`
  and `set_option`.
- `dhoip_migrator` is `LOGIN`, `NOINHERIT`, `NOBYPASSRLS`, `NOSUPERUSER`, `NOCREATEDB`,
  `NOCREATEROLE`, `NOREPLICATION`, and has the timed, non-inherited, non-admin `dhoip_owner`
  membership.
- `dhoip_owner` is `NOLOGIN`, `NOINHERIT`, `NOBYPASSRLS`, `NOSUPERUSER`, `NOCREATEDB`,
  `NOCREATEROLE`, `NOREPLICATION`.
- The only non-platform `dhoip_owner` member is `dhoip_migrator` (`ADMIN=false`,
  `INHERIT=false`, `SET=true`, grantor `postgres` or `supabase_admin`).
- Supabase may retain its exact bootstrap membership for `postgres` on the custom roles:
  `member=postgres`, `grantor=supabase_admin`, `ADMIN=true`, `INHERIT=false`, `SET=false`.
  The same exact record may appear on `dhoip_owner`, `dhoip_migrator`, and each
  provisioning role. No other `postgres` record, grantor, option combination, or
  platform member is accepted.
- `postgres` is a trusted Supabase database administrator. Production evidence records
  `BYPASSRLS`, `CREATEROLE`, `CREATEDB`, and `REPLICATION`; `BYPASSRLS` permits full PHI access and
  `CREATEROLE` permits role delegation. The bootstrap record lets it administer and delegate these
  custom roles; it can grant itself `SET` on `dhoip_migrator` and then reach `dhoip_owner` through the
  migrator's `SET` membership. The runner recognizes only the exact documented record and rejects any
  catalog deviation it observes, but it cannot prevent a trusted database administrator from changing
  the catalog. This is a platform trust boundary, not isolation from the database administrator.
- No other direct `dhoip_owner` member exists and `dhoip_owner` is not a member of any role.
- `dhoip_provisioning_issuer` and `dhoip_provisioner` exist with the exact attributes,
  no outgoing memberships, and at most one exact platform-bootstrap incoming
  membership (`member=postgres`, `grantor=supabase_admin`, `ADMIN=true`,
  `INHERIT=false`, `SET=false`) each. 0005 itself checks outgoing memberships
  only; the approved runner and provisioning CLIs enforce the exact incoming
  policy. Creation by `postgres` records this row; it is not removable by
  `postgres` or by a migration running as `dhoip_owner`.
- `dhoip_owner` has `USAGE` on the `extensions` schema and can execute the required HMAC/PGP
  functions. The migration verifier also rejects effective PUBLIC `EXECUTE` on `dhoip` functions and
  a global or `dhoip`-schema default ACL that grants PUBLIC `EXECUTE` on future owner functions.
- The runtime role is not used for migrations.
- A verified backup/PITR point exists immediately before the window.
- The application is in a controlled maintenance state or the migration is backward-compatible.
- The release engineer has the migration script and rollback/forward-fix plan.
- The migration approval manifest matches the candidate files.

## 2a. Migration connection identity policy

- The **exclusive** migration connection source is `MIGRATION_DATABASE_URL`. There is no fallback to
  `DATABASE_URL`, `POSTGRES_URL`, `SUPABASE_DB_URL`, `BOOTSTRAP_DATABASE_URL`, or any application
  pooler URL.
- Use a direct or session-mode connection whose authenticated `session_user` is exactly
  `dhoip_migrator`. A pooler that presents `authenticator`, `dhoip_app`, `postgres`, or another
  application-facing identity is not a migration connection and is rejected before journal access.
- Transaction-mode pooling is rejected, including port `6543`, `pgbouncer=true`, and
  `pool_mode=transaction`. The runner also proves across one transaction that the physical backend,
  a session setting, and a session advisory lock survive; failure means the endpoint is not a
  session-preserving connection.
- A non-loopback migration URL must explicitly use `sslmode=verify-ca` or `verify-full`; missing
  `sslmode`, `require`, `disable`, and `prefer` are rejected. A CA may be supplied through the
  environment, but the URL itself must not override the host, port, or repeat `sslmode`. Loopback
  disposable databases may use `sslmode=disable`.
- `current_user` must be `dhoip_migrator` before apply and `dhoip_owner` only after the runner's
  validated `SET ROLE`; the physical backend must remain the same.
- `MIGRATION_EXPECTED_DATABASE` is required for `--apply` and must match the connected database.
- Never place credentials in SQL, chat, reports, or committed documentation. The runner redacts
  connection strings and passwords from failures.
## 3. Static checks

```text
npx tsc --noEmit
npx drizzle-kit check
node --check scripts/db/migrate.mjs
npm run db:migrate:status
```

`db:migrate:status` connects with the migration credential and reports applied/pending entries
without changing the database. `MIGRATION_EXPECTED_DATABASE` is required for status as well as
apply. When the journal is complete, status runs the same read-only ownership, journal, RLS, and
function/default ACL verification and reports `verified=true` or exits non-zero with
`verified=false`. It still requires role/schema prerequisites and a disposable or approved target.

## 4. Apply

Use only the tracked runner and a migration-only connection. Do not use the Vercel runtime
`DATABASE_URL`.

```text
MIGRATION_DATABASE_URL="<approved migration-only URL>"
MIGRATION_EXPECTED_DATABASE="<expected database name>"   # required for --apply
MIGRATIONS_FOLDER="drizzle"                                # default
MIGRATION_APPROVAL_FILE="scripts/db/approved-migrations.json" # default
npm run db:migrate:status
npm run db:migrate
```

For a fresh database, the runner creates the `dhoip` and `drizzle` schemas as `dhoip_owner` when the
owner has database `CREATE` privilege. Roles are **not** created by the runner; provision them
through the approved platform bootstrap first.

The runner:

1. verifies `session_user`/`current_user`, role attributes, and the complete owner graph;
2. acquires the bounded D-HOIP advisory lock before reading the journal;
3. reads and validates the journal prefix under the lock and recomputes pending migrations;
4. `SET ROLE dhoip_owner` and verifies or creates schema ownership;
5. applies all pending migrations inside one transaction, inserting each journal row only after its
   migration statements succeed;
6. locks the journal inside the transaction and rejects a changed journal snapshot;
7. while the transaction is still open, verifies the final journal, schema/object/function/type
   ownership, effective function ACLs/defaults, and legacy Stage B table RLS state;
8. commits only after every mandatory postcondition passes; a failed postcondition rolls back the
   entire pending batch and its journal rows;
9. resets the role, rechecks identity/lock/owner graph as post-commit observation, and reports
   applied/pending counts and the accepted owner-graph model;
10. exits non-zero on any failure; a genuinely uncertain COMMIT acknowledgement or post-commit
    observation failure requires operator reconciliation.

The owner graph must match this exact model before `--status` or `--apply`. The runner accepts only
the sole non-platform migration membership and the exact Supabase bootstrap records; it fails closed on an
unexpected owner member, an unexpected incoming member of `dhoip_migrator`, changed ADMIN/INHERIT/SET
options, a different platform grantor, an unexpected grantor on the non-platform membership, or an upward `dhoip_owner`
membership. It also verifies that `dhoip_migrator` can `SET ROLE dhoip_owner` without inheriting its
privileges, and, when `postgres` is not a superuser, that `postgres` has neither SET nor USAGE on the
owner role.

Do not run `drizzle-kit migrate` or `drizzle-kit push` directly against a managed instance: it has no
connection hook for the required ownership and session-role checks. `drizzle.config.ts` now fails
closed for those two commands; use `npm run db:migrate` for migrations and reserve
`npm run db:generate` for migration generation.

## 5. Verify after apply

Run as a read-only administrator:

```sql
select id, hash, created_at
from drizzle.__drizzle_migrations
order by id;

select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'dhoip' and table_name = 'employees'
  and column_name in ('session_invalid_before','sessions_revoked_at')
order by column_name;

select count(*) filter (where relrowsecurity) as rls_tables,
       count(*) filter (where relforcerowsecurity) as forced_rls_tables,
       count(*) as total_tables
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'dhoip' and c.relkind = 'r';
```

Expected after `0004` at its historical checkpoint:

- both employee timestamp columns exist and are nullable;
- all application tables retain RLS and FORCE RLS;
- the migration journal contains the five entries and no duplicate hash;
- `dhoip_owner` still owns the schema, tables, and journal.

Expected after the combined `0005` + `0006` + `0007` apply:

- the journal contains eight entries and no duplicate hash;
- `system_admin` has exactly six administrative permissions and zero clinical/PHI permissions;
- one separation trigger and seven restrictive active-department policies exist;
- the combined state has 23 application tables plus the two approved Stage B legacy tables;
- the six new provisioning tables have RLS and FORCE RLS;
- the provisioning and controlled-staff-write functions are owned by `dhoip_owner`, are
  `SECURITY DEFINER`, and have fixed search paths;
- `dhoip_provisioning_issuer` and `dhoip_provisioner` exist before the migration and have no
  outgoing or unexpected incoming memberships;
- `authenticated` retains staff read access but has no direct staff INSERT/UPDATE/DELETE/TRUNCATE
  privilege;
- no `dhoip` function has effective PUBLIC EXECUTE;
- the global and `dhoip`/`drizzle` default function ACLs do not grant PUBLIC EXECUTE;
- the eight-entry combined state is the current candidate; it has not been applied to Production.

## 6. Behavior of `0004`

- It adds two nullable timestamp columns only.
- It does not backfill existing rows.
- Existing inactive employees therefore become **revocation-pending** until their Clerk sessions are
  revoked or an administrator retries revocation.
- It does not change runtime grants; the existing table-level `UPDATE` privilege covers the new
  columns.
- The file currently begins with a UTF-8 BOM. The tracked runner strips the BOM from each statement
  before execution while preserving the approved raw-file checksum. `drizzle-kit migrate` may not
  tolerate that BOM. Do not rewrite `0004` without a separate approval and manifest hash update.

## 6a. Fresh install and upgrade evidence

The historical `0004` fresh-install test used five migrations and 17 tables. Stage C1 re-ran the
current candidate on a new disposable PostgreSQL 17.12 database:

- `--status`: 0 applied, 7 pending, 0 tables.
- `--apply`: 7 applied, 0 pending, 23 tables.
- Second `--apply`: 7 applied, 0 pending, 23 tables; completed migrations were not reapplied.
- Journal: seven rows matching the approved hashes and timestamps.

Stage 20 re-ran the current eight-entry `0000`-`0007` catalog on the same disposable PostgreSQL 17.12 environment: `--apply` reported `applied=8; pending=0; ... verified=true`, the journal held eight rows, no `dhoip` function had effective PUBLIC EXECUTE, the global function default was revoked, and HMAC/PGP round trips passed. The same disposable run proved that a final ACL failure rolls back before commit and that `--status` exits non-zero on a complete unsafe state.

This is local evidence only. It does not establish Production migration state or Production
compatibility. Stage 14/15 added regression coverage for two simultaneous runners, a held advisory
lock, an unexpected owner member, incoming `dhoip_migrator` members, upward `dhoip_owner` memberships,
and the exact Supabase bootstrap membership. Stage 20 added the real `0000`-`0007` catalog,
pre-commit ACL rollback, status integrity, and HMAC/PGP coverage. The Stage 15 disposable run
reported 45 passing tests with zero skipped; the Stage 20 non-live suite reports 58 tests
(38 passed, 20 live-gated) and the selected live rollback/real-catalog/concurrency suite passed
10/10 on the loopback cluster. Stage 21 added a dedicated PostgreSQL 17.12 role-membership
direction test and, on a `supabase_admin`-bootstrap fixture, the owner-graph live suite passed
10/10. The separate Stage 20 `postgres`-bootstrap cluster still cannot run the exact
`supabase_admin` owner-graph fixture.

Upgrade was tested by applying an approved `0000`-`0003` catalog to a new disposable database, then
adding `0004`:

- baseline: 4 applied, 0 pending, 17 tables;
- status: 4 applied, 1 pending (`0004_unknown_shotgun`);
- upgrade: 5 applied, 0 pending, 17 tables.

Journal-integrity test: changing one journal hash made `--status` fail with
`Migration journal checksum mismatch at 0000_foundation`.

Inconsistent-state test: a database with a `dhoip` table but no journal failed closed with
`Database has application tables but no migration journal; refusing to guess migration history.`

`dhoip_trial` is a known inconsistent trial state (0004 columns, no journal). It was not modified or
repaired.

## 7. Failure and recovery

- A failure before the migration transaction commits normally rolls back its DDL. The schema
  `CREATE` statements are issued before that transaction, so an empty `dhoip`/`drizzle` schema can
  remain after a pre-transaction failure; the next run is guarded by `if not exists` checks. Do not
  edit the journal or delete the journal table manually.
- A lost `COMMIT` acknowledgement is not proof of rollback. If the outcome is unknown, inspect the
  journal and catalog before any retry. The runner labels this case as an unconfirmed commit, not a
  verified rollback.
- The runner applies pending migrations and performs the mandatory ownership, ACL/default, legacy
  Stage B RLS, journal, and catalog verification **inside the same transaction before commit**. A
  failure rolls back the pending DDL and journal rows. A post-commit observation failure is a
  separate reconciliation condition, not proof that the migration transaction failed. Stop and
  follow the operator reconciliation procedure; do not automatically rerun the migration.
- If the journal owner or role membership is wrong, stop and correct it through the platform
  administrator procedure. Do not grant superuser or `CREATEROLE`.
- If a release must be withdrawn, roll back the application to the previous build and use a reviewed
  forward fix. No down migrations are provided.
- Record all outputs with secrets removed.

Disposable pre-commit rollback rehearsal (isolated PostgreSQL only):

```powershell
$env:TEST_DATABASE_ADMIN_URL = '<disposable admin URL>'
$env:TEST_MIGRATION_DATABASE_URL = '<disposable dhoip_migrator URL>'
$env:ALLOW_DESTRUCTIVE_DB_TESTS = '1'
$env:NODE_ENV = 'test'
node --test scripts/db/migrate-postcommit.test.mjs
```

The test creates and removes its own database. It proves that a pending batch
whose final ACL verification fails is rolled back before commit, leaving no
journal rows, tables, or functions behind. It is skipped when the disposable-test
variables are absent.

## 8. Evidence record

| Item | Result | Operator | Date |
|---|---|---|---|
| Backup/PITR point | Not run; managed only | | |
| Static checks | PASS (`node --check`, `drizzle-kit check`) | Local | 2026-11-28 |
| Role preflight | PASS on disposable local DB | Local | 2026-11-28 |
| Fresh migration apply | PASS; 5 applied, 17 tables | Local | 2026-11-28 |
| Upgrade apply | PASS; 4 -> 5 applied | Local | 2026-11-28 |
| Journal integrity failure | PASS (fail-closed checksum mismatch) | Local | 2026-11-28 |
| Application smoke test | Not run; managed/Preview only | | |


