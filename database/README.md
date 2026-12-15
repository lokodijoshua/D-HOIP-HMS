# D-HOIP PostgreSQL Deployment Package

**Status:** Applied and verified against a disposable local PostgreSQL 17.12 database. Not approved
for production or any managed environment. See `LOCAL_TESTING.md` for Phase 1 evidence.

This directory is the ordered, manually reviewable PostgreSQL deployment package for the
patient-registry foundation. Drizzle migrations under `drizzle/` are the source of truth. The
numbered SQL files here mirror the same migration history for Supabase SQL Editor or a controlled
`psql` deployment.

The Drizzle files are **not self-contained**: the roles (`dhoip_owner`, `authenticated`, `anon`) and
the `dhoip` schema must exist first. Run `00` through `02` before applying any Drizzle migration.

## Execution order

| Order | File | Purpose | Type |
|---|---|---|---|
| 0 | `00-preflight/01-preflight.sql` | Verify target, version, roles, schema state | READ-ONLY |
| 1 | `01-roles-and-privileges/01-bootstrap-roles.sql` | Create roles and runtime membership | STATE-CHANGING |
| 2 | `02-schemas-and-extensions/01-schemas.sql` | Create `dhoip` and `drizzle` schemas | STATE-CHANGING |
| 3 | `03-core-tables/01-patient-registry-tables.sql` | Create patient, audit, idempotency and sequence tables | STATE-CHANGING |
| 4 | `04-domain-tables/01-staff-auth.sql` | Create staff, department, role and permission tables | STATE-CHANGING |
| 5 | `05-indexes-and-constraints/01-patient-registry-indexes.sql` | Foreign keys, indexes and unique hospital ID | STATE-CHANGING |
| 6 | `06-functions-and-triggers/01-patient-registry-functions.sql` | Controlled hospital-ID allocation function | STATE-CHANGING |
| 7 | `07-row-level-security/01-patient-registry-rls.sql` | Force RLS on protected patient and staff tables | STATE-CHANGING |
| 8 | `08-policies-and-grants/01-patient-registry-policies-and-grants.sql` | Policies and runtime grants | STATE-CHANGING |
| 9 | `09-verification/01-patient-registry-verification.sql` | Read-only verification matrix | READ-ONLY |
| 10 | `10-rollback-and-recovery/01-patient-registry-rollback.sql` | Destructive rollback for isolated environments only | DESTRUCTIVE |
| 11 | `11-maintenance-audit/01-maintenance-audit.sql` | Prepared one-time maintenance audit store (not applied) | STATE-CHANGING |
| 12 | `12-second-admin-provisioning/` | Prepared second-administrator roles, receipt/function migration, deployment identity and Admin A protection | STATE-CHANGING |

`04-domain-tables/` contains the staff identity and authorization structures for Module B.

## Required execution identity

- Preflight: read-only operator.
- Roles/bootstrap: approved bootstrap administrator.
- Schema and table/security changes: `dhoip_owner` via an approved `SET ROLE` session.
- Runtime application: `dhoip_app`, which switches to `authenticated` inside server transactions.
- Migration credentials: `MIGRATION_DATABASE_URL` from the approved CI/operations secret store.

Never use `postgres`, `supabase_admin`, `service_role`, or `dhoip_owner` as the application runtime
identity.

## Mapping to Drizzle migrations

| Manual package | Drizzle migration |
|---|---|
| Tables, indexes, foreign keys, policies and RLS enablement | `drizzle/0000_foundation.sql` |
| Force RLS, hospital-ID function, default privileges and runtime grants | `drizzle/0001_foundation_security.sql` |
| Clinical and department support | `drizzle/0002_optimal_human_robot.sql` |
| Audit/FK hardening and owner policies | `drizzle/0003_faulty_scorpion.sql` |
| Employee session-invalidation timestamps | `drizzle/0004_unknown_shotgun.sql` |
| Second-administrator provisioning, receipts, signing keys, audit, and controlled staff writes | `drizzle/0005_second_admin_provisioning.sql` |
| System Administrator permission separation, separation trigger, and restrictive department policies | `drizzle/0006_system_admin_permission_separation.sql` |
| Global function default ACL and explicit trigger-function revokes | `drizzle/0007_function_acl_and_default_hardening.sql` |

**Do not use the numbered manual SQL package to apply `0005`.** Its reviewed foundation mirror
currently covers only the earlier foundation work; `0005` is a Drizzle migration in this repository
and must be applied only through the approved migration runner. If the manual package and Drizzle
migrations diverge, stop and reconcile them before deployment.

Phase 1 applied both paths to separate disposable PostgreSQL 17.12 databases and compared
normalized `pg_dump --schema-only` output. The schema, constraints, indexes, policies, functions,
ownership and privileges matched exactly. The manual package remains a review/deployment mirror;
`drizzle/` remains the source of truth.

## Supabase SQL Editor

1. Confirm the target project, region and environment. Do not guess.
2. Run `00-preflight` and record the results.
3. Execute each state-changing file in order, one reviewed step at a time.
4. Run `09-verification` and compare the expected outcomes.
5. Do not execute the rollback file unless the environment is isolated and rollback is approved.

No credentials, connection strings, patient data or production data belong in this directory.


## Staff bootstrap

The deployment creates no employees. After deployment, an authorised administrator must provision
individual employee rows, role assignments and department assignments through the approved
administrative process. There is no public staff self-registration and no automatic first-user
administrator bootstrap.
