# Stage 20 Local Implementation and Verification Report

**Date:** 2026-12-10  
**Repository:** `C:\Projects\DHOIP-V1.0-Worktree`  
**Branch:** `feature/hostinger-production-readiness`  
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`  
**Production project:** `hdxjlkhhvjdyrhmquvho` — not contacted or modified  
**Disposition:** **GO WITH FIXES for local implementation; PRODUCTION NO-GO**

## 1. Executive Summary

Stage 20 hardened the migration runner, function/default ACL enforcement, status
verification, and provisioning-role preflight. The real migration catalog
`0000`-`0007` was applied to disposable PostgreSQL 17.12, and the selected live
suite passed 10/10. The function ACL verification now runs before commit and
rolls back the pending batch and its journal rows on failure.

The Stage 20 local implementation is supportable on the approved paths. It is
not a Production authorization. `0005_second_admin_provisioning.sql` was **not
amended** because there is no fresh authorized Production journal proof that
`0005` and `0006` are absent and no owner approval for the exact provisioning-role
bootstrap removal. The source remains byte-for-byte unchanged. The approved
runner mitigates the mismatch by requiring `rolreplication=false` and exact
bootstrap incoming membership before it will apply the catalog.

Production remains NO-GO. No Production migration, role creation, provisioning
receipt, or environment change was performed.

## 2. Scope and Constraints

Authorized:

- Local code changes, tests, disposable PostgreSQL verification, documentation,
  and an implementation report.
- Read-only inspection of existing repository/Production evidence already
  captured.

Not authorized or performed:

- Connecting to Production.
- Creating, altering, or dropping a Production role or database object.
- Applying a Production migration or provisioning receipt.
- Committing, pushing, deploying, resetting, cleaning, stashing, or switching
  branches.
- Beginning Stage 21.

## 3. Starting State

- Worktree before Stage 20 changes: 122 status entries, 37 modified, 85
  untracked, 0 deleted.
- The Stage 19 report and Stage 20 plan were complete.
- The migration runner committed before some final verification, so a failed
  final check could leave committed DDL and journal rows.
- `0005` source still lacked `NOREPLICATION` and incoming-membership enforcement.
- Function ACL auditing did not fully resolve effective global defaults,
  per-schema defaults, missing functions, non-owner functions, or unexpected
  grants.
- `--status` did not verify the complete safe state or require an expected
  database identity.
- Provisioning-role preflight was not enforced by the runner.

## 4. Implementation

### 4.1 Migration Runner

Changed `scripts/db/migrate.mjs`:

- Moved final ownership, function ACL/default, RLS, trigger, policy, table
  privilege, journal, and catalog verification into the pending transaction
  before COMMIT.
- A verification failure rolls back the pending DDL and journal rows.
- `--status` now requires `MIGRATION_EXPECTED_DATABASE`, verifies the complete
  safe state, and exits non-zero with `verified=false` on unsafe state.
- Zero-pending unsafe state reports “no migration was applied in this run”
  rather than implying a rollback or uncertain commit.
- Unknown COMMIT outcome is classified from observed journal rows, not merely
  from the absence of a local error.
- Added provisioning-role preflight for catalogs containing `0005`:
  - exact `rolreplication=false`;
  - no outgoing membership to `dhoip_owner`;
  - only the documented exact incoming bootstrap row.
- Added final provisioning-role state verification.
- Added table-privilege checks for protected staff/provisioning tables.
- Added exact restrictive-policy relation binding and enabled-trigger checks.
- Added required security-definer helper checks.

### 4.2 Function ACL Policy

Changed `scripts/db/function-acl-policy.mjs`:

- Resolves effective global default ACL, including PostgreSQL's built-in
  `acldefault('f', owner)` fallback.
- Audits per-schema function defaults.
- Audits missing required functions and signatures.
- Audits non-owner functions.
- Audits unexpected non-owner EXECUTE grants.
- Uses function OIDs for grant matching so `regprocedure` resolution cannot be
  hidden by `search_path`.

### 4.3 Migration 0007

Added `drizzle/0007_function_acl_and_default_hardening.sql`:

- Revokes the effective global default EXECUTE privilege for all roles.
- Revokes explicit PUBLIC EXECUTE on:
  - `prevent_final_consultation_change()`;
  - `enforce_system_admin_permission_separation()`.
- Adds a `NOT FOUND` guard to the permission-separation trigger.
- Adds catalog assertions for ownership, ACLs, and the trigger guard.

`0007` canonical approved hash:
`c6442e9ff8d6ff40529d0a33f0bad8d15f5fd8af0fc1a0ab438881a576497c13`.

### 4.4 Provisioning and Issuer Hardening

- `database/12-second-admin-provisioning/00-provisioning-roles.sql` is now
  strict/fail-closed and creates both roles with `NOREPLICATION`.
- `01-verification.sql` verifies role attributes, owner isolation, and exact
  incoming bootstrap state.
- `database/02-schemas-and-extensions/01-schemas.sql` adds the global function
  default ACL revoke.
- `database/01-roles-and-privileges/01-bootstrap-roles.sql` creates the owner and
  migrator with `NOREPLICATION`.
- Issuer `--preflight` connects and validates the principal/role before use.
- Successful provisioner apply removes the consumed token file.
- Publication failure reports the token hash for manual void/recovery.
- Provisioning role creation was not executed against Production.

### 4.5 Documentation and CI

Updated:

- `docs/03-delivery/SUPABASE_MIGRATION_RUNBOOK.md`;
- `docs/03-delivery/SECOND_PRODUCTION_ADMIN_PROVISIONING_RUNBOOK.md`;
- `docs/03-delivery/PRODUCTION_ROLLBACK_AND_RECOVERY.md`;
- `database/README.md`;
- `database/LOCAL_TESTING.md`;
- `.github/workflows/ci.yml`;
- `package.json`.

Corrected obsolete post-commit rehearsal wording to describe the new
pre-commit rollback behavior. CI now creates the provisioning roles and runs the
new migration tests.

## 5. Verification Results

| Check | Result |
|---|---|
| `npm run db:migrate:test` without live env | 58 total, 38 passed, 20 skipped, 0 failed |
| Selected live suite (`migrate-postcommit`, `migrate-real-catalog`, `migration-concurrency`) | 10/10 passed |
| `npm run provision:test` | 26/26 passed |
| `npm test` (Vitest) | 110 passed, 52 skipped |
| `npx --no-install tsc --noEmit` (standalone, after build) | PASS |
| `npm run build` | PASS |
| `npm run test:production-env` | 9/9 passed |
| `npx --no-install drizzle-kit check` with disposable URL | PASS |
| `git diff --check` | PASS |

An earlier `tsc` invocation run concurrently with `next build` raced the
generated `.next/types` directory and failed with missing generated files. The
standalone rerun after the build completed passed. This was a generated-artifact
race, not a source type error.

### 5.1 Selected Live Suite

The live suite ran against a disposable loopback PostgreSQL 17.12 cluster at
`C:\Users\USER\AppData\Local\Temp\opencode\dhoip-pg17`, port `55432`, using a
temporary trust HBA outside the repository. The cluster was stopped and the
temporary HBA/start log removed after verification.

Passing coverage:

1. Final ACL failure rolls back all pending migration DDL and journal rows.
2. Real `0000`-`0007` catalog applies with `applied=8; pending=0; verified=true`.
3. HMAC and PGP helpers are usable by the approved migration/owner path.
4. Unsafe effective/PUBLIC function EXECUTE state makes `--status` fail.
5. Per-schema and global function default unsafe state is rejected.
6. Serialized runners prevent stale journal application.
7. Unexpected owner/migrator membership fails closed.
8. Advisory-lock acquisition failure fails closed.
9. Prohibited migration session identities are rejected.
10. Unexpected incoming provisioning-role membership is rejected before apply.
11. Mismatched expected database is rejected.

The owner-graph live fixture was not run because this disposable cluster's
bootstrap superuser is `postgres`, not `supabase_admin`. That fixture is skipped
in this environment; Production owner-graph shape remains the previously
documented historical evidence.

## 6. Provisioning Role Behavior Evidence

PostgreSQL's implicit creator ADMIN row was checked on the disposable cluster:

- A non-superuser role with `CREATEROLE` created another role.
- The implicit row was `member=<creator>`, `grantor=<bootstrap superuser>`,
  `ADMIN=true`, `INHERIT=false`, `SET=false`.

This supports the expected Supabase shape where `postgres` creates the
provisioning roles and the bootstrap superuser (`supabase_admin`) is recorded as
grantor. It does not replace actual Supabase Production verification. The
documented exact bootstrap predicate remains unchanged.

If actual role creation produces a different grantor or membership shape, the
runner fails closed before `0005`. The repair is a reviewed role ACL change and
fresh preflight, not weakening the predicate.

## 7. Reviewer Results

### Database Reviewer

- No CRITICAL.
- HIGH: `0005` source mismatch remains. The runner and CLI are hardened to fail
  closed on the approved path, but the migration source still does not remove
  the platform bootstrap ADMIN membership.
- No new critical defect after expanded verification.

### Security Reviewer

- No CRITICAL/HIGH on the approved runner/CLI paths.
- MEDIUM residuals: `0005` source mismatch, runtime connection TLS posture,
  server GUC restrictions, and public schema/PUBLIC exposure.
- The runner preflight and final state checks mitigate the provisioning-role and
  trigger-function issues on approved paths.

### Architecture Reviewer

- No CRITICAL.
- Stage 20 local completion is supportable/fail-closed on approved paths.
- HIGH residual: `0005` source mismatch and weaker direct-migration boundary.
- MEDIUM residuals: runtime credential trust, public pgcrypto fallback, omitted
  helper search paths, and owner-graph live verification limits.

Final small changes after re-review added table-privilege and exact-policy
checks and documentation corrections; these are validated by the rerun tests and
do not add a new privileged path.

## 8. Remaining Owner-Approval Gate: 0005

> **Stage 21 correction:** the proposed `REVOKE` direction below is wrong and must
> not be used. PostgreSQL 17.12 records the creator row as
> `roleid=<provisioning role>, member=postgres, grantor=supabase_admin`.
> Only `supabase_admin` can remove the correctly targeted row. See
> `STAGE-21-PROVISIONING-MEMBERSHIP-DIRECTION-AND-DISPOSABLE-VERIFICATION-REPORT.md`.

`0005` remains unchanged at SHA-256:

`ef4cfb7ecce5df04dde0f828a10dcfecbc59759ac80e0aae144cdc081e3eb5ac`

Required before `0005` can be applied to Production:

1. An authorized read-only Production check must prove `0005` and `0006` are
   absent from the journal and Production catalog.
2. The owner must approve the exact SQL amendment and the provisioning-role
   bootstrap removal.
3. The amended migration must receive a new canonical hash, snapshot, approval
   entry, and disposable real-catalog test.

Proposed amendment, not applied and not part of the current source:

```sql
-- Proposed owner-approved addition to 0005, before provisioning role setup.
DO $$
DECLARE
  bootstrap_superuser name;
BEGIN
  SELECT r.rolname
    INTO bootstrap_superuser
    FROM pg_roles r
   WHERE r.rolsuper
     AND r.rolname = 'supabase_admin';

  IF bootstrap_superuser IS NULL THEN
    RAISE EXCEPTION 'Expected Supabase bootstrap superuser is unavailable.';
  END IF;

  ALTER ROLE dhoip_provisioning_issuer NOREPLICATION;
  ALTER ROLE dhoip_provisioner NOREPLICATION;

  EXECUTE format(
    'REVOKE %I FROM dhoip_provisioning_issuer, dhoip_provisioner',
    bootstrap_superuser
  );

  IF pg_has_role('dhoip_provisioning_issuer', 'dhoip_owner', 'MEMBER')
     OR pg_has_role('dhoip_provisioner', 'dhoip_owner', 'MEMBER') THEN
    RAISE EXCEPTION 'A provisioning role can reach dhoip_owner.';
  END IF;
END
$$;
```

The current runner accepts only the exact documented Supabase bootstrap incoming
row and rejects every other incoming membership. It does not remove the accepted
row. Applying the unchanged `0005` would therefore leave the platform ADMIN
membership in place, contrary to the intended source parity. The current catalog
could run against a real Supabase instance with the exact documented row, but
that residual membership is not approved. Do not apply `0005` until this
migration is amended or the exact role ACL change is separately reviewed and
applied.

## 9. Production NO-GO Prerequisites

Production remains blocked until all of the following are completed and
approved:

1. `0005` owner-approved amendment or exact reviewed role repair.
2. Fresh authorized Production read-only proof that `0005`/`0006` are absent and
   `0000`-`0004` journal/order/timestamps are exact.
3. Production extension schema, grant, HMAC, PGP, and public fallback review.
4. Production function/default ACL, RLS, policy, trigger, and table-privilege
   audit.
5. Backup/PITR/restore decision and tested recovery path.
6. Candidate/migration freeze and journal evidence preservation.
7. Production secret/signing-key rotation plan.
8. Authorized deployment identity and final owner approval.
9. Explicit decision on administrator repair or provisioning path.

No Production acceptance test was performed.

## 10. Residual Unknowns and Risks

- Public pgcrypto fallback remains because Supabase installs extensions in
  `public` by default. This is a high policy finding with low local exploitability
  but is not eliminated. Schema change or extension relocation requires platform
  approval.
- `0005` source parity remains the highest owner gate.
- The owner-graph live fixture could not run on the disposable cluster.
- Actual Supabase provisioning-role creation was not executed.
- Runtime `DATABASE_URL` still permits weaker TLS than the migration URL; runtime
  enforcement is a follow-up.
- Server GUC hardening is not proven.
- Some helper functions retain earlier search paths; critical helper coverage
  was added without altering existing migration source.
- Production RLS, grants, policies, and trigger behavior remain unverified in the
  live target.

## 11. Final State

- Stage 20 report created at this path.
- Final worktree: 126 status entries, 37 modified, 89 untracked, 0 deleted.
- `0007` and its snapshot are present; the journal has eight entries.
- `0005` remains unchanged and owner-gated.
- No Production operation occurred.
- No commit, push, deploy, reset, clean, stash, or branch switch occurred.
- Disposable PostgreSQL cluster stopped; temporary HBA/start log removed.

**Final disposition:** **GO WITH FIXES (LOCAL) / PRODUCTION NO-GO.**
