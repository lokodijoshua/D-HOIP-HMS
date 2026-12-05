# Production Clerk identity relink maintenance tooling

This directory contains the maintenance tooling for the one-time replacement of
the System Administrator employee's Clerk Development identity with the verified
Clerk Production identity.

**The relink has not been executed.** This tooling is prepared, tested at the
unit level, and gated. Executing it requires the separate approval and readiness
gates described in
`docs/03-delivery/PRODUCTION_CLERK_IDENTITY_RELINK_RUNBOOK.md`.

## Files

- `relink-core.mjs` - pure validation, redaction, audit-shape, and
  execution-state logic. No database access.
- `relink-core.test.mjs` - `node:test` unit tests for the pure logic.
- `production-clerk-relink.mjs` - the gated maintenance CLI.

## Modes

| Mode | Purpose | Writes |
|---|---|---|
| `--status` | Read-only current state and audit summary | No |
| `--preflight` | Validate inputs and read-only baseline | No |
| `--apply` | Execute the atomic relink and audit append | Yes, only after gates |
| `--verify` | Re-run post-commit verification against the external record | No |
| `--reconcile` | Determine the authoritative outcome after an uncertain run | External record and, if needed, an atomic verification event |

## Required environment variable names

Values are read from the process environment and are never printed. The tool
does not accept them as command-line arguments.

- `DHOIP_PRODUCTION_CLERK_USER_ID` - verified Production Clerk user ID.
- `DHOIP_APPROVAL_REFERENCE` - genuine approval/change record reference.
- `DHOIP_OPERATOR_REFERENCE` - independently traceable operator reference.
- `DHOIP_RECOVERY_POINT_REFERENCE` - verified Supabase recovery point.
- `DHOIP_EXECUTION_AUTHORIZED=yes` - required only by `--apply`.
- `DHOIP_CHANGE_REFERENCE` - optional; defaults to
  `DHOIP-CLERK-PROD-RELINK-2026-12-05-001`.
- `DHOIP_EXPECTED_BEFORE_STATE_HASH` - must be unset or exactly equal to the
  hardcoded approved before-state hash. A different value fails closed; the
  approved baseline cannot be overridden.
- `DHOIP_MAINTENANCE_STATE_DIR` - optional external execution-record directory.
  Defaults to `%USERPROFILE%\Documents\DHOIP-Operations\maintenance` on Windows
  and `~/.local/state/dhoip/maintenance` elsewhere. The record is not stored in
  the repository.
- `DHOIP_ALLOWED_MAINTENANCE_PRINCIPALS` - optional comma-separated allowed
  `session_user` values. Default `postgres`.
- `DHOIP_ACCEPT_BYPASSRLS=yes` - required when the approved maintenance
  principal has `BYPASSRLS` (the current direct `postgres` route does).
- `DHOIP_ACCEPT_NONATOMIC_EXTERNAL_AUDIT=yes` - only with the explicit
  `--allow-nonatomic-external-audit` flag. This is a fallback, not the default.
- `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`.
- `PGSSLMODE=verify-full` plus optional `PGSSLROOTCERT` - required for
  `--apply`, `--preflight`, `--verify`, and `--reconcile`. `require` does not
  verify the server certificate and fails the TLS gate. `PGSSLMODE=disable`
  requires `DHOIP_ALLOW_INSECURE_LOCAL_DB=yes` and is for isolated local
  databases only.

Reference values are rejected if they contain Clerk IDs, organization/session
IDs, emails, secret keys, bearer/basic credentials, JWTs, or connection strings.
The tool must not persist PII or credentials into the audit record.

## Fail-closed behavior

- Missing, placeholder, or malformed inputs stop before any database connection.
- `--apply` refuses unless the atomic maintenance audit is available, or the
  operator explicitly accepts the non-atomic external-audit fallback.
- The transaction re-validates every prerequisite. Any assertion, hash,
  uniqueness, audit, or row-count failure rolls back.
- The primary audit row is inserted inside the same transaction as the employee
  update. An audit failure therefore rolls back the mapping.
- Post-commit verification is a separate, append-only event. If it fails, the
  change is not reversed automatically.
- Errors are redacted. Clerk IDs, email addresses, authorization headers, and
  connection strings are never printed.

## Atomic audit design

The preferred path is `dhoip.maintenance_audit_events` plus
`dhoip.append_maintenance_audit_event(...)`, defined in
`database/11-maintenance-audit/01-maintenance-audit.sql`. That DDL is prepared
but not applied. The table is owner-owned, FORCE RLS, append-only, and grants no
runtime application role any privilege.

Without that DDL applied, `--apply` is blocked unless the operator explicitly
accepts the non-atomic external-audit fallback. The fallback writes only the
external execution record and is not atomic with the database transaction.

## Audit-DDL installation route

`scripts/maintenance/audit-ddl-preflight.sql` is a read-only preflight for the
approved owner-capable session. It reports `current_user`, `session_user`,
superuser status, schema CREATE/USAGE, `dhoip` ownership, and whether the table
already exists. It rolls back.

`scripts/maintenance/audit-ddl-verify.sql` is the read-only post-application
verification: ownership, FORCE RLS, owner-only policy, triggers, SECURITY
DEFINER/search_path, runtime-role grants, and PUBLIC grants.

The current production limitation is that the direct `postgres` maintenance
connection has no CREATE on schema `dhoip`, its `dhoip_owner` membership has
`set_option = false`, and the target Supabase project is not linked to the
authenticated CLI. The DDL must therefore be applied through one of:

1. an approved owner-capable maintenance connection;
2. a temporarily approved `dhoip_migrator`/owner-capable migration session;
3. an explicitly approved platform-superuser SQL Editor session, followed by the
   DDL's ownership guard and `audit-ddl-verify.sql`.

Do not apply the DDL as `postgres` if the preflight shows no CREATE and no
`SET ROLE` capability. Do not grant broad schema privileges or disable RLS as a
shortcut.

## Tests

```bash
npm run maintenance:test
```

The unit tests cover input validation, placeholder rejection, redaction,
baseline invariants, before/after protection, audit-event shapes, execution-state
transitions, audit capability detection, and external-record content.
