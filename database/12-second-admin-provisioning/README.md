# Second administrator provisioning package

This package prepares a **create-only** second `system_admin` employee for the
Hostinger Production Clerk identity while preserving the existing Vercel
`system_admin` (Admin A). It does not relink Admin A, does not reuse the first-admin
bootstrap, and adds no public endpoint.

## Prerequisites

- PostgreSQL 16+ (the migration runner reads PG16 membership columns).
- `pgcrypto` installed in the `extensions` schema (or `public`). The migration
  probes HMAC and fails closed if HMAC is unavailable. Run an owner-only PGP
  encrypt/decrypt round trip after applying `0005`; the migration does not
  independently prove the PGP functions are usable.
- Runtime roles `authenticated`, `anon`, and `service_role` already exist.
- A timed, owner-capable migration window. Do not create standing `dhoip_owner`
  membership.
- The additive roles from `00-provisioning-roles.sql`.
- Three independent 32-byte signing keys (attestation, PII, staff-write) supplied
  through the approved secret process.

## Ordering

1. Create `dhoip_provisioning_issuer` and `dhoip_provisioner` with
   `00-provisioning-roles.sql`.
2. Apply `drizzle/0005_second_admin_provisioning.sql` through the approved
   owner-capable migration window.
3. Insert the signing keys with `03-signing-keys.sql` in the owner-capable
   session. The attestation key is shared with the issuer CLI; the PII key stays
   in the database; the staff-write key is shared only with the application
   server runtime. The script reads `signing-keys.csv`
   (`key_id,purpose,key_hex`) from the protected current working directory via
   `\copy`; a matching existing key ID is accepted; a conflicting
   purpose/material/state fails closed. Do not place key material in SQL
   literals or shell history.
4. Run `02-deployment-identity-and-protected-admin.sql` after replacing its
   placeholders. It is create-only for the deployment identity and asserts that
   Admin A exists, is active, and has an active `system_admin` role.
5. Run `01-verification.sql` read-only and record the output.
6. Issue the one-time receipt with the issuer CLI, then apply it with the
   provisioner CLI. See
   `docs/03-delivery/SECOND_PRODUCTION_ADMIN_PROVISIONING_RUNBOOK.md`.

## Security properties

- **Signed authorization.** The issuer CLI verifies the Production Clerk user,
  requires an explicit expected Clerk instance, and signs a short-lived payload
  with the attestation key. The database verifies the HMAC and binds the target,
  instance, deployment, environment, employee number, approval reference,
  expiry and nonce. Caller-supplied verification booleans are not trusted.
- **Receipt lifecycle.** Receipts are issued, consumed, expired, or voided.
  Expired and voided receipts no longer block a replacement. The issuer can void
  an active receipt; a consumed receipt cannot be voided or reused.
- **PII protection.** Raw Clerk ID, email and names are encrypted with the
  database-only PII key and compared with keyed HMACs. After consumption the
  encrypted fields are redacted; the audit retains hashes only. Expired and
  voided receipts retain only encrypted fields under the database-only key until
  an approved owner retention/purge operation.
- **Controlled staff writes.** Direct `authenticated` INSERT/UPDATE on staff
  tables is revoked. Every legitimate staff mutation goes through
  `dhoip.staff_write(text,text)`, which verifies a server-signed actor assertion
  and re-checks the actor's database permission. Caller-controlled `request.*`
  GUCs are no longer proof of staff-write authorization. Active/protected
  administrator session-revocation records are owner-managed.
- **Existing administrator protection.** Non-owner writes to `employees`,
  `employee_roles`, `employee_departments`, and `protected_employees` are
  rejected by guard triggers. `dhoip_owner`-controlled workflows are the only
  direct write path. Active administrators cannot be modified or deactivated by
  the application runtime.
- **Audit.** Provisioning events are append-only and transactional. The audit
  records the DB login plus the signed approval reference; it cannot prove a
  human approver and is not tamper-proof against a database owner/superuser.
- **Limits.** A database owner/superuser can disable triggers or rewrite local
  data. The controls are enforced against ordinary runtime roles; owner/superuser
  custody remains a trust boundary.

## Relink interaction

The guard blocks non-owner Clerk identity changes. The existing relink tooling
is not used for this operation, and any future relink must run under a
separately approved owner-capable procedure.
