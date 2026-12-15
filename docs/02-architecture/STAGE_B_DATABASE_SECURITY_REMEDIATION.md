# Stage B Database Security Remediation Design

**Status:** PROPOSED. Documentation only. Not approved; no security, schema, or migration change is
authorized by this document.
**Prepared:** 2026-11-25.
**Updated:** 2026-11-27 to remove the unresolved version-dependent compatibility branch after the
development Supabase project was verified at PostgreSQL 17.12; staging and production remain
unverified.
**Scope:** the three-role PostgreSQL security architecture for D-HOIP V1.0: restricted runtime
(`dhoip_app`), non-login object owner (`dhoip_owner`), and controlled migration login
(`dhoip_migrator`). It refines the Stage B spike posture recorded in
[`STAGE_B_DATABASE_SECURITY_SPIKE.md`](STAGE_B_DATABASE_SECURITY_SPIKE.md).
**Approval:** requires Gate 3 (security and permissions) and Gate 4 (data and migration) review.
Gate 5 remains **BLOCKED**. This document approves no gate and no implementation.

This document contains no executable migration and does not modify any SQL script, application code,
or environment file.

## 1. Purpose

The Stage B spike proved a Clerk-authenticated, transaction-scoped, RLS-enforced database boundary
using a single runtime login and an administrative object owner. That posture has two weaknesses for
V1.0:

1. runtime and migration credentials are not separated; and
2. objects are owned by a privileged platform identity that bypasses row-level security.

This design separates object ownership from both runtime and migration access, while preserving
every control the spike established. It is a design only.

## 2. Non-negotiable constraints

| # | Constraint | Design consequence |
|---|---|---|
| C1 | Clerk authenticates users; D-HOIP owns employee records | No Supabase Auth identity, no Supabase-issued session, no `auth.uid()` identity source |
| C2 | No self-registration and no first-user bootstrap | No sign-up route, no bootstrap endpoint, no automatic administrator creation |
| C3 | Admin/HR owns employee lifecycle authorization | Provisioning requires recorded administrative authorization |
| C4 | The System Administrator executes Clerk account creation and identity linking | Technical execution is a controlled, audited administrative action |
| C5 | A client-supplied employee ID is never trusted | Employee identity is resolved only from the verified Clerk subject |
| C6 | Database authorization and RLS are never bypassed | No role in the request path may hold `BYPASSRLS`, own the tables, or run as superuser |
| C7 | Supabase Auth is not the primary authentication provider | Supabase supplies PostgreSQL and its platform roles only |
| C8 | Deny by default | No `PUBLIC`/`anon` access; explicit grants only; RLS enabled and forced |
| C9 | Deactivation and Clerk-link revocation are one administrative transaction | Lifecycle changes are atomic and audited |
| C10 | Least privilege for every identity | Separate login, owner, and migration capabilities |

Any proposal that weakens C1-C10 is out of scope for this document.

## 3. What is preserved and what is replaced

| Element | Disposition |
|---|---|
| `src/proxy.ts` Clerk middleware | Preserved (not part of this gate) |
| `getVerifiedClerkSubject()` verified `sub` only | Preserved |
| Transaction-local `request.jwt.claims` / `request.jwt.claim.sub` | Preserved |
| `SET LOCAL ROLE authenticated` per transaction | Preserved |
| `authenticated` as the request-scoped capability role | Preserved |
| `auth.jwt() ->> 'sub'` RLS predicates | Preserved |
| `ENABLE` + `FORCE ROW LEVEL SECURITY` on every table | Preserved and extended to all future tables |
| `dhoip_app` attributes `LOGIN NOINHERIT NOBYPASSRLS`, non-owner | Preserved |
| Object ownership by a privileged platform identity | **Replaced** by `dhoip_owner` |
| Single `DATABASE_URL` for runtime and migrations | **Replaced** by runtime plus migration separation |
| Migration through a superuser/administrative session | **Replaced** by `dhoip_migrator` acting as `dhoip_owner` |

## 4. Role model

### 4.1 Role catalog

| Attribute | `dhoip_app` | `dhoip_owner` | `dhoip_migrator` |
|---|---|---|---|
| Purpose | Application runtime | Object owner | Controlled migrations |
| `LOGIN` | Yes | **No** | Yes |
| `SUPERUSER` | No | No | No |
| `CREATEDB` | No | No | No |
| `CREATEROLE` | No | No | No |
| `INHERIT` | **No** | No (not applicable) | **No** |
| `BYPASSRLS` | **No** | **No** | **No** |
| Owns `dhoip` objects | No | **Yes** | No |
| Membership | `authenticated` | none | `dhoip_owner` (no admin option) |
| Connection limit | Set by platform/pooler policy | 0 (not loginable) | Small fixed limit |
| Credential location | Application secret store | None (no login) | Dedicated migration secret only |

`authenticated` remains the pre-existing Supabase non-login capability role. It must not own
objects and must not be loginable. Its attributes are platform-managed, but must be verified rather
than assumed.

### 4.2 Membership and capability graph

- `dhoip_app` is a member of `authenticated`; because it is `NOINHERIT`, it holds no table
  privileges until it executes `SET LOCAL ROLE authenticated` inside a transaction.
- `dhoip_migrator` is a member of `dhoip_owner`; because it is `NOINHERIT`, it holds no ownership
  privileges until it explicitly executes `SET ROLE dhoip_owner`.
- `dhoip_owner` is a member of nothing and logs in to nothing.
- No role is a member of `anon`, `service_role`, `authenticator`, `pg_read_all_data`,
  `pg_write_all_data`, or any platform administrative role.
- Membership in `dhoip_owner` is granted **without** the admin option and with
  `INHERIT FALSE, SET TRUE` on PostgreSQL 17. The development Supabase project is verified at
  PostgreSQL 17.12; staging and production must verify their version and membership semantics before
  the same syntax is used there. Because the migrator is `NOINHERIT`, it gains no owner privileges
  until it explicitly executes `SET ROLE dhoip_owner`.

### 4.3 Why three roles

- A single login role cannot be both unprivileged at runtime and authoritative for DDL without
  granting the runtime role ownership or `BYPASSRLS`.
- A loginable owner would make accidental or compromised use indistinguishable from legitimate
  migrations.
- A non-login owner makes ownership reachable only through an explicit `SET ROLE` by one controlled
  identity, which is visible in PostgreSQL logging as `session_user = dhoip_migrator` and
  `current_user = dhoip_owner`.

### 4.4 Prohibited combinations

The following are explicitly rejected and must fail verification:

- `dhoip_app` owning the schema or any table;
- `dhoip_app` being able to `SET ROLE dhoip_owner` or any administrative role;
- `dhoip_owner` being loginable, superuser, or `BYPASSRLS`;
- `dhoip_migrator` owning objects directly;
- any of the three roles holding `BYPASSRLS` or `SUPERUSER`;
- `authenticated` holding object ownership or write grants on protected tables.

## 5. Ownership and schema layout

- The `dhoip` schema is owned by `dhoip_owner`, not by a platform superuser and not by any runtime
  role.
- Every object in `dhoip` (tables, indexes, sequences, functions, types) is owned by `dhoip_owner`.
- `CREATE` on the `dhoip` schema is not granted to `dhoip_app` or `authenticated`.
- The platform administrative identity (`postgres`) is used at most for the one-time bootstrap and
  platform operations. It must never appear in an application or migration connection string.
- If the schema is created in advance with `AUTHORIZATION dhoip_owner`, later objects created while
  `SET ROLE dhoip_owner` are owned correctly without granting `CREATE` on the database to anyone.
- The existing ownership-transfer refusal in
  [`probe-up.sql`](../../scripts/stage-b/probe-up.sql) (lines 3-6, 66-68, 103-107) is compatible with
  this model: run under `SET ROLE dhoip_owner`, the trusted-owner check sees `current_user =
  dhoip_owner`, which is not a rejected runtime role. No script change is required by this design;
  scripts are not modified under this gate.
- `FORCE ROW LEVEL SECURITY` subjects the owner to RLS; it does not constrain a superuser or a
  `BYPASSRLS` role. Therefore the owner must be `NOBYPASSRLS` and non-loginable.

## 6. Request identity and row-level security

The request path is unchanged:

```text
Clerk server-side session
  -> verified Clerk subject only
  -> database transaction as dhoip_app
  -> set request.jwt.claims / request.jwt.claim.sub (transaction-local)
  -> SET LOCAL ROLE authenticated
  -> employee link lookup under RLS (active only)
  -> protected operation under RLS
  -> commit or rollback, which clears claims and role
```

Security properties and limits:

- Claims contain only the verified `sub` and the fixed `authenticated` role.
- No client-supplied employee ID, role, department, permission, or scope is accepted.
- Every protected table has `ENABLE` and `FORCE ROW LEVEL SECURITY`, with explicit policies scoped
  `TO authenticated`.
- Read policies remain deny-by-default; a new table with no policy is unreadable.
- Write policies are out of scope until an approved write path exists; absence of a policy is a
  denial, not a defect.
- `auth.jwt()` is a Supabase helper reading the transaction-local claims. The new project must be
  verified to provide the `auth` schema, the `auth.jwt()` function, and execute permission for
  `authenticated`.
- Claims are not cryptographically verified by PostgreSQL. Any role that can connect and set the
  claims GUC can assert any subject. The boundary therefore depends on credential custody, network
  restriction, and non-exposure of the Data API. This is a residual risk, not a solved property.

## 7. Privilege matrix

| Object class | `PUBLIC` | `anon` | `authenticated` | `dhoip_app` | `dhoip_migrator` | `dhoip_owner` |
|---|---|---|---|---|---|---|
| Schema `dhoip` | none | none | `USAGE` only | none directly | via `SET ROLE` | owner |
| Tables | none | none | `SELECT` only, per table | none directly | via `SET ROLE` (DDL) | owner |
| Sequences | none | none | none unless approved | none | via `SET ROLE` | owner |
| Functions | no default `EXECUTE` | none | only approved | none directly | via `SET ROLE` | owner |
| Schema `CREATE` | none | none | none | none | via `SET ROLE` | owner |

Default-privilege requirements (to prevent future drift):

- Revoke default privileges on future tables, sequences, and functions created by `dhoip_owner` in
  `dhoip`, including the default `EXECUTE` on functions granted to `PUBLIC`.
- New tables must not inherit any `anon` or `PUBLIC` access.
- Runtime grants are per object and additive; nothing is granted schema-wide except `USAGE`.

Role-level hardening:

- Set a safe `search_path` on `dhoip_app` (for example `pg_catalog, dhoip`) and on
  `dhoip_migrator`.
- Set `row_security = on` for `dhoip_app`.
- Set statement, lock, and idle-in-transaction timeouts appropriate to each role.
- Do not grant `CREATE` on the database to `dhoip_app` or `authenticated`.

## 8. Migration architecture

- Runtime connection: `DATABASE_URL`, always `dhoip_app`, always pooled for the application.
- Migration connection: a new `MIGRATION_DATABASE_URL`, always `dhoip_migrator`, never used by the
  application, never stored in `.env.local`, and held only in the approved migration secret store.
- Drizzle configuration must read the migration URL, not the runtime URL. That change is future
  work and is not made under this gate.
- A migration session runs `SET ROLE dhoip_owner` for the DDL phase. PostgreSQL records
  `session_user = dhoip_migrator` and `current_user = dhoip_owner`, preserving accountability.
- Migrations use a direct connection or a session pooler. A transaction pooler is not acceptable for
  migration sessions that depend on session-scoped role state.
- Migration execution is serialized and reviewed; concurrent DDL is not permitted.
- The migrator must not be able to create roles or databases. Role provisioning remains a
  platform-administrator action.
- Where operationally possible, `dhoip_owner` membership for `dhoip_migrator` should be granted only
  for the migration window and revoked afterwards. A standing membership is a persistent escalation
  path and must be recorded as an accepted risk if retained.

## 9. Identity provisioning and lifecycle

- Admin/HR authorizes employee lifecycle actions; the System Administrator executes Clerk account
  creation and the employee link.
- There is no HTTP provisioning endpoint, no self-registration, and no automatic first-user
  administrator.
- The application runtime (`dhoip_app`) has no write access to the employee link table. Link writes
  are a privileged administrative operation performed outside the request path.
- An employee link is created only for an existing, authorized employee record and starts as
  `active` only after the administrative authorization is recorded.
- Deactivation and Clerk-link revocation occur in one transaction. Revocation also invalidates the
  Clerk session through the Clerk Backend API; the design requires both, not one.
- Any employee-link write is audited in the append-only audit store once M5 exists. Until then,
  provisioning is limited to synthetic Stage B data.
- The link must eventually reference the employee record by foreign key. The Stage B
  `employee_ref` text column is synthetic scaffolding and is not the production model.

## 10. Supabase platform configuration

- Use the pre-existing `authenticated` role as the request-scoped identity; do not create a
  competing role.
- Confirm `auth.jwt()` exists and is executable by `authenticated`.
- Keep the `dhoip` schema out of the exposed Data API schema list. If exposure is ever considered,
  it requires a separate review; the default is not exposed.
- Do not enable Supabase Auth providers for staff identity.
- Runtime uses the pooler with TLS; migrations use direct or session pooling.
- `postgres` remains platform-administrative. Its reach must be limited to bootstrap and platform
  operations, and it must not be reachable from application configuration.

## 11. Transition plan

Recommended: a fresh non-production Supabase Development project, because the current objects are
owned by `postgres` and the probe scripts deliberately refuse ownership transfer.

Documentation-level sequence (not executed here):

1. Record Gate 3/4 review and the approved role matrix.
2. Bootstrap once as platform administrator: create the three roles with the attributes in section
   4.1, create `dhoip` with `AUTHORIZATION dhoip_owner`, and grant the two memberships.
3. Set the runtime and migration passwords through the approved secret process.
4. Populate `DATABASE_URL` (`dhoip_app`) and `MIGRATION_DATABASE_URL` (`dhoip_migrator`) in their
   separate stores.
5. Apply the existing probe scripts under `SET ROLE dhoip_owner` in the approved order.
6. Run the verification matrix in section 12.
7. Only then connect the application runtime.

For an existing project, ownership migration is a separate, reviewed administrative operation:
`ALTER SCHEMA`/`ALTER TABLE ... OWNER TO dhoip_owner`, credential rotation, and a full re-run of the
verification matrix. It must not be attempted as a casual script edit.

## 12. Verification matrix

| Check | Expected |
|---|---|
| `dhoip_app` attributes | LOGIN, NOINHERIT, NOBYPASSRLS, NOSUPERUSER, NOCREATEDB, NOCREATEROLE |
| `dhoip_owner` attributes | NOLOGIN, NOBYPASSRLS, NOSUPERUSER, NOCREATEDB, NOCREATEROLE |
| `dhoip_migrator` attributes | LOGIN, NOINHERIT, NOBYPASSRLS, NOSUPERUSER, NOCREATEDB, NOCREATEROLE |
| Memberships | app in `authenticated`; migrator in `dhoip_owner`; owner in nothing; no admin option |
| Schema owner | `dhoip_owner` |
| Table owners | `dhoip_owner` for every object |
| RLS flags | `relrowsecurity` and `relforcerowsecurity` true on every protected table |
| Policies | Own-subject read; resource read requires an active link; no `PUBLIC` policy |
| Grants | No `PUBLIC`/`anon` table access; `authenticated` SELECT only |
| Default privileges | No future `PUBLIC`/`anon` access; no default function `EXECUTE` to `PUBLIC` |
| Runtime session | `session_user = dhoip_app`, `current_user = authenticated` inside the helper |
| Migration session | `session_user = dhoip_migrator`, `current_user = dhoip_owner` during DDL |
| Claim leakage | No claims or role survive commit, rollback, or a later transaction |
| Negative identities | Unlinked, inactive, and revoked subjects receive no rows |
| Data API | `dhoip` not exposed, or exposure explicitly reviewed and denied |

## 13. Residual risks

1. **Runtime credential enables impersonation.** Any holder of `DATABASE_URL` can set arbitrary
   claims and `SET ROLE authenticated`. Custody, network restriction, and non-exposure are the only
   controls.
2. **Owner can disable RLS.** `dhoip_owner` owns the objects and can alter them. It is non-loginable
   and reachable only through the migrator; the migrator credential is therefore highly privileged.
3. **Standing migration membership.** A permanent `dhoip_migrator -> dhoip_owner` membership is a
   persistent escalation path. Time-boxed grants are safer but operationally heavier.
4. **Platform administrator reach.** `postgres` can still bypass platform controls and must be kept
   out of application and migration paths.
5. **Platform coupling.** `auth.jwt()` and `authenticated` are Supabase-provided; a different host
   would require equivalents.
6. **Default-privilege drift.** Without `ALTER DEFAULT PRIVILEGES`, future objects or functions can
   silently widen access.
7. **Audit gap.** No append-only audit exists yet for provisioning, revocation, or DDL.
8. **No production employee model.** `employee_ref` remains synthetic text without referential
   integrity.

## 14. Open decisions

| ID | Decision | Owner |
|---|---|---|
| R-01 | Whether `dhoip_migrator -> dhoip_owner` membership is standing or granted per window | Security + Operations |
| R-02 | Whether a dedicated non-superuser bootstrap administrator replaces `postgres` | Platform + Security |
| R-03 | Whether `dhoip_owner` receives `CREATE` on the database, or bootstrap pre-creates the schema | DBA |
| R-04 | Secret store and rotation ownership for the migration URL | Operations |
| R-05 | Data API exposure decision for `dhoip` | Security |
| R-06 | Timing of M5 audit relative to first real provisioning | Governance |

## 15. Out of scope

- Executing or authorizing SQL, migrations, or role creation.
- Modifying `probe-up.sql`, `probe-down.sql`, application code, or `.env.local`.
- Production employee, role, permission, or department schema.
- Supabase Auth enablement.
- Gate 5 approval or any production-readiness claim.

## 16. Related documents

- [`STAGE_B_DATABASE_SECURITY_SPIKE.md`](STAGE_B_DATABASE_SECURITY_SPIKE.md)
- [`ARCHITECTURE_FOUNDATION.md`](ARCHITECTURE_FOUNDATION.md)
- [`V1_0_DOMAIN_FOUNDATIONS.md`](V1_0_DOMAIN_FOUNDATIONS.md)
- [`V1_0_AUDIT_FOUNDATION_BOUNDARY.md`](V1_0_AUDIT_FOUNDATION_BOUNDARY.md)
- [`../00-governance/V1_0_DECISION_AND_APPROVAL_REGISTER.md`](../00-governance/V1_0_DECISION_AND_APPROVAL_REGISTER.md)
- [`../00-governance/STATUS_AND_APPROVAL.md`](../00-governance/STATUS_AND_APPROVAL.md)
- [`../../scripts/stage-b/README.md`](../../scripts/stage-b/README.md)
