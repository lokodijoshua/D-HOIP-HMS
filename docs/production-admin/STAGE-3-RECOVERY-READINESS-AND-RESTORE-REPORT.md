# Stage 3 — Production Admin Recovery Readiness and Restore Verification

**Date:** 2026-12-07
**Repository/worktree:** `C:\projects\DHOIP-V1.0-Worktree`
**Branch:** `feature/hostinger-production-readiness`
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`
**Live application:** `https://dare2caremedhub.com/`
**Scope:** read-only Production investigation and isolated recovery validation
**Production writes / migrations / repair / Clerk / Hostinger changes:** none

Evidence labels: `[OBSERVED]`, `[DOCUMENTED]`, `[INFERRED]`, `[UNVERIFIED]`, `[BLOCKED]`.

---

## Baseline and ECC

- `[OBSERVED]` Baseline before investigation: branch
  `feature/hostinger-production-readiness`, HEAD
  `686f025220e8a25d0539b071920762004ee620c1`, **110 porcelain entries, 34
  modified tracked, 76 untracked, 0 deleted**, `git diff --check` clean.
- `[OBSERVED]` ECC is installed and active: `.opencode/instructions/INSTRUCTIONS.md`,
  `.opencode/ecc-install-state.json`, `.opencode/opencode.json`; 327 skills,
  19 agents, 105 commands.
- `[OBSERVED]` Reviewer runtime agents available in this session are `explore`
  and `general`; the ECC `security-reviewer`/`database-reviewer` persona files are
  not separate runtime agents. This stage applied the ECC database, security,
  migration, and application review lenses and reused the Stage 2 independent
  review of the repair SQL. **No claim is made that an ECC persona agent ran.**
- `[OBSERVED]` The working tree was not reset, cleaned, stashed, checked out, or
  overwritten. No application source, migration, or recovery SQL file was
  modified.

---

## A. Executive Decision

**BLOCKED — MULTIPLE ISSUES.**

Readiness cannot be approved because these independent gates fail:

1. **Production project identity:** the user-provided reference
   `hdxjlkhhvjdyrhmquvbo` is invalid (NXDOMAIN and absent from the account), while
   the verified project is `hdxjlkhhvjdyrhmquvho`. The live Hostinger binding is
   still unverified. `[BLOCKED]`
2. **Restore verification:** the required restore rehearsal was **not
   completed**, and PITR status is unverified. `[BLOCKED]`
3. **Migration history / execution channel:** the Production journal is
   unreadable and no verified owner-capable route exists. `[BLOCKED]`
4. **Hostinger / Clerk secret alignment:** the Clerk instance, application, and
   user are verified, but the deployed Hostinger secret-key binding is
   unverified. `[UNVERIFIED]`

The **administrator identity** and **recovery-package integrity** gates pass
against the accessible `…vho` project, but they cannot override the blockers
above.

---

## B. Supabase Project Verification

### Provided reference versus the verified project

| Reference | Source | DNS | Project list | Result |
|---|---|---|---|---|
| `hdxjlkhhvjdyrhmquvbo` | User Stage 3 statement | `[OBSERVED]` NXDOMAIN for both `db.<ref>.supabase.co` and `<ref>.supabase.co` | `[OBSERVED]` absent | **Invalid / not a project** |
| `hdxjlkhhvjdyrhmquvho` | Stage 1C/2 evidence and worktree `.env.local` | `[OBSERVED]` apex resolves (Cloudflare A records) | `[OBSERVED]` `ACTIVE_HEALTHY`, org `pxvkdzzkljgosiznplxr` | **Verified accessible candidate** |
| `rrlfkcemzecazkxqleei` | Desktop checkout `.env.local` | — | `[OBSERVED]` `ACTIVE_HEALTHY`, org `ibzjsynsingajreysyuf` | Different project; not used |

- `[OBSERVED]` Worktree `DATABASE_URL` and `MIGRATION_DATABASE_URL` both resolve
  to project reference **`hdxjlkhhvjdyrhmquvho`** (only the ref was extracted; no
  URL, password, or key was printed).
- `[OBSERVED]` The read-only Production connection succeeds only against
  `…vho`; its schema and data match the Stage 2 diagnosis exactly (3 employees,
  9 departments, the orphaned administrator row).
- `[OBSERVED]` The Hostinger deployment environment remains unreadable (no
  Hostinger integration; hPanel blocked). The live application exposes no
  Supabase project reference (server-side `DATABASE_URL` only).

**Result:**

- **VERIFIED MISMATCH** between the user-provided `…vbo` and the verified
  project `…vho`. `…vbo` is not a real/accessible project; the only project with
  the D-HOIP schema and the local deployment configuration is `…vho`.
- **The actual live Hostinger deployment reference remains UNVERIFIED.**
  Confirmation via Hostinger read-only environment evidence or an owner-signed
  statement is required. This is a hard blocker under the Stage 3 rules.

No project was silently substituted; no `supabase link` was run.

---

## C. Backup and Restore Evidence

| Claim | Status | Evidence |
|---|---|---|
| Backup exists | **YES** `[OBSERVED]` | 8 physical backups, all `COMPLETED`, one per day; latest **2026-12-07T06:28:17Z**, then 12-06 … 11-30 |
| Recovery capability (PITR) enabled | **UNVERIFIED** `[UNVERIFIED]` | `supabase backups list` exposes only physical backups; it does not report PITR. No dashboard/Management API PITR confirmation was available. |
| Restore was completed | **NO** `[OBSERVED]` | No restore was initiated. |
| Restore was independently validated | **NO** `[OBSERVED]` | No restored instance was queried. |

**RESTORE REHEARSAL NOT COMPLETED.**

Reason: an isolated restore requires a separate destination (for example a new
Supabase project or an approved isolated restore target). Creating paid
infrastructure or a new project is not authorized; restoring in place would
overwrite/disrupt the live Production database and is prohibited. No safe,
already-authorized isolated destination exists. Therefore the rehearsal could
not be performed without violating the restrictions.

The user's decision requires a restore rehearsal. **Backup availability is not
restoreability.** This gate fails until an authorized isolated restore mechanism
and PITR evidence are provided.

---

## D. Migration 0006 Assessment

- `[OBSERVED]` The task references `supabase/migrations/20261203000006_...`, but
  **`supabase/migrations/` does not exist** in the repository. The authoritative
  migration is `drizzle/0006_system_admin_permission_separation.sql`
  (canonical SHA-256 `5fbfa5cc53a7bec885fdaf53745451de30bc097257a5600e4165583e65beacc0`).
  The filename was not invented or renamed.
- `[OBSERVED]` Migration `0005` (`ef4cfb7e…`) is explicitly outside scope and is
  **not applied and not included**.

**Prerequisites:** `[OBSERVED]` all required tables and columns exist in `…vho`;
the seven clinical tables have RLS + FORCE RLS. The separation function, trigger,
and all seven `*_require_active_department` policies are absent. The schema is at
the `0004` level.

**Assessment:** `[OBSERVED]`/`[DOCUMENTED]` from the Stage 2 isolated tests:

- Additive; does not rewrite historical migrations.
- Reduces `system_admin` from 17 permissions to the **six** administrative keys
  and adds a trigger rejecting clinical grants (`42501`).
- Adds seven restrictive active-department policies.
- Does not block department/employee administration; a `system_admin` can manage
  all departments without a clinical department assignment.
- Preserves employee identity, roles, departments, and audit history; unrelated
  roles are unchanged.
- Not independently idempotent on direct re-apply (`CREATE FUNCTION` fails); the
  runner applies it once. `0006_snapshot.json` is absent, so Drizzle schema
  generation remains blocked.

**Migration history / journal:** `[OBSERVED]` `select from
drizzle.__drizzle_migrations` as `dhoip_app` returns **permission denied for
schema drizzle**. `[OBSERVED]` `dhoip_migrator` and bootstrap credentials both
fail with **`(EAUTHQUERY) user not found in the database`**. The journal still
cannot be read; whether `0005`/`0006` are recorded cannot be confirmed. The
actual schema/objects indicate `0004` with no `0005`/`0006`.

**Migration execution readiness: `[BLOCKED]`.** A safe, owner-authorized,
journal-aware route to apply **only 0006** does not currently exist. The
migration cannot be reconciled.

---

## E. Administrator Identity Assessment

- `[OBSERVED]` Intended Clerk user `user_3N1Up2TjRr4Vx6qPeRmRLculJLF` exists in
  the Production instance, is not banned/locked/deprovisioned, and has a
  verified primary email. `[DOCUMENTED]` The user confirmed this identity.
- `[OBSERVED]` Employee `e170a622-54cc-47a9-9c7b-0596f33e927b` exists, is
  `active`, holds exactly one active role (`system_admin`), has **no**
  department assignment, and currently maps to the orphaned Clerk identity
  `user_3Mj6JY0i9Ip16kbdNqQ0Gl6QtQS`.
- `[OBSERVED]` Intended Clerk ID mapping count = 0; orphan mapping count = 1.
- `[OBSERVED]` Employee audit history = 1 event.
- `[OBSERVED]` The orphan Clerk identity is **404** in the Production instance;
  the intended user is valid.
- `[OBSERVED]` The proposed repair SQL matches this live state: it would change
  only `clerk_user_id` (orphan → intended) and `updated_at`, append one audit
  row, and preserve the employee ID, roles, departments, and existing audit.
- `[OBSERVED]` After 0006 is applied, the resulting administrator permissions are
  exactly the six administrative keys and zero clinical permissions; the repair
  itself changes no roles or permissions.
- `[OBSERVED]` The repair cannot touch other employees; it targets one employee
  ID and guards the orphan mapping.

**Administrator identity/repair gate: PASS against `…vho`**, subject to the
project-identity, restore, migration-history, and Clerk/Hostinger blockers.

**Security ordering remains:** 0006 → verify separation → repair → verify access
→ separately investigate other mappings. Nothing was executed.

---

## F. Clerk and Hostinger Alignment

- `[OBSERVED]` `GET /v1/instance` (Production secret) returns
  `ins_3MbDsPEwS87upGBniorGeqKmeNN`, `environment_type: production`.
- `[OBSERVED]` `GET /v1/domains` returns `https://clerk.dare2caremedhub.com`.
- `[OBSERVED]` Clerk application `app_3MOMLreG0oWttCFFTd3NT9jYCrB` (`Dare2care
  HMS`) has production instance `ins_3MbDsPEwS87upGBniorGeqKmeNN` and
  development instance `ins_3MOMLsH5T13L8dayr2xlRYIAxJE`.
- `[OBSERVED]` Intended user `user_3N1Up…` is valid and active in that instance.
- `[UNVERIFIED]` **Hostinger's deployed `CLERK_SECRET_KEY` binding to this
  instance.** Hostinger environment access is unavailable. If the deployed
  secret belongs to a different instance, session verification and staff
  provisioning will fail beyond the mapping repair.
- No Clerk metadata, user, role, or Hostinger setting was changed.

---

## G. Execution-Channel Readiness

- `[OBSERVED]` `dhoip_app` works for read-only application queries
  (`SET TRANSACTION READ ONLY`, `SET ROLE authenticated`).
- `[OBSERVED]` `drizzle` journal is not readable by `dhoip_app`.
- `[OBSERVED]` `dhoip_migrator` and bootstrap credentials fail
  (`EAUTHQUERY: user not found in the database`).
- `[UNVERIFIED]` No authorized owner-capable execution route has been
  established for either the 0006 apply or the owner-run repair. No credential
  was created, no grant was changed, and no superuser workaround was used.

**Execution-channel readiness: `[BLOCKED]`.** The user must provide/authorize a
safe owner-capable, journal-aware route (or an approved reviewed-SQL apply with
journal reconciliation) before the recovery can proceed.

---

## H. Recovery Package Integrity

`[OBSERVED]` The four Stage 2 recovery files are unchanged and match the Stage 2
hashes exactly:

| File | SHA-256 | Stage 2 match |
|---|---|---|
| `database/13-admin-recovery/01-preflight.sql` | `747e959912213ac4a15393bd2bcff1d0ef60f668162bfaca8ccc7daa614162c4` | yes |
| `database/13-admin-recovery/02-repair.sql` | `b8dda350704a1bf8e42e48c4b0d40835588404b32b8c8250147d796689209418` | yes |
| `database/13-admin-recovery/03-verify.sql` | `fb9926458c959c6b4213c6fb9644cb3ac929ae2850a3fcf17b37b87c402f1d7c` | yes |
| `database/13-admin-recovery/04-rollback.sql` | `6946c0e71e9b3260cd2bc3d0e8daed5663e6e4445ccd6bbcdd9145954ddf8d48` | yes |

- `[OBSERVED]` Preflight is read-only and now reflects the live state: run after
  0006, it would show `current_matches_orphan=t`, `intended_unmapped=t`,
  `orphan_unique=t`, `single_active_role=t`, `active_system_admin=t`; the
  six-permission/clinical flags become true only after 0006.
- `[OBSERVED]` Repair has strict guards, serializable transaction, owner role,
  row/table locks, re-guarded update with row-count assertion, idempotency, and
  audit append.
- `[OBSERVED]` Rollback is conditional, owner-run, serializable, and refuses if
  the row is not bound to the intended identity or the orphan is already mapped.
- `[OBSERVED]` Verify checks intended mapping, six admin permissions, zero
  clinical permissions, orphan unmapped, and audit.
- No SQL file was modified in this stage.

---

## I. Deferred Work

- `[OBSERVED]` The registry employee maps to `user_3MliXKutX39DWt6Oc3xHWWcK88o`
  and the doctor employee maps to `user_3MmYkvF7MMrnOqowyTsMVtsm8tS`; both are
  **404 in the Production Clerk instance**.
- `[DOCUMENTED]` These mappings are explicitly deferred and were **not** changed,
  repaired, or investigated further. They remain outside this recovery scope.

---

## J. Exact Next Approval Required

Because the readiness gates fail, no recovery execution is authorized. The
smallest safe next steps, each requiring separate approval, are:

1. **Resolve the project identity.** Provide read-only Hostinger environment
   evidence that the deployed database URL reference is `…vho`, or provide the
   correct reference if it is not. (The provided `…vbo` is not a real project.)
   Until then, the live Production project is UNVERIFIED.
2. **Enable the restore rehearsal.** Provide PITR status/recovery window and an
   authorized isolated restore destination (creating a new project/paid
   infrastructure requires explicit approval) or an approved alternative. Run
   the rehearsal and validate schema, RLS/FORCE RLS, functions, triggers,
   migration objects, and the 0006 preflight against the restored copy.
3. **Establish the owner-capable execution channel.** Provide valid
   migrator/owner credentials or approve a reviewed-SQL 0006-only apply with an
   explicit journal-reconciliation plan; do not apply 0005.
4. **Confirm the Hostinger `CLERK_SECRET_KEY`** belongs to
   `ins_3MbDsPEwS87upGBniorGeqKmeNN` / `clerk.dare2caremedhub.com`.
5. Only after 1–4: apply **0006 only**, verify the six-permission separation,
   run the approved administrator repair for `e170a622-…` → `user_3N1Up…`,
   verify access/department management, then separately address the deferred
   registry/doctor mappings.

**Record of Production operations actually executed in Stage 3: NONE.**

---

## Final Verification

- `[OBSERVED]` Production database access was read-only: `transaction_read_only
  = on`; only `SELECT`s were issued; no INSERT/UPDATE/DELETE/ALTER/DROP/
  TRUNCATE/CREATE. `[OBSERVED]` No migration was applied.
- `[OBSERVED]` No Clerk user, role, metadata, or session was changed.
- `[OBSERVED]` No Hostinger or Supabase configuration, environment, policy,
  grant, or credential was changed.
- `[OBSERVED]` No application source, migration, or recovery SQL file was
  modified; the four SQL hashes match Stage 2.
- `[OBSERVED]` No commit, push, merge, or deployment occurred.
- `[OBSERVED]` Final tree: branch `feature/hostinger-production-readiness`, HEAD
  `686f025220e8a25d0539b071920762004ee620c1`, **110 entries, 34 modified, 76
  untracked, 0 deleted**; `git diff --check` clean. Pre-existing tracked
  modifications remain intact.
- The only new artifact is this report (inside the already-untracked
  `docs/production-admin/`). No secrets, tokens, connection strings, passwords,
  or PHI are recorded. Temporary diagnostic scripts were created outside the
  repository and removed.

**Stop conditions met:** the live Production project reference cannot be
conclusively established; the restore rehearsal is not completed; migration
history and the owner-capable execution route cannot be reconciled. The
recovery is therefore **BLOCKED** until the approvals above are provided.
