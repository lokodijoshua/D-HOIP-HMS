# Production Clerk identity relink runbook

## Status

Prepared, not executed. This runbook does not authorize execution. The relink
must wait for a separate, explicit authorization after the readiness review and
the gates below are satisfied.

## Scope

Replace the Clerk Development identity on the existing System Administrator
employee (`DHC-ADMIN-0001`) with the verified Clerk Production identity.

Preserved without change:

- the existing employee record, employee number, email, and status;
- the active `system_admin` role;
- the 17 effective permissions;
- department assignments (currently none);
- session-invalidation fields;
- `dhoip_app` runtime identity;
- FORCE RLS and all existing policies;
- role memberships, grants, and ownership;
- the existing Supabase project and Vercel deployment.

This relink never creates:

- a second administrator employee; that is the separate approved
  `SECOND_PRODUCTION_ADMIN_PROVISIONING_RUNBOOK.md` operation. Do not use this
  relink path for Admin B, and do not relink Admin A as part of that operation;
- a fabricated employee audit actor;
- a new authentication system, database, or runtime role.

## Gates before execution

1. **Identity verification.** `docs/03-delivery/DHOIP-PRODUCTION-CLERK-IDENTITY-VERIFICATION.txt`
   reports PASS for the same Project instance and the exact target identity.
2. **Approval reference.** A genuine, immutable approval/change record exists.
3. **Operator reference.** The human/service operator is independently
   traceable outside the database.
4. **Recovery point.** A current Supabase backup or PITR recovery point is
   identified and independently verified (see below). A historical migration
   dump is not sufficient.
5. **Atomic audit compliance.** The approved maintenance-audit DDL has been
   applied and independently verified: `dhoip_owner` owns the table and
   functions, FORCE RLS is on, the owner-only policy is the only policy, the
   UPDATE/DELETE and TRUNCATE append-only triggers and the reference-integrity
   trigger exist, the function is SECURITY DEFINER with the expected
   `search_path`, runtime roles have no privileges, and the maintenance
   principal has `SELECT` plus `EXECUTE`. Otherwise the owner must explicitly
   accept the non-atomic external-audit fallback.
6. **Maintenance window.** A window and rollback owner are approved. Application
   traffic that can change staff/role/department assignments should be quiescent.
7. **Transport and principal.** `PGSSLMODE=verify-full` (with the project CA via
   `PGSSLROOTCERT` when needed) is set. The connection's `session_user` is in
   `DHOIP_ALLOWED_MAINTENANCE_PRINCIPALS` (default `postgres`), it is not a
   superuser, and its `BYPASSRLS` attribute is explicitly accepted with
   `DHOIP_ACCEPT_BYPASSRLS=yes`. `require` is not accepted because it does not
   verify the server certificate.
8. **Immutable baseline.** Do not set `DHOIP_EXPECTED_BEFORE_STATE_HASH` unless
   it equals the hardcoded approved hash. The tool fails closed on any override.
9. **Authorization to execute.** `DHOIP_EXECUTION_AUTHORIZED=yes` is set only for
   the approved run.

## Recovery point evidence

This repository cannot establish the Supabase recovery point. An authorized
operator must:

1. Open the existing Supabase project and confirm backup/PITR coverage and the
   earliest and latest recoverable timestamps.
2. Record a stable recovery reference (project, backup/PITR identifier, and
   timestamp) in the external execution record.
3. Independently verify recoverability by restoring to a disposable Supabase
   project or branch, not the production project, and confirming the target
   employee row at the selected recovery point.
4. Record the verification result without copying credentials, connection
   strings, Clerk IDs, or patient data into the repository.

If current recoverability cannot be established and independently verified, do
not execute.

## Environment variable names

Set values only in the approved process environment. Never put them in the
repository, a shell history file, a report, or a command argument.

- `DHOIP_PRODUCTION_CLERK_USER_ID`
- `DHOIP_APPROVAL_REFERENCE`
- `DHOIP_OPERATOR_REFERENCE`
- `DHOIP_RECOVERY_POINT_REFERENCE`
- `DHOIP_EXECUTION_AUTHORIZED=yes` (apply only)
- `DHOIP_MAINTENANCE_STATE_DIR` (optional external record directory)
- `DHOIP_ALLOWED_MAINTENANCE_PRINCIPALS` (optional; default `postgres`)
- `DHOIP_ACCEPT_BYPASSRLS=yes` (required for the current `postgres` route)
- `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`
- `PGSSLMODE=verify-full` and optional `PGSSLROOTCERT` (certificate-verified TLS
  required for apply/preflight/verify/reconcile)

## Procedure

### 1. Confirm the identity verification report

Open `docs/03-delivery/DHOIP-PRODUCTION-CLERK-IDENTITY-VERIFICATION.txt` and
confirm Final result: PASS and that the fingerprint matches the approved
identity. Do not print the identity.

### 2. Confirm the recovery point

Complete the recovery-point evidence procedure above and set
`DHOIP_RECOVERY_POINT_REFERENCE`.

### 3. Apply the maintenance-audit DDL (separate authorization)

`database/11-maintenance-audit/01-maintenance-audit.sql` is prepared but not
applied. Apply it only through the approved owner-capable migration process. Do
not apply it as the unprivileged runtime role.

First run the read-only preflight
`scripts/maintenance/audit-ddl-preflight.sql` in the approved session. It
reports whether the session can create in schema `dhoip`, whether it can
`SET ROLE dhoip_owner`, and whether the table already exists.

- If `can_create_dhoip` is true, apply the DDL directly in that session.
- If `SET ROLE dhoip_owner` is available (`set_option = true`), apply the DDL
  after `SET LOCAL ROLE dhoip_owner`.
- If both are false and `is_superuser` is off, stop. Do not grant broad schema
  privileges or disable RLS. Use an approved owner-capable maintenance
  connection instead.
- An explicitly approved platform-superuser SQL Editor session is a broader
  trust boundary and requires separate approval.

The current production direct `postgres` session does not satisfy either
capability, and the target Supabase project is not linked to the authenticated
CLI. The DDL application therefore remains an approval gate.

After application, run `scripts/maintenance/audit-ddl-verify.sql` and verify
owner, FORCE RLS, owner-only policy, append-only/reference triggers, SECURITY
DEFINER/search_path, and that `anon`, `authenticated`, `dhoip_app`, and
`service_role` gained no privilege.

### 4. Preflight

```bash
npm run maintenance:preflight
```

This is read-only. It validates inputs, the exact target, the approved
before-state hash, the role/permission/department baseline, production-identity
collisions, and atomic-audit availability. It prints only booleans and hashes.

### 5. Execute (separate authorization required)

Only after the readiness review and a separate authorization:

```bash
node scripts/maintenance/production-clerk-relink.mjs --apply
```

The tool requires `DHOIP_EXECUTION_AUTHORIZED=yes`. It opens a serializable
transaction, takes an advisory transaction lock and assignment-table locks,
locks the target row, re-validates every invariant, updates only
`clerk_user_id` and `updated_at`, computes before/after hashes, inserts the
primary audit row atomically, and commits only after all checks pass.

### 6. Verify

```bash
npm run maintenance:verify
```

This re-runs the post-commit checks against the external record: one active
target, exactly one production mapping, the target is `DHC-ADMIN-0001`, the old
mapping is absent when the old identity is available, no other employee owns the
production identity, the after-state hash matches the committed hash, the
baseline is preserved, the primary audit event exists, role attributes are
unchanged, and FORCE RLS remains enabled.

### 7. Reconcile an uncertain outcome

If the client stopped after commit or verification, run:

```bash
npm run maintenance:reconcile
```

It determines the authoritative database outcome, appends the missing atomic
verification event when safe, and updates the external execution record. It
never reverses a committed identity change.

## Recovery and rollback

- Before commit: any failure rolls back the update and audit insert. Nothing is
  partially applied.
- After commit, before verification: the external record remains
  `VERIFICATION_PENDING`. Run `--reconcile`.
- Verification failure after commit: the external record becomes
  `VERIFICATION_FAILED`. Do not update again automatically. Preserve evidence
  and obtain separate approval for a corrective action.
- Provider-level restore: if the relink causes an unexpected problem, restore
  the production project to the independently verified recovery point using the
  Supabase provider workflow, with provider authorization. This is an
  out-of-band operation and is not performed by this tooling.
- Targeted reversal: reverting `clerk_user_id` is a new write. It requires a new
  approval reference, a new change reference, and an independent review. It is
  never automatic and never part of reconciliation.
- Never drop the maintenance audit table to hide a failed operation.

## Vercel and Hostinger effect

The schema supports exactly one `clerk_user_id` per employee.

- **Hostinger Production:** after the relink, the verified Production identity
  resolves to `DHC-ADMIN-0001` and can authenticate against the Production app.
- **Vercel Development:** the administrator's Development identity no longer
  resolves to `DHC-ADMIN-0001`. The Vercel application keeps running, and other
  Development-linked employees are unaffected, but that administrator loses the
  Development employee mapping.
- No `clerk_user_id` is written to Vercel or Hostinger configuration by this
  tooling.

If simultaneous Development and Production administrator access is required,
this single-column design cannot provide it. That is a separate design decision
and is not implemented here.

## Evidence retention

The external execution record is stored outside the repository (default:
`%USERPROFILE%\Documents\DHOIP-Operations\maintenance` on Windows). It contains
references, hashes, timestamps, and status transitions, never raw Clerk IDs,
emails, passwords, tokens, or connection strings. Retain it with the approval
record and the recovery-point evidence.

The database-atomic primary event, the post-commit verification event, and any
reconciliation event contain only hashes, references, and evidence. The existing
`employee_audit_events` table is not used and no actor is fabricated.

## Deliberately not performed by this task

- No relink execution.
- No production employee update.
- No DDL or migration application.
- No role, grant, membership, or RLS change.
- No Clerk configuration change.
- No Vercel or Hostinger deployment/configuration change.
- No Supabase reset, restore, or replacement.
- No Git commit, push, reset, clean, stash, or discard.
