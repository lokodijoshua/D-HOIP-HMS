# Stage 14 - Autonomous Remediation and Production Readiness Report

**Date:** 2026-12-08  
**Status:** LOCAL IMPLEMENTATION COMPLETE — **PRODUCTION NO-GO**  
**Repository:** `C:\Projects\DHOIP-V1.0-Worktree`  
**Branch:** `feature/hostinger-production-readiness`  
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`  
**Worktree:** dirty and intentionally uncommitted; 111 status entries (34 modified, 77 untracked, 0 deleted)

## 1. Executive summary

Stage 14 closed the locally actionable migration-runner defects identified in Stage 13:

- the migration advisory lock is now acquired **before** the journal is read;
- the journal is re-read and pending work is recomputed **under** the lock;
- the owner graph is checked before and after lock acquisition;
- `--apply` now requires an explicit expected database;
- the apply transaction re-locks the journal and rejects a changed snapshot;
- the lock wait is bounded by `MIGRATION_LOCK_DEADLINE_MS`;
- the runner distinguishes a post-commit verification failure from an unconfirmed commit;
- live tests cover the two-runner race, unexpected owner membership, incoming and upward role
  memberships, a held lock, and post-commit verification failure.

Local validation passed: 15 migration tests, 110 Vitest tests, TypeScript, production build, and
`git diff --check`.

Production remains **NO-GO**. The blocking work is now clearly external to the local code: owner-graph
normalization requires an authorized platform administrator, and provisioning roles, extension
access, signing-key custody, backup/PITR decisions, deployment environment, administrator identity
repair, and release approvals are not established.

No Production migration, role change, grant, password change, signing-key seed, Clerk/Hostinger
change, administrator repair, deployment, commit, or push was performed.

## 2. Scope and constraints

Allowed work:

- local code, tests, documentation, and disposable PostgreSQL validation;
- read-only Production catalog and identity evidence;
- preparation of a human-executable Production sequence.

Not authorized:

- Production `--apply`, role or membership changes, grants, passwords, or key seeding;
- administrator repair against Production;
- Clerk, Hostinger, deployment, or environment changes;
- committing, pushing, or opening a pull request.

The separate Desktop worktree (`C:\Users\USER\Desktop\DHOIP Production`, branch
`feature/m2-stage-b-security-spike`, HEAD `8fb85980...`) was not used. The active candidate is this
repository only.

## 3. Implementation register

| ID | Change | Location | Status |
|---|---|---|---|
| I1 | Acquire the advisory lock before reading the journal | `scripts/db/migrate.mjs` | Implemented |
| I2 | Bound lock acquisition with `MIGRATION_LOCK_DEADLINE_MS` | `scripts/db/migrate.mjs` | Implemented |
| I3 | Re-read journal and recompute pending work under the lock | `scripts/db/migrate.mjs` | Implemented |
| I4 | Require exactly one `dhoip_owner` member: `dhoip_migrator` with `admin=false`, `inherit=false`, `set=true` | `scripts/db/migrate.mjs` | Implemented |
| I5 | Reject incoming members of `dhoip_migrator` and upward memberships of `dhoip_owner` | `scripts/db/migrate.mjs` | Implemented |
| I6 | Re-run the owner preflight after acquiring the lock | `scripts/db/migrate.mjs` | Implemented |
| I7 | Re-lock the journal inside the apply transaction and compare count/hash/timestamp rows | `scripts/db/migrate.mjs` | Implemented |
| I8 | Require `MIGRATION_EXPECTED_DATABASE` for `--apply` | `scripts/db/migrate.mjs` | Implemented |
| I9 | Distinguish post-commit verification failure from an unconfirmed commit | `scripts/db/migrate.mjs` | Implemented |
| I10 | Run migration concurrency tests serially and include them in `db:migrate:test` | `package.json` | Implemented |
| I11 | Add live concurrency, owner-graph, incoming/upward, and held-lock tests | `scripts/db/migration-concurrency.test.mjs` | Implemented |
| I12 | Document owner normalization, lock ordering, seven-entry catalog, and unconfirmed-commit behavior | `docs/03-delivery/SUPABASE_MIGRATION_RUNBOOK.md` | Implemented |
| I13 | Document the migration test environment and executed-versus-skipped requirement | `database/LOCAL_TESTING.md` | Implemented |

### 3.1 Lock and journal ordering

The runner now performs:

1. pinned-connection identity check;
2. owner-graph preflight;
3. bounded `pg_try_advisory_lock` acquisition;
4. a second owner-graph preflight;
5. journal/schema inventory read under the lock;
6. journal prefix and approval-hash verification;
7. pending computation under the lock;
8. `SET ROLE dhoip_owner`;
9. one apply transaction that re-locks the journal and compares the snapshot;
10. final ownership, journal, RLS, and object verification;
11. role reset, unlock, and bounded cleanup.

This removes the Stage 13 race where a second runner could read an empty journal outside the lock,
wait for the first transaction, and then attempt to insert a stale full catalog.

### 3.2 Owner gate

The gate fails closed unless:

- `dhoip_migrator` has no unexpected role attributes;
- the only direct member of `dhoip_owner` is `dhoip_migrator`;
- that membership has `ADMIN=false`, `INHERIT=false`, `SET=true`;
- `dhoip_migrator` has no incoming members;
- `dhoip_owner` is not a member of any role.

The current Production graph does **not** satisfy this gate. `postgres` is an `ADMIN` member of
`dhoip_owner` and a member of `dhoip_migrator`; the grantor is `supabase_admin`. This is not a local
code defect. It is the remaining platform-owner action.

### 3.3 Expected database and rollback wording

`MIGRATION_EXPECTED_DATABASE` is now required for `--apply`, so pointing the migration credential at
the wrong database fails closed before connection use. The failure label no longer asserts rollback
when the `COMMIT` acknowledgement may have been lost; it requires journal/catalog verification before
retry.

Schema creation remains outside the apply transaction. A pre-transaction failure can therefore leave
an empty `dhoip` or `drizzle` schema, although the next run is guarded and rerunnable. This is a
Production operator note, not a local test blocker.

## 4. Validation evidence

Environment:

- disposable PostgreSQL 17 cluster at
  `C:\Users\USER\AppData\Local\Temp\opencode\dhoip-stage14-pg`;
- port `55438`;
- loopback only;
- no Production or managed database was contacted;
- stopped and removed after validation.

Commands and results:

| Command | Result |
|---|---|
| `node --check scripts/db/migrate.mjs` | PASS |
| `node --check scripts/db/migration-concurrency.test.mjs` | PASS |
| `npm run db:migrate:test` | 15 passed, 0 failed, 0 skipped |
| `npm run typecheck` | PASS |
| `npm test` | 18 files passed / 9 skipped; 110 tests passed / 52 skipped |
| `npm run build` | PASS |
| `git diff --check` | PASS |

Executed migration suite cases:

- post-commit verification failure is reported as committed, not rolled back;
- two simultaneous runners serialize and the stale journal is not applied;
- an unexpected `dhoip_owner` member fails closed;
- a held advisory lock fails within the configured deadline;
- an incoming `dhoip_migrator` member fails closed;
- an upward `dhoip_owner` membership fails closed;
- canonical CRLF/LF normalization and hash checks;
- changed content and arbitrary historical substitution are rejected;
- the approved Stage B table set is exact;
- an application table without a journal fails closed.

The live concurrency tests are gated to loopback URLs by
`scripts/db/migration-concurrency.test.mjs`; a non-loopback URL skips the destructive suite rather
than contacting it.

## 5. Independent review disposition

### 5.1 Database review

- No CRITICAL or HIGH findings.
- Local Stage 14 implementation: **GO**.
- Findings addressed locally: lock-before-read, owner recheck, journal re-lock, owner-path tests,
  documentation port/count/duplicate issues.
- Residual Production note: schema creation is outside the apply transaction; document and verify
  before Production.
- Residual defense-in-depth: the owner graph is not rechecked after apply; optional follow-up.

### 5.2 Security review

- No CRITICAL or HIGH findings and no secrets in scope.
- Local Stage 14 implementation: **GO** after the Stage 14 fixes.
- Findings addressed:
  - unconfirmed-commit wording no longer claims rollback;
  - destructive test URLs are loopback-gated;
  - `MIGRATION_EXPECTED_DATABASE` is mandatory for `--apply`;
  - runbook and local-test documentation corrected.
- Residual process item: a green CI run can still contain skipped live tests unless the run output is
  inspected. The current evidence records 0 skipped in the migration suite.
- Production: **NO-GO**, unchanged.

### 5.3 Architecture review

The prior Stage 14 pass was GO WITH FIXES. The lock ordering, owner gate, transaction snapshot guard,
and test-suite inclusion address those fixes. Production remains blocked by the external
prerequisites in Section 6.

## 6. Human intervention register

Production cannot be completed autonomously. Each item below requires a named human or platform
authority and fresh evidence.

| ID | Priority | Required action | Why the agent cannot do it | Acceptance evidence |
|---|---|---|---|---|
| H-14-01 | P0 | Normalize the owner graph: remove the `postgres` owner/admin path, create the exact timed `dhoip_migrator` owner membership, ensure no incoming or upward memberships | The grantor is `supabase_admin`; no authorized platform-administrator session is established | Catalog query shows exactly one owner member, the required attributes, no incoming/upward members |
| H-14-02 | P0 | Create `dhoip_provisioning_issuer` and `dhoip_provisioner` with the 0005 attributes and zero memberships | Requires role-administration authority and an approved platform bootstrap | Role inventory matches the 0005 preconditions |
| H-14-03 | P0 | Grant `dhoip_owner` `USAGE` on `extensions` and execution of the required HMAC/PGP functions | Requires extension owner or platform authority | Function execution probe succeeds as `dhoip_owner` |
| H-14-04 | P0 | Freeze the candidate: `0005` and `0006`, approval manifest, runner, tests, and docs | Agent must not commit or freeze release identity without authorization | Recorded hashes and an approved frozen candidate |
| H-14-05 | P0 | Decide backup/PITR/restore posture: create a pre-change backup or explicitly accept no PITR/restore rehearsal | Product/platform risk acceptance; restore rehearsal was waived earlier | Backup identifier/time and written acceptance, or completed restore rehearsal |
| H-14-06 | P0 | Execute the signing-key ceremony and store secrets outside the repository | Secret custody and key authority are human/platform responsibilities | Key references and a no-secret-in-repo check |
| H-14-07 | P1 | Establish Clerk/Hostinger deployment identity, `STAFF_WRITE_*`, and environment bindings | Requires provider and hosting access | Deployment environment manifest verified; no secrets in logs |
| H-14-08 | P1 | Re-verify Production active staff/departments and journal timestamps/order | Live organizational and production data decisions | Approved snapshot and timestamp reconciliation |
| H-14-09 | P1 | Authorize and execute the H1 administrator identity repair after the schema migration | Identity mutation is Production-affecting and security-sensitive | Preflight, repair, and post-repair checks with the affected administrator verified |
| H-14-10 | P1 | Deploy the H1 application and run controlled smoke tests | Production deployment is not authorized | Admin-only access works; clinical access is denied; no dual admin/clinical permissions |
| H-14-11 | P1 | Enforce migration tests in CI with visible skip detection | CI design and credentials are release-engineering decisions | CI run shows 15 migration cases executed, not skipped |
| H-14-12 | P2 | Decide whether to move schema creation into the apply transaction or accept rerunnable empty schemas | Production rollback semantics are an operational decision | Written decision and runbook alignment |
| H-14-13 | P2 | Recheck the owner graph after apply or add a post-apply role-graph assertion | Defense-in-depth; changing the transaction boundary needs review | Reviewed design or accepted residual risk |
| H-14-14 | P2 | Validate connection lifetime for Production-scale migration duration | Production duration/latency data is not available locally | Timed rehearsal or accepted timeout budget |

## 7. Production sequence after approval

This sequence is a plan only. It is not authorized for execution by this report.

1. **Freeze and approve**
   - Freeze `0005` and `0006`, the runner, tests, manifest, and deployment candidate.
   - Record all hashes and approvals.
   - Confirm the seven-entry journal expectation and the exact combined migration set.

2. **Normalize the owner graph (P0)**
   - Authorized platform administrator removes the `postgres` owner/admin path and the
     `postgres` membership in `dhoip_migrator`.
   - Establish exactly one owner member: `dhoip_migrator` with `ADMIN=false`, `INHERIT=false`,
     `SET=true`.
   - Confirm no incoming `dhoip_migrator` members and no upward `dhoip_owner` membership.
   - Do not run `--status` or `--apply` until this is complete; the runner intentionally fails
     closed otherwise.

3. **Create prerequisites (P0)**
   - Create `dhoip_provisioning_issuer` and `dhoip_provisioner` with the reviewed attributes and
     no memberships.
   - Grant `dhoip_owner` the required `extensions` usage and function execution rights.
   - Verify the signing-key references without printing secret values.

4. **Establish recovery confidence (P0)**
   - Create and record a pre-change backup, or record a formal no-PITR/restore-waiver decision.
   - Confirm the maintenance window and the operator who will execute the runner.
   - Confirm the no-down-migration forward-fix plan.

5. **Inspect before apply**
   - Run the runner with `MIGRATION_EXPECTED_DATABASE` set.
   - Run `--status` only after the owner graph is normalized.
   - Expect seven pending entries, no duplicate journal hash, and the correct database identity.

6. **Apply**
   - Run `--apply` once as `dhoip_migrator` with the explicit expected database.
   - Watch for the owner gate, advisory lock, journal snapshot, and transaction behavior.
   - Do not run a second runner concurrently during the window.

7. **Verify immediately**
   - Journal has seven entries with approved hashes/timestamps.
   - Combined state has 23 application tables plus the two approved Stage B legacy tables.
   - `system_admin` has exactly six administrative permissions and zero clinical/PHI permissions.
   - One separation trigger and seven restrictive policies exist.
   - The six provisioning tables have RLS/FORCE RLS.
   - Functions are owner-owned, `SECURITY DEFINER`, and have fixed search paths.
   - `dhoip_owner` still owns the schema, objects, and journal.

8. **Repair the administrator identity**
   - Execute the approved H1 preflight, repair, and verification package.
   - Verify the affected administrator can authenticate and that no clinical access is granted.
   - Record evidence without secrets.

9. **Deploy and smoke-test**
   - Deploy the matching application and environment configuration.
   - Verify administrator-only access and clinical denial with controlled identities.
   - Monitor auth, database errors, migration journal, and admin audit events.
   - If the post-commit verification fails, stop and reconcile; do not automatically rerun.

10. **Close the incident only after**
    - the seven journal entries are verified;
    - the administrator can sign in with the approved role;
    - clinical access is denied;
    - the deployment and monitoring window is clean;
    - all approvals and evidence are recorded.

## 8. Residual risks

- Production owner-graph normalization remains the first hard gate; the local runner now fails
  closed on the current graph.
- Schema creation outside the apply transaction can leave an empty schema after a pre-transaction
  failure; reruns are guarded, but the Production runbook must state this.
- The owner graph is not rechecked after apply; a concurrent administrator change is a
  defense-in-depth gap.
- The static SQL policy is heuristic; the exact-hash approval and human review remain the security
  boundary.
- CI does not currently fail on skipped live migration tests; local evidence is recorded, but CI
  enforcement is a release-engineering follow-up.
- The worktree is dirty and uncommitted; candidate freeze is not complete.
- Production backup/PITR and administrator identity evidence remain insufficient for a safe
  execution claim.

## 9. Final disposition

| Dimension | Disposition |
|---|---|
| Local migration-runner hardening | **PASS** |
| Local test coverage for Stage 14 race/owner cases | **PASS** |
| TypeScript and production build | **PASS** |
| Production prerequisite completeness | **NO-GO** |
| Production execution | **NOT AUTHORIZED** |
| Administrator recovery | **BLOCKED** pending H-14-01, H-14-02, H-14-03, H-14-05, H-14-06, H-14-09 |
| Commit/push/deployment | **NOT PERFORMED** |

Stage 14 is complete as a local remediation and readiness package. Production remains a human-gated
operation, starting with owner-graph normalization by an authorized platform administrator.

## 10. Relevant files and recorded hashes

| File | SHA-256 |
|---|---|
| `drizzle/0005_second_admin_provisioning.sql` | `ef4cfb7ecce5df04dde0f828a10dcfecbc59759ac80e0aae144cdc081e3eb5ac` |
| `drizzle/0006_system_admin_permission_separation.sql` | `c9fe4e0b6cc2b1c15d25c1a13a65b68018c61711974124a2429da601978c8c5c` |
| `scripts/db/migrate.mjs` | `cadbd76511b4cd259847e6505f60e385f719681cc41d9875a96fb5638da32b8f` |
| `scripts/db/migration-concurrency.test.mjs` | `06685b66e46b74c7d4980903447324a7c79aab31ba2a0016d324416d3fff59e5` |
| `scripts/db/approved-migrations.json` | `40f9422da1502cd965e5996d4c5a8b3e7f19854838ac4a62168e0e9fb459f251` |
| `package.json` | `a9fb448c0317ff15d3e070303e90feb430dd06208b1cb11492a88bcbb2132840` |
| `docs/03-delivery/SUPABASE_MIGRATION_RUNBOOK.md` | `69687ab98310135a0097139c95cac012fa350bd63ee75efd7e9166ab90e350f5` |
| `database/LOCAL_TESTING.md` | `c21bbc1332d260c26fc37ae2b58c3daa63046b81b406d462fdbaedd25e50774f` |

**No secret values are recorded in this report.**
