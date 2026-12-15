# Stage 4 — Approved Production Administrator Access Recovery (Execution Report)

**Date:** 2026-12-07
**Repository/worktree:** `C:\projects\DHOIP-V1.0-Worktree`
**Branch:** `feature/hostinger-production-readiness`
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`
**Production application:** `https://dare2caremedhub.com/`
**Approved Supabase project:** `hdxjlkhhvjdyrhmquvho`

Evidence labels: `[OBSERVED]`, `[DOCUMENTED]`, `[INFERRED]`, `[UNVERIFIED]`, `[BLOCKED]`.

> **ISOLATED RESTORE REHEARSAL WAIVED BY USER.** The user explicitly approved
> proceeding with the existing completed physical backups and waived the isolated
> restore rehearsal for this recovery. No restore was performed. The backups are
> **not** restore-tested.

---

## A. Executive Outcome

**BLOCKED — PRECONDITION FAILURE.**

The approved write operations were **not executed**. The decisive precondition —
an authorized owner-capable database execution route — is unavailable, and the
Drizzle migration journal cannot be read or reconciled:

- `[OBSERVED]` `MIGRATION_DATABASE_URL` and `BOOTSTRAP_DATABASE_URL` both fail
  with `(EAUTHQUERY) user not found in the database` (user
  `dhoip_migrator.<ref>` at the pooler).
- `[OBSERVED]` The only working connection, `DATABASE_URL`, authenticates as
  `dhoip_app` with `is_superuser=off`, `pg_has_role(...,'dhoip_owner','MEMBER') =
  false`, and `pg_has_role(...,'authenticated','MEMBER') = true`. It cannot read
  `drizzle.__drizzle_migrations` (`permission denied for schema drizzle`) and
  cannot `SET ROLE dhoip_owner`.
- `[OBSERVED]` No new owner-capable variable exists in the local environment;
  the desktop `DATABASE_URL` points to a different project (`rrlf…`) and does not
  resolve.
- `[OBSERVED]` No superuser connection was used, no role was created, and no
  privilege was granted or bypassed.

Per the stage rules ("If the owner-capable route is unavailable, stop"; "If
migration history cannot be reconciled safely, stop"), the migration and repair
were not attempted. All other preconditions were verified.

---

## B. Target and Backup Evidence

### Supabase target

- `[OBSERVED]` Project `hdxjlkhhvjdyrhmquvho` is `ACTIVE_HEALTHY` in
  `supabase projects list`.
- `[OBSERVED]` Worktree `DATABASE_URL`/`MIGRATION_DATABASE_URL` resolve to
  `hdxjlkhhvjdyrhmquvho` (ref only inspected; no URL/credential printed).
- `[OBSERVED]` The previously supplied `…vbo` reference remains invalid
  (NXDOMAIN and absent from the account). It was not used.
- `[OBSERVED]` Read-only database identity: database `postgres`,
  `current_user/session_user = dhoip_app`, `transaction_read_only = on`.
- `[UNVERIFIED]` The live Hostinger deployment's Supabase binding. The user
  confirmed `…vho` as the intended project; Hostinger environment evidence is not
  available, so the deployed application's DB binding is not independently proven.

### Backups

- `[OBSERVED]` 8 physical backups remain visible, all `COMPLETED`.
- `[OBSERVED]` Latest backup: **2026-12-07T06:28:17.080Z** (unchanged from Stage 3).
- `[OBSERVED]` No in-place restore, no paid infrastructure, and no restore were
  initiated.
- **ISOLATED RESTORE REHEARSAL WAIVED BY USER.** Backups are available, but
  restoreability was not tested.

---

## C. Migration 0006

- `[OBSERVED]` Authoritative file: `drizzle/0006_system_admin_permission_separation.sql`
  (the nonexistent `supabase/migrations/` path was not used).
- Raw SHA-256: `c9fe4e0b6cc2b1c15d25c1a13a65b68018c61711974124a2429da601978c8c5c`
- Canonical SHA-256 (runner): `5fbfa5cc53a7bec885fdaf53745451de30bc097257a5600e4165583e65beacc0`
- `[OBSERVED]` **Not applied.** Production currently has no separation function,
  no `role_permissions_system_admin_separation` trigger, and no
  `*_require_active_department` policies.
- `[OBSERVED]` `system_admin` still holds **17** permissions (0006 absent).
- `[OBSERVED]` **Migration 0005 is not applied** (`dhoip.staff_write` absent).
- `[OBSERVED]` All 0006 prerequisites (tables, columns, RLS + FORCE RLS) exist in
  the verified project; the migration is additive and matches the reviewed
  Stage 2/3 evidence.
- `[BLOCKED]` **Migration journal cannot be reconciled:** `dhoip_app` cannot read
  `drizzle.__drizzle_migrations`; the migrator/bootstrap identities fail
  authentication. Whether 0005/0006 are journaled cannot be confirmed.
- `[BLOCKED]` **No owner-capable route** exists to create the function/trigger/
  policies and delete the clinical grants safely.

**Result:** 0006 was **not** applied. No documented bypass, manual journal edit,
or improvised execution was used.

---

## D. Administrator Identity Repair

- `[OBSERVED]` Intended Clerk user `user_3N1Up2TjRr4Vx6qPeRmRLculJLF` exists in
  the Production instance `ins_3MbDsPEwS87upGBniorGeqKmeNN`, is not
  banned/locked/deprovisioned, and has a verified primary email.
- `[OBSERVED]` Employee `e170a622-54cc-47a9-9c7b-0596f33e927b` exists, is
  `active`, holds only `system_admin`, has no department, and maps to the
  orphaned Clerk identity `user_3Mj6JY0i9Ip16kbdNqQ0Gl6QtQS`.
- `[OBSERVED]` Intended mapping count = 0; orphan mapping count = 1; employee
  audit count = 1.
- `[OBSERVED]` The orphaned Clerk identity is absent (404) from the Production
  instance.
- `[OBSERVED]` The four recovery SQL files match the Stage 3 hashes exactly:

| File | SHA-256 |
|---|---|
| `01-preflight.sql` | `747e959912213ac4a15393bd2bcff1d0ef60f668162bfaca8ccc7daa614162c4` |
| `02-repair.sql` | `b8dda350704a1bf8e42e48c4b0d40835588404b32b8c8250147d796689209418` |
| `03-verify.sql` | `fb9926458c959c6b4213c6fb9644cb3ac929ae2850a3fcf17b37b87c402f1d7c` |
| `04-rollback.sql` | `6946c0e71e9b3260cd2bc3d0e8daed5663e6e4445ccd6bbcdd9145954ddf8d48` |

- `[OBSERVED]` The preflight would pass the state checks (orphan, active,
  single role, intended unmapped), but the 0006 separation flags are false
  because 0006 is absent.
- **Repair NOT executed.** Employee ID, roles, department, audit, and all other
  employees are unchanged (no write occurred).
- **No rollback was needed or executed.**

---

## E. Application Verification

**NOT PERFORMED.** Because the database repair was not executed, and because no
authenticated administrator session was available, the following were **not**
tested and are **not claimed**:

- Administrator login / Clerk authentication against the live app.
- Resolution of the authenticated user to the repaired employee record.
- Access to the authorized application area (no access-denied redirect).
- Department-management access, department creation, activation, or assignment.
- Staff provisioning or staff department assignment.
- Application-level permission/RLS boundary behavior for a newly provisioned
  user.

Database state was verified read-only, but that is **not** application-level
success. No real staff member, department, or Clerk account was created. No
source code was changed.

---

## F. Deferred Issues

`[DOCUMENTED]` The registry employee (`user_3MliXKutX39DWt6Oc3xHWWcK88o`) and
doctor employee (`user_3MmYkvF7MMrnOqowyTsMVtsm8tS`) mappings were **not**
changed, repaired, or investigated further. They remain outside this recovery
scope and are also 404 in the Production Clerk instance (recorded in Stage 3).

---

## G. Repository Integrity

- `[OBSERVED]` Initial state: branch `feature/hostinger-production-readiness`,
  HEAD `686f025220e8a25d0539b071920762004ee620c1`, **110 entries, 34 modified,
  76 untracked, 0 deleted**, `git diff --check` clean.
- `[OBSERVED]` Final state: unchanged counts; `git diff --check` clean.
- `[OBSERVED]` No application source, migration, or recovery SQL file was
  modified; all four SQL hashes match Stage 3.
- `[OBSERVED]` The only new artifact is this report
  (`docs/production-admin/STAGE-4-PRODUCTION-ADMIN-RECOVERY-EXECUTION-REPORT.md`),
  inside the already-untracked `docs/production-admin/`.
- `[OBSERVED]` No commit, push, merge, or deployment occurred. No reset, clean,
  stash, or checkout occurred.

---

## H. Remaining Work

1. **Configure an authorized owner-capable execution route** in the local
   environment (do not paste credentials into chat/source/reports). It must:
   - connect to `hdxjlkhhvjdyrhmquvho`,
   - be verifiably owner-capable (or otherwise authorized to apply 0006 and run
     the repair),
   - allow reading/reconciling the Drizzle migration journal,
   - be non-superuser if the approved policy requires it.
2. **Reconcile migration history** and confirm 0006 is not already journaled;
   then apply **0006 only** (never 0005), verify the six-permission separation,
   trigger, and seven policies.
3. **Execute the approved repair** (`02-repair.sql`) as `dhoip_owner`, then
   `03-verify.sql`.
4. **Verify application access** with the intended administrator (login,
   department management/creation, staff provisioning) — only after the repair.
5. **Separately** address the deferred registry/doctor Clerk mappings.

**No Production write, migration, repair, Clerk change, Hostinger change, commit,
or deployment occurred in Stage 4.** The recovery remains blocked solely on the
missing authorized owner-capable execution route and journal reconciliation.
