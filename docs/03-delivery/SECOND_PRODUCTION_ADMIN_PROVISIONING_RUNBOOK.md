# Second Production Administrator Provisioning Runbook

**Status:** prepared, not executed. This runbook prepares a new, independent
`system_admin` employee for the Hostinger Production Clerk identity. It does not
relink or modify the existing Vercel administrator (Admin A), does not use the
first-admin bootstrap, and exposes no public endpoint.

**Governance migration required:** the local H1 correction
(`0006_system_admin_permission_separation.sql`) removes clinical/patient-record
and financial grants from `system_admin`, adds an anti-escalation trigger, and
enforces active-department RLS. Do not execute Production provisioning until
`0006` has been applied and read-only verified under an authorized change and
the H1 report's blockers are cleared. This is pre-existing role data, not a
reason to widen the signed provisioning path.

## 1. Security model

- **Create-only.** The target Clerk identity must not already map to an employee,
  and the employee number must be new.
- **Signed attestation.** The issuer verifies the Production Clerk user, requires
  an explicit expected Clerk instance, and signs a short-lived payload with the
  attestation key. The database verifies the HMAC and binds the target Clerk ID,
  email, name, Clerk instance, deployment instance, environment, employee number,
  approval reference, expiry and nonce. A caller-supplied boolean is not proof.
- **Separate privileges.** The issuer has the attestation key and the
  `issue_system_admin_receipt`/`void_system_admin_receipt` functions. The
  provisioner has no Clerk secret, no target overrides, and only
  `provision_system_admin`/status. Neither role has direct table access.
- **Receipt lifecycle.** Receipts are `issued`, `consumed`, `expired`, or
  `voided`. Expired and voided receipts do not block a replacement. An active
  receipt can be voided by the issuer; a consumed receipt cannot be voided or
  reused.
- **PII protection.** Raw Clerk ID, email and names are encrypted with the
  database-only PII key and compared with keyed HMACs. After consumption the
  encrypted fields are redacted. The audit stores hashes and the approval
  reference, not raw Clerk ID/email/name.
- **Controlled staff writes.** The application runtime no longer has direct
  INSERT/UPDATE grants on staff tables. Legitimate staff mutations call
  `dhoip.staff_write(text,text)` with a server-signed actor assertion; the
  database re-checks the actor and permission. `request.*` GUCs are not proof of
  authorization.
- **Admin A protection.** Guard triggers reject all non-owner writes to
  `employees`, `employee_roles`, `employee_departments`, and
  `protected_employees`. The controlled staff-write function applies the same
  protected/active-administrator guard to session-revocation records. Admin A is
  also explicitly recorded in `protected_employees`. A platform owner/superuser
  remains a trust boundary; the guard is not tamper-proof against that principal.

## 2. Approved inputs

Record these in the change record, not in this file or the execution log:

- Production Clerk user ID (`user_...`) and verified primary email.
- New employee number for Admin B.
- Approval/change reference.
- Supabase project reference (deployment fingerprint).
- Production Clerk frontend API host derived from the `pk_live_` key.
- Expected receipt ID and expected employee number for the provisioner gate.
- Admin A employee number/UUID.
- Attestation key ID + 32-byte key (issuer secret store).
- PII key ID + 32-byte key (database owner secret store; not shared with the CLI).
- Staff-write key ID + 32-byte key (application runtime secret store; DB owner).
- Recovery point and operator reference.

The exact Production Clerk identity must be verified using the established method
in `docs/03-delivery/DHOIP-PRODUCTION-CLERK-IDENTITY-VERIFICATION.txt`; a verified
email alone is not sufficient.

## 3. Prerequisites

- PostgreSQL 16+ (the migration runner reads PG16 membership columns).
- `pgcrypto` in the `extensions` schema (or `public`). The migration probes HMAC
  and fails closed if HMAC is unavailable. It does not by itself prove PGP is
  usable, so run an owner-only PGP encrypt/decrypt round trip with disposable
  data after migration and record the result; never print the PII key or
  plaintext.
- `authenticated`, `anon`, and `service_role` already exist.
- The two provisioning roles from
  `database/12-second-admin-provisioning/00-provisioning-roles.sql`.
- A timed, owner-capable migration window. Do not create standing `dhoip_owner`
  membership.
- The canonical migration approval manifest (LF-normalized hashes; `0005` has no
  legacy aliases).
- No issuer/provisioner/PII secret in the Hostinger web runtime. The staff-write
  key is required there and is not an issuer/provisioner/PII secret.

The `01`, `02`, and `03` helper scripts set `ON_ERROR_STOP` and begin with
`SET ROLE dhoip_owner`; they fail if the session cannot assume that role. For
`03`, place the three key IDs/purposes/values in a mode-0600/ACL-restricted CSV
with header `key_id,purpose,key_hex` at `signing-keys.csv` in a protected working
directory, and remove it after use. The script reads that fixed relative path
with `\copy`, not SQL literals. Never pass key material on the command line, in
shell history, or in psql `\set` variables. The issuer/provisioner
connections must use a direct PostgreSQL or session-mode connection. The CLI
requires both `session_user` and `current_user` to be the intended provisioning
role; `authenticator`, `postgres`, application identities, and role-switched
session users are rejected. Transaction-mode pooling on port `6543` or with
`pgbouncer=true` / `pool_mode=transaction` is rejected because it does not
preserve session identity or state. Each run also rechecks the provisioning
role's attributes, unexpected incoming and outgoing memberships, and absence of
`SET`/`USAGE` on `dhoip_owner`. `--preflight` now connects to the database and
performs the same principal/role checks as `--issue`; it does not issue or
consume a receipt. After a confirmed successful `--apply`, the provisioner
removes the consumed one-time token file; a failed or uncertain transaction
leaves the file in place.

Migrations must use a direct or session-mode connection because
`scripts/db/migrate.mjs` requires the session user to be `dhoip_migrator` and
holds a session advisory lock. Transaction-mode pooling is not supported. If
pgcrypto is installed in a separate `extensions` schema, grant `USAGE` on that
schema to `dhoip_owner` before applying `0005`.

## 4. Ordering

1. Create the two provisioning roles with `00-provisioning-roles.sql` as the
   approved non-superuser `postgres` CREATEROLE administrator, or as
   `supabase_admin`. `postgres` creation records the exact bootstrap incoming
   row (`member=postgres`, `grantor=supabase_admin`, ADMIN-only); superuser
   creation records no incoming row. Any other creator or membership shape is
   rejected by `00`. Do not rerun the fresh-install bootstrap on Production.
2. Apply `drizzle/0005_second_admin_provisioning.sql` through the approved
   owner-capable window.
3. Insert the three signing keys with `03-signing-keys.sql` in the
   owner-capable session.
4. Run `02-deployment-identity-and-protected-admin.sql` after replacing its
   placeholders. It is create-only for the deployment identity and asserts Admin
   A is active with an active `system_admin` role.
5. Run `01-verification.sql` read-only and record the output.
6. Issue the one-time receipt.
7. Apply the receipt with the provisioner.
8. Verify the employee, role, audit, receipt state, Admin A preservation, staff
   writes and Hostinger sign-in.

## 5. Migration and approval integrity

```powershell
$env:MIGRATION_DATABASE_URL = '<approved dhoip_migrator connection>'
$env:MIGRATION_EXPECTED_DATABASE = '<approved database name>'
$env:MIGRATION_LOCK_TIMEOUT = '10s'
$env:MIGRATION_STATEMENT_TIMEOUT = '300s'
npm run db:migrate:status
npm run db:migrate
```

The runner canonicalizes migration line endings to LF and verifies the canonical
SHA-256 in `scripts/db/approved-migrations.json`. Historical journal hashes are
accepted only through an explicit `journalSha256Aliases` entry; an arbitrary
substitution fails. The `0002` and `0003` aliases are exact historical
CRLF/transpilation-era journal hashes; `0004` aliases are the parent/CRLF blobs
described below. `0005` has no aliases and must match the canonical hash.

The runner performs final ownership/ACL/default/RLS/journal verification inside
the pending migration transaction before commit. A verification failure rolls
back the pending DDL and journal rows. A genuinely uncertain COMMIT
acknowledgement or post-commit observational failure is a separate reconciliation
condition. Stop, preserve evidence, and follow the approved reconciliation
procedure; never
rerun an already-committed migration automatically.

**Known 0004 reconciliation.** `drizzle/0004_unknown_shotgun.sql` at HEAD is the
236-byte LF blob (`64345d80â€¦`). The parent blob is 237 bytes (`76ab10e3â€¦`), and
the old manifest hash `e5be038aâ€¦` corresponds to the HEAD content with a synthetic
CRLF appended, not to a committed blob. The canonical manifest now approves
`64345d80â€¦` and accepts the genuine historical journal hashes as explicit
aliases. If a target database journaled a different hash, stop and reconcile the
journal and manifest together with the approval owner; do not edit migration SQL
or append line endings to force a match.

## 6. Issuer preflight and issuance

Set these only in the controlled issuer shell. Never put them in Hostinger/Vercel
runtime configuration or logs.

```powershell
$env:PROVISIONING_ISSUER_DATABASE_URL = '<dhoip_provisioning_issuer connection>'
$env:CLERK_PRODUCTION_SECRET_KEY = '<sk_live_...>'
$env:CLERK_PRODUCTION_PUBLISHABLE_KEY = '<pk_live_...>'
$env:DHOIP_TARGET_CLERK_USER_ID = '<approved Production user_...>'
$env:DHOIP_EMPLOYEE_NUMBER = '<new Admin B employee number>'
$env:DHOIP_APPROVAL_REFERENCE = '<approved change reference>'
$env:DHOIP_TARGET_DEPLOYMENT_INSTANCE = '<Supabase project reference>'
$env:DHOIP_EXPECTED_CLERK_INSTANCE = '<Production Clerk frontend API host>'
$env:DHOIP_PROVISIONING_ATTESTATION_KEY_ID = '<key uuid>'
$env:DHOIP_PROVISIONING_ATTESTATION_KEY = '<64 hex>'
$env:DHOIP_RECEIPT_TTL_SECONDS = '300'
$env:DHOIP_RECEIPT_TOKEN_FILE = '<protected token file path>'
$env:PGSSLMODE = 'verify-full'
$env:PGSSLROOTCERT = '<approved CA bundle path>'

npm run provision:issue -- --preflight
```

The preflight requires an explicit expected Clerk instance, verifies the
Production Clerk user and token destination, and performs no database write.
Before signing, it must prove that the secret key and publishable key belong to
the same Clerk application/instance: the authenticated `/v1/instance` response
must be a production instance, and `/v1/domains` must independently show the
frontend API host decoded from the publishable key. A publishable-key host alone
is not proof. The verified target ID and email come from that authenticated
Clerk response, not operator-supplied identity fields. Then:

```powershell
$env:DHOIP_EXECUTION_AUTHORIZED = 'yes'
npm run provision:issue -- --issue
```

The command prints the receipt ID and token-file path, never the raw token. The
token file is created exclusively with Windows ACL protection when running on
Windows; on POSIX it is mode 0600. If publication fails, the CLI attempts to void
the receipt. If voiding also fails, it reports the receipt ID and requires the
manual owner recovery step; it does not claim success.

## 7. Provisioner preflight and apply

In a separate controlled shell with no Clerk, attestation or PII key:

```powershell
$env:PROVISIONER_DATABASE_URL = '<dhoip_provisioner connection>'
$env:DHOIP_RECEIPT_TOKEN_FILE = '<the same protected token file>'
$env:DHOIP_EXPECTED_RECEIPT_ID = '<receipt ID from the issuer>'
$env:DHOIP_EXPECTED_EMPLOYEE_NUMBER = '<new Admin B employee number>'
$env:PGSSLMODE = 'verify-full'
$env:PGSSLROOTCERT = '<approved CA bundle path>'

npm run provision:apply -- --preflight
```
The preflight requires `found=true`, state `issued`, and a match for the expected
receipt ID and employee number. It prints only
the state and receipt ID, never
the token, target identity, or employee UUID. A consumed, expired, voided,
unknown, or mismatched receipt fails closed. After a confirmed successful apply,
the CLI removes the consumed token file; a failed or uncertain transaction leaves
it in place. Then:

```powershell
$env:DHOIP_EXECUTION_AUTHORIZED = 'yes'
npm run provision:apply -- --apply
```

The apply revalidates the receipt ID, employee number, found/issued state, and
identity binding inside the provisioning transaction before consuming the token.
A successful preflight is not authorization. The apply prints the new employee
UUID and audit-event UUID; it does not print the token, Clerk ID, or email.
The CLI removes the token file only after the
result is confirmed by the database; do not manually delete it after an uncertain
outcome.

## 8. Post-provisioning verification

Record evidence with secrets and PII redacted. Confirm:

1. The new employee is active with an active `system_admin` role.
2. The new employee UUID differs from Admin A's UUID.
3. The receipt is `consumed`, its encrypted PII fields are redacted, and the
   consumption points at the new employee.
4. `provisioning_audit_events` contains exactly one `receipt.issued`, one
   `employee.system_admin.provisioned`, and one `receipt.redacted` event for the
   receipt, with no raw Clerk ID/email/name.
5. Admin A's UUID, Clerk ID, employee number, status, roles, effective
   permissions, departments and audit history are unchanged.
6. `protected_employees` contains Admin A and the guard triggers are enabled.
7. A normal staff write through the application still works (for example,
   assigning an eligible non-admin role or department to a non-admin employee).
8. The Hostinger deployment uses the Production Clerk `pk_live_`/`sk_live_` pair,
   the Hostinger domain is in Clerk allowed origins/redirects, and `DATABASE_URL`
   is `dhoip_app` with TLS. Run `npm run verify:production-env`.
9. The Hostinger user signs in through the Production instance and resolves
   through `employees.clerk_user_id = subject.sub`.

## 9. Failure and recovery

- **Issuer preflight fails:** no receipt is created. Correct the input or approval.
- **Issuance commits but token publication fails:** the CLI attempts to void the
  receipt. If voiding succeeds, re-run issuance with a new token path. If voiding
  fails, report the receipt ID and obtain the approved owner recovery.
- **Token lost while the receipt is active:** the issuer may void it if the token
  hash is available. If the token hash is lost too, wait for expiry; the next
  issuance marks the expired receipt and creates a replacement. Expiry alone is
  not a void; the state must be recorded.
- **Provisioner fails before commit:** the transaction rolls back; the receipt is
  still active and can be retried.
- **Apply commits but verification fails:** do not rerun the receipt. Preserve
  evidence and obtain a separate corrective approval.
- **Admin A appears changed:** stop and escalate. Only an owner-capable operation
  can modify Admin A; do not attempt an automatic repair.

**PII retention.** Consumed receipts are redacted in the provisioning
transaction. Expired and voided receipts retain only encrypted target fields
under the database-only PII key; no plaintext Clerk ID/email/name remains in the
receipt. After the approved audit-retention period, an owner-capable, separately
approved purge/redaction operation may clear those encrypted fields; do not
delete audit rows. Because the `system_admin_provisioning_receipts_lifecycle`
trigger makes terminal receipts immutable, the owner procedure is: begin a
transaction, `set local role dhoip_owner`, disable that trigger, update only the
encrypted target columns to null plus `redacted_at = clock_timestamp()` for the
selected terminal receipt, re-enable the trigger, commit, and record the purge
decision in the change record. Do not use this procedure on issued or consumed
receipts.

## 10. Hostinger runtime checklist

- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` are the Production
  `pk_live_`/`sk_live_` pair. Rebuild after changing the public key.
- Hostinger HTTPS domain is in Clerk Production allowed origins/redirects;
  sign-up is disabled.
- `DATABASE_URL` is the runtime `dhoip_app` connection with TLS; never a
  superuser, `service_role`, or `BYPASSRLS` credential.
- `STAFF_WRITE_KEY_ID` and `STAFF_WRITE_SIGNING_KEY` are present only in the
  application server runtime secret store. They are required for staff writes.
  They are not the attestation or PII keys. The staff-write key is symmetric and
  shared by every runtime instance; rotate it through `signing_keys.active` and
  `retired_at` under a separate approved operation.
- `MIGRATION_DATABASE_URL`, `PROVISIONING_ISSUER_DATABASE_URL`,
  `PROVISIONER_DATABASE_URL`, `BOOTSTRAP_DATABASE_URL`,
  `BOOTSTRAP_CLERK_USER_ID`, `BOOTSTRAP_EMPLOYEE_NUMBER`,
  `CLERK_PRODUCTION_SECRET_KEY`, `CLERK_PRODUCTION_PUBLISHABLE_KEY`, the
  attestation/PII key material, the exact `DHOIP_RECEIPT_TOKEN_FILE` path, and
  test/admin database URLs are not present in the Hostinger runtime. Keep
  `ALLOW_DESTRUCTIVE_DB_TESTS` and `STAGE_B_LIVE_TESTS` absent or `0`.
- Before provisioning, the Hostinger user sees `/access-denied`. After
  provisioning and a fresh sign-in, the user resolves to the new `system_admin`.

## 11. Relink and bootstrap interaction

The existing Clerk identity relink tooling is not used for Admin B. The guard
blocks non-owner Clerk identity changes. Any future relink requires its own
approved owner-capable procedure. Do not weaken the guard for the old relink
path.

Do not use `bootstrap:admin` or `BOOTSTRAP_*` tooling for the second
administrator. The first-admin bootstrap refuses when an unrevoked
`system_admin` exists, but it remains an owner-capable recovery path outside the
signed receipt lifecycle. Treat it and the legacy relink as prohibited during
second-administrator provisioning.
