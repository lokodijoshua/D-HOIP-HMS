# Stage 13 - Targeted Blocker Resolution and Migration Runner Integrity Report

**Date:** 2026-12-08  
**Repository:** `C:\Projects\DHOIP-V1.0-Worktree`  
**Branch:** `feature/hostinger-production-readiness`  
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`  
**Production project:** `hdxjlkhhvjdyrhmquvho`  
**Scope:** read-only investigation and correction specification  
**Production changes:** none

## 1. Executive Decision

**GO WITH FIXES - SPECIFIC CORRECTIONS REQUIRED BEFORE APPROVAL.**

The combined `0005 -> 0006` strategy remains correct, but two Stage 12 blockers are now resolved technically and one is worse than previously recorded:

1. **Migration concurrency:** **FAIL - CONCURRENCY RACE CONFIRMED.** The runner reads the journal and computes `pending` before acquiring its `pg_try_advisory_lock`. A second runner can acquire the lock after the first releases and apply its stale pending list. Non-idempotent 0005 usually aborts this redundant transaction, but an idempotent migration can duplicate journal rows. A deterministic lock-before-read correction and regression tests are required.
2. **Owner trust:** The owner graph is more complex than Stage 12 recorded. `postgres` has `ADMIN` on `dhoip_owner` and is also an `ADMIN` member of `dhoip_migrator`. `dhoip_migrator`'s owner grant was issued by `postgres`; `postgres`'s owner grant was issued by `supabase_admin`. Removing only the direct `postgres -> dhoip_owner` membership or ADMIN option does not close the indirect `postgres -> dhoip_migrator -> dhoip_owner` path.
3. **Grantor authority:** D1/D2 and migration-window closure require `supabase_admin` (or an equivalent PA/superuser) or the original grantor. The authorized `dhoip_migrator` cannot revoke its own owner grant because its membership has `ADMIN=false` and grantor `postgres`.
4. **Key/deployment ordering:** The 02/03 scripts are independent of each other, both require 0005 and an owner session, and both must run after apply. The functional postconditions follow key/deployment seeding. Administrator repair requires an owner session and must occur before the owner window is closed.
5. **Journal timestamps:** Five hashes are accepted, but exact `created_at` values and order remain unverified. This is still a hard runner gate.
6. **Candidate:** Not frozen.

No Production action is approved by this report.

## 2. ECC Activation Evidence

- `.opencode/ecc-install-state.json`: `schemaVersion: ecc.install.v1`, installed `2026-11-27T08:43:43.832Z`, target `opencode`.
- 327 skill directories, 19 agent files, 105 command files.
- Skills loaded: `database-migrations`, `security-review`, `verification-loop`, `production-audit`, `deployment-patterns`.
- Reviewers invoked independently: `database-reviewer`, `security-reviewer`, `architect`.

All three reviewers returned results. No reviewer recommendation was implemented.

## 3. Source and Production Evidence Classification

### Repository-verified

- Runner order: journal snapshot/pending before lock.
- Advisory lock is session-level on the reserved connection; apply is one transaction.
- No concurrency test exists.
- 0005 requires provisioning roles to pre-exist and requires `extensions`-backed HMAC/PGP functions.
- 02 and 03 both require 0005-created objects and an owner session; neither reads the other's records.
- Admin repair requires an owner session and 0006's six-permission state.
- Current worktree has 34 modified and 76 untracked entries.

### User-supplied current Production evidence

- Interactive `dhoip_migrator` session works; `SET ROLE dhoip_owner` succeeds; five journal rows readable.
- Journal hashes map to 0000-0004 (0002-0004 through approved aliases). Timestamps/order were not supplied.
- `dhoip_migrator`: LOGIN, no super/bypass/create; direct owner ADMIN=false, INHERIT=false, SET=true.
- `postgres`: not superuser; CREATEROLE/CREATEDB/REPLICATION/BYPASSRLS; direct owner ADMIN=true, INHERIT=false, SET=false.
- `dhoip_provisioning_issuer` and `dhoip_provisioner` absent.
- `dhoip_owner` lacks `extensions` USAGE; has `public` USAGE without CREATE.
- H1 residual accepted; dual control deferred.
- PITR disabled; seven completed physical backups; restore rehearsal waived.

### Live read-only evidence collected in this stage

Catalog queries through the authorized `dhoip_app` read-only route established:

| Member | Granted role | Grantor | ADMIN | INHERIT | SET |
|---|---|---|---:|---:|---:|
| `dhoip_migrator` | `dhoip_owner` | `postgres` | false | false | true |
| `postgres` | `dhoip_owner` | `supabase_admin` | true | false | false |
| `postgres` | `dhoip_migrator` | `supabase_admin` | true | false | false |

Additional evidence:

- `supabase_admin` is a superuser and can `SET ROLE dhoip_owner`; it is a platform authority, not an application identity.
- `postgres` is a member of `dhoip_migrator` with ADMIN=true, INHERIT=false, SET=false. The indirect path is therefore live through delegation.
- `postgres` is not a superuser.
- Direct owner members are only `dhoip_migrator` and `postgres`; no other direct members were found.
- No upward `dhoip_owner` membership was found.

## 4. Migration Runner Execution Trace

Relevant file: `scripts/db/migrate.mjs`.

| Order | Operation | Location |
|---|---|---|
| 1 | Open reserved connection | `withPinnedConnection`, 445-482 |
| 2 | Verify initial identity and role preflight | 508-512 |
| 3 | Read journal and schema/table snapshot as owner | 514-520 |
| 4 | Verify journal prefix | 521 |
| 5 | Compute `pending = catalog.slice(before.rows.length)` | 531 |
| 6 | `--status` returns without lock | 532-540 |
| 7 | Zero-pending path verifies without lock | 541-547 |
| 8 | Acquire `pg_try_advisory_lock` | 555-559 |
| 9 | `SET ROLE dhoip_owner`, create/verify schemas | 561-595 |
| 10 | `applyPending` one transaction | 597, 422-444 |
| 11 | Mark committed; check lock; verify final state | 598-612 |
| 12 | On failure, report phase and journal row count | 613-627 |
| 13 | Reset role and release session advisory lock | 628-659 |

The lock is acquired after pending is computed. The journal is not re-read after lock acquisition, and pending is not recomputed.

## 5. Concurrency Test-Case Analysis

### Case A - Two runners start together

Both read five rows and compute `[0005, 0006]`.

- If runner B calls `pg_try_advisory_lock` while A holds it, B fails fast; it does not wait.
- If B's lock call occurs after A releases, B acquires the lock with its stale five-row snapshot and attempts `[0005, 0006]`.
- 0005's `CREATE TABLE` would likely abort the stale transaction, but that is incidental. An idempotent migration set could duplicate journal rows.

**Result: race confirmed.**

### Case B - Crash before lock

No migration state is written; the connection closes and any acquired session lock is released. No residue.

### Case C - Crash during migration transaction

The transaction rolls back migration and journal statements. Session lock release occurs when the backend exits. Safe, but the client may report a post-commit failure only after commit.

### Case D - Crash after commit before post-commit verification

Journal is at 7 rows. The next runner sees pending 0 and runs final verification without a lock. It cannot automatically distinguish an incomplete postcondition check from a successful prior migration; operator reconciliation is required. 0005/0006-specific effects are not asserted by the runner.

### Case E - Lock on one connection, migrations on another

Not possible in the current implementation: `withPinnedConnection` reserves one client, `pg_try_advisory_lock` is session-level, and `applyPending` uses the same reserved connection.

## 6. Advisory-Lock and Transaction Verdict

**FAIL - CONCURRENCY RACE CONFIRMED.**

Specific defects:

- Lock is acquired after the journal read and pending computation (`514-531`, `555`).
- Journal is not re-read under the lock.
- Pending is not recomputed under the lock.
- `--status` and the zero-pending path do not acquire the lock.
- No two-runner or stale-journal regression test exists.
- The lock is session-level and held through apply; that part is correct.
- The migration transaction is one transaction; that part is correct.
- A post-commit verification failure is reported as operator reconciliation required; that is correct but not automatic recovery.

### Proposed correction specification

Do not implement here; this is the exact replacement design.

Replace the `withPinnedConnection` critical block in `scripts/db/migrate.mjs` from the initial identity check through cleanup with this order:

```js
await withPinnedConnection(url, async (sql) => {
  const initial = await identityOf(sql);
  assertIdentity(initial, MIGRATION_ROLE);
  const backendPid = initial.backendPid;
  await rolePreflight(sql, backendPid);

  let roleSet = false;
  let locked = false;
  let committed = false;
  let failure = null;
  let result = null;

  try {
    // Bounded lock acquisition before any journal read.
    const deadline = Date.now() + 30000;
    while (!locked) {
      const [row] = await sql`select pg_try_advisory_lock(${ADVISORY_LOCK_KEY}) as locked`;
      locked = Boolean(row?.locked);
      if (!locked) {
        if (Date.now() >= deadline) {
          fail("Could not acquire the D-HOIP migration advisory lock within 30 seconds.");
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }

    // The journal must be re-read and prefix-validated only after the lock.
    const snapshot = await withOwnerRead(sql, async () => ({
      before: await journalState(sql),
      dhoip: await schemaOwner(sql, "dhoip"),
      drizzleSchema: await schemaOwner(sql, "drizzle"),
      tablesBefore: await tableInventory(sql),
    }));
    const { before, dhoip, drizzleSchema, tablesBefore } = snapshot;
    verifyJournalPrefix(before.rows, catalog);

    if (!before.exists) {
      try {
        assertNoApplicationTablesBeforeJournal(tablesBefore.names);
      } catch (error) {
        fail(error.message);
      }
    }

    const pending = catalog.slice(before.rows.length);

    if (mode === "--status") {
      process.stdout.write(
        `database=${initial.database}; applied=${before.rows.length}; pending=${pending.length}; application_tables=${tablesBefore.application.length}; legacy_tables=${tablesBefore.legacy.length}\n`,
      );
      for (const item of pending) {
        process.stdout.write(`pending ${item.tag}\n`);
      }
      return;
    }

    if (pending.length === 0 && before.exists) {
      result = await withOwnerRead(sql, () =>
        verifyFinalState(sql, catalog, tablesBefore.legacy),
      );
      process.stdout.write(
        `migration ok; database=${initial.database}; applied=${result.journalRows}; pending=0; application_tables=${result.tables}; legacy_tables=${result.legacy}\n`,
      );
      return;
    }

    await sql.unsafe(`set role ${OWNER_ROLE}`);
    roleSet = true;
    assertIdentity(await identityOf(sql), OWNER_ROLE, backendPid);

    // Create/verify schemas here, as in the current implementation.
    // ...

    await applyPending(sql, pending, before.rows.length);
    committed = true;

    assertIdentity(await identityOf(sql), OWNER_ROLE, backendPid);
    // Verify advisory lock is still held here, as in the current implementation.
    result = await verifyFinalState(sql, catalog, tablesBefore.legacy);
  } catch (error) {
    const phase = committed
      ? "post-commit verification failed after migration commit; operator reconciliation required"
      : "migration transaction failed before commit";
    failure = error;
    try {
      const afterFailure = await withOwnerRead(sql, () => journalState(sql));
      failure = new RunnerError(
        `${phase}; ${redact(error.message)}; journal_rows_after_failure=${afterFailure.rows.length}`,
      );
    } catch (journalError) {
      failure = new RunnerError(
        `${phase}; ${redact(error.message)}; journal state could not be verified after failure: ${redact(journalError.message)}`,
      );
    }
  } finally {
    const cleanup = [];
    if (roleSet) {
      try {
        await sql.unsafe("reset role");
        const identity = await identityOf(sql);
        if (
          identity.currentUser !== MIGRATION_ROLE ||
          identity.sessionUser !== MIGRATION_ROLE ||
          identity.backendPid !== backendPid
        ) {
          cleanup.push("role reset/identity verification failed");
        }
      } catch (error) {
        cleanup.push(`reset role failed: ${redact(error.message)}`);
      }
    }
    if (locked) {
      try {
        const [row] = await sql`select pg_advisory_unlock(${ADVISORY_LOCK_KEY}) as unlocked`;
        if (!row?.unlocked) cleanup.push("advisory unlock returned false");
      } catch (error) {
        cleanup.push(`advisory unlock failed: ${redact(error.message)}`);
      }
    }
    if (cleanup.length > 0) {
      failure = failure
        ? new RunnerError(`${failure.message}; cleanup: ${cleanup.join("; ")}`)
        : new RunnerError(`cleanup: ${cleanup.join("; ")}`);
    }
  }

  if (failure) throw failure;
  process.stdout.write(
    `migration ok; database=${initial.database}; applied=${result.journalRows}; pending=0; application_tables=${result.tables}; legacy_tables=${result.legacy}\n`,
  );
});
```

Also add an in-transaction journal guard:

```js
async function applyPending(sql, pending, expectedJournalRows) {
  await sql.begin(async (tx) => {
    await tx`select set_config('lock_timeout', ${timeoutValue("MIGRATION_LOCK_TIMEOUT", "10s")}, true)`;
    await tx`select set_config('statement_timeout', ${timeoutValue("MIGRATION_STATEMENT_TIMEOUT", "300s")}, true)`;
    await tx.unsafe(`
      create table if not exists "drizzle"."__drizzle_migrations" (
        id serial primary key,
        hash text not null,
        created_at bigint
      )
    `);
    await tx.unsafe('lock table "drizzle"."__drizzle_migrations" in exclusive mode');
    const [state] = await tx`
      select count(*)::int as count from "drizzle"."__drizzle_migrations"
    `;
    if (Number(state?.count) !== expectedJournalRows) {
      fail("Migration journal changed after the locked snapshot.");
    }
    // existing migration loop unchanged
  });
}
```

The actual replacement must preserve the existing schema creation, lock-held verification, failure redaction, and final output. The lock must be acquired on the same `sql` reserved connection that runs `applyPending` and `verifyFinalState`; do not use a transaction-scoped lock because verification occurs after commit.

### Required regression tests

1. Two simultaneous runners: A applies; B waits or exits without applying stale migrations; journal remains 7 and B reports 0 pending.
2. Stale-journal race: inject a journal change between pre-lock read and post-lock validation; runner must fail before apply.
3. Lock cleanup on pre-commit and post-commit failure.
4. Lock held on same backend PID; verify one advisory lock row and same backend.
5. In-transaction journal count mismatch is rejected.
6. `--status` does not apply migrations and reads a consistent journal.

## 7. `postgres` Owner Membership Grantor Analysis

Direct live read-only evidence:

| Member | Granted role | Grantor | ADMIN | INHERIT | SET |
|---|---|---|---:|---:|---:|
| `dhoip_migrator` | `dhoip_owner` | `postgres` | false | false | true |
| `postgres` | `dhoip_owner` | `supabase_admin` | true | false | false |
| `postgres` | `dhoip_migrator` | `supabase_admin` | true | false | false |

- `supabase_admin` is a superuser and can set owner; this is a platform-level residual that cannot be removed through application grants.
- `postgres` can delegate `dhoip_migrator` membership because it has ADMIN on `dhoip_migrator`; this creates an indirect route to the migrator's owner `SET` grant.
- `dhoip_migrator` cannot revoke its own owner grant: it has ADMIN=false and is not the grantor (`grantor=postgres`).
- Plain `REVOKE dhoip_owner FROM postgres` may be restricted by the dependent grant `postgres` issued to `dhoip_migrator`; `CASCADE` would also remove the migrator grant. The exact PostgreSQL grantor/dependency behavior must be verified on the target version before execution.

## 8. D1/D2/D3 Trust-Boundary Evaluation

### D1 - Remove ADMIN only

```sql
REVOKE ADMIN OPTION FOR dhoip_owner FROM postgres;
```

- Must be executed by grantor `supabase_admin` or a superuser/PA.
- Removes owner delegation through the direct grant, but leaves the `postgres -> dhoip_migrator` ADMIN path and all elevated attributes.
- Does not close the trust boundary.
- Reversible only by an authorized grantor.
- **Not sufficient alone.**

### D2 - Remove owner membership entirely

```sql
REVOKE dhoip_owner FROM postgres;
```

- Must be executed by `supabase_admin` or a PA/superuser.
- May fail or require CASCADE because `postgres` is grantor of the migrator's owner grant.
- Does not remove `postgres -> dhoip_migrator` ADMIN, `CREATEROLE`, `CREATEDB`, `REPLICATION`, or `BYPASSRLS`.
- Does not close the indirect path or PHI exposure.
- **Not sufficient alone; preferred only as part of D2+**.

### D3 - Retain temporarily

- Retains owner ADMIN, indirect migrator ADMIN, CREATEROLE, BYPASSRLS, and replication.
- Requires signed risk acceptance with named risk owner, expiry, monitoring, prohibited actions, and revocation plan.
- Not recommended for Production PHI.
- **No approval in this stage.**

### Preferred option

**D2+:** a single PA-owned, grantor-aware cleanup:

1. Revoke the migrator's owner grant and close the old window using the grantor/PA.
2. Remove `postgres` owner membership, or remove ADMIN and membership in a verified dependency order.
3. Remove `postgres`'s ADMIN on `dhoip_migrator`; preferably remove that membership too.
4. Assess/remove `BYPASSRLS`, `CREATEROLE`, `CREATEDB`, and `REPLICATION` under a separate platform approval; `supabase_admin` superuser remains an unavoidable platform residual.
5. Re-grant the migrator owner membership only for the timed apply/repair/key window, with `supabase_admin` as grantor.
6. Add an owner-graph audit to the runner/preflight and final gate.

**Verdict:** **NO-GO - GRANTOR OR PLATFORM DEPENDENCIES ARE UNKNOWN** for D1/D2 as written. D2+ is technically preferred, but cannot be approved until an authorized PA/supabase_admin grantor and platform impact are named.

## 9. Signing-Key and Deployment-Identity Dependency Proof

Source:

- `02-deployment-identity-and-protected-admin.sql`:
  - `SET ROLE dhoip_owner`.
  - Uses `dhoip.deployment_identity` and `dhoip.protected_employees` from 0005.
  - Reads `dhoip.employees`, `dhoip.employee_roles`, and `dhoip.roles` from 0000.
  - Inserts deployment identity and protects Admin A.
  - Does not read `dhoip.signing_keys`.
- `03-signing-keys.sql`:
  - `SET ROLE dhoip_owner`.
  - Uses `dhoip.ensure_signing_key` and `dhoip.signing_keys`, both from 0005.
  - Does not read `deployment_identity` or `protected_employees`.
- Both require 0005.
- Neither requires the other.
- Both require an owner-capable session.
- 02's deployment identity insert is `ON CONFLICT DO NOTHING` with validation; it is retry-safe for identical values but errors on conflict with different values.
- 03 is idempotent for identical key IDs/material; a conflicting purpose/material/active state fails by design.
- Key material and UUIDs must be generated outside SQL.
- `STAFF_WRITE_KEY_ID` (UUID) and `STAFF_WRITE_SIGNING_KEY` (64 lowercase hex) belong in Hostinger runtime only.
- Provisioning-attestation and provisioning-PII keys must remain outside Hostinger runtime; issuer/provisioner credentials likewise.
- App requires `STAFF_WRITE_*`; migration does not require them.

**Dependency verdict:** 02 and 03 are independent after 0005; either order is technically possible. Preferred operational order is 02 (deployment identity/Admin A protection) then 03 (keys), because it establishes the deployment binding and protection first. Both must run before functional postconditions and app deployment. Admin repair can follow 02/03 in the same owner window; it does not depend on keys.

## 10. Temporary Migration-Role Approval/Audit Correction

The Stage 12 treatment was incomplete. The correct distinction is:

1. `[USER DECISION]` The user explicitly approved temporary migration-role provisioning and read-only validation.
2. `[USER EVIDENCE]` The user manually executed the role provisioning operations.
3. `[USER EVIDENCE]` The user set the password interactively.
4. `[USER EVIDENCE]` The user authenticated as `dhoip_migrator`.
5. `[USER EVIDENCE]` `SET ROLE dhoip_owner` succeeded.
6. `[USER EVIDENCE]` The five-row journal was read.
7. `[VERIFIED]` The repository contains no independent approval record, actor, or operation timestamp for the role change.
8. `[VERIFIED]` Catalog grantor evidence shows `postgres` granted the migrator's owner membership and `supabase_admin` granted `postgres`'s owner membership.

This is not evidence that the role provisioning was unauthorized. It is an **audit-record gap**. The conversation approval and user execution evidence are separate from database audit evidence.

Possible independent sources for later verification:

```sql
-- Current catalog state only; no historical timestamp/actor.
select m.rolname as member, g.rolname as granted_role,
       grantor.rolname as grantor, am.admin_option,
       am.inherit_option, am.set_option
from pg_auth_members am
join pg_roles m on m.oid = am.member
join pg_roles g on g.oid = am.roleid
join pg_roles grantor on grantor.oid = am.grantor
where g.rolname = 'dhoip_owner'
order by m.rolname;

select rolname, rolcanlogin, rolsuper, rolcreaterole, rolcreatedb,
       rolreplication, rolbypassrls, rolinherit
from pg_roles
where rolname in ('dhoip_migrator','postgres','dhoip_owner')
order by rolname;

select name, setting
from pg_settings
where name in ('log_statement', 'log_min_duration_statement', 'pgaudit.log');
```

`pg_auth_members` exposes grantor and options but not a historical timestamp. `pg_roles` exposes current attributes but not the ALTER ROLE time. Password changes are not independently timestamped in the catalog. Supabase provider logs or PostgreSQL statement logs are required for historical actor/time; no such evidence is available in the repository. Do not invent an actor or timestamp.

## 11. Revised Remediation Dependency Graph

```text
0. Freeze exact migration/runner/tests/app candidate + hash certificate
        |
        v
1. Read-only preflight before any Production write:
   - project/pooler identity
   - 5 journal rows: hashes, timestamps, order
   - owner graph, grantors, indirect paths
   - migrator attributes and membership
   - extensions ownership/USAGE/EXECUTE
   - HMAC/PGP proof
   - Admin A, active staff/department state
   - Stage B legacy tables
   - backup/PITR status
        |
        v
2. Backup/recovery decision or signed risk acceptance
        |
        v
3. Privilege prerequisites while authority exists:
   - create provisioning roles
   - grant dhoip_owner USAGE on extensions
   - prove HMAC/PGP
        |
        v
4. PA owner-trust normalization:
   - close standing migrator grant
   - remove postgres owner ADMIN/membership and postgres -> dhoip_migrator ADMIN
   - assess postgres BYPASSRLS/CREATEROLE
   - re-grant timed migrator window from PA
        |
        v
5. Secure runner credential + `--status`
        |
        v
6. Combined 0005 -> 0006 apply, one runner
        |
        v
7. Structural postconditions
        |
        v
8. Owner session for 02 deployment identity/Admin A and 03 signing keys
        |
        v
9. Functional postconditions
        |
        v
10. Admin identity repair + verify (owner session, before close)
        |
        v
11. Close owner window: revoke, NOLOGIN, rotate, verify
        |
        v
12. Deploy matching app build with Hostinger STAFF_WRITE_* only
        |
        v
13. Acceptance, monitoring, time-bound H1 acceptance
```

Corrections to Stage 12:

- Lock correction must be implemented and tested before approval.
- Owner normalization must include `postgres -> dhoip_migrator` ADMIN and the dependent-grant order; D1/D2 alone are insufficient.
- Use a PA/supabase_admin owner session for cleanup and key/admin work; do not silently use `postgres`.
- Split structural and functional postconditions around key/deployment seeding.
- Keep admin repair inside the owner window, before closure.
- Do not close the window before admin repair; do not seed keys under a dirty owner graph.
- Keep owner `extensions` USAGE permanent; it is required by SECURITY DEFINER runtime functions.

## 12. Exact Proposed Corrections

### Code

The complete replacement code and `applyPending` guard are in Section 6. They must be applied only under a separate source-change approval; this report does not implement them.

### Owner trust SQL, proposed only

The following are illustrative and require a PA/grantor. Do not execute:

```sql
-- Close the old migrator window using the grantor/PA.
REVOKE dhoip_owner FROM dhoip_migrator;

-- Remove postgres's owner grant; CASCADE may be required if dependent
-- grants exist. Verify all dependents before choosing CASCADE.
REVOKE dhoip_owner FROM postgres;

-- Remove the indirect path through the migrator role.
REVOKE ADMIN OPTION FOR dhoip_migrator FROM postgres;

-- Re-open only the timed window with a PA grantor.
GRANT dhoip_owner TO dhoip_migrator
  WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;
```

Do not use CASCADE without a verified dependent-grant inventory. Do not remove `postgres` platform attributes without a separate platform-owner decision. Do not use `postgres` as a migration identity.

### Process

- `--status` and journal proof must use the process-scoped `MIGRATION_DATABASE_URL` from the approved secret store, not `.env.local`.
- Use a direct/session connection; no transaction pooler that changes `session_user`.
- Freeze the candidate and publish the hash certificate before any state change.
- Use one runner; no concurrent jobs.
- Take/verify recovery evidence before first state change.
- Apply combined 0005/0006 only after all gates.
- Run structural checks, then 02 deployment identity/Admin A, then 03 keys, then functional checks.
- Repair admin identity before closing the owner window.
- Close/revoke/rotate; deploy matching app; run acceptance.
- Keep issuer/provisioner/PII secrets outside Hostinger; only `STAFF_WRITE_*` in Hostinger runtime.

## 13. Independent Reviewer Findings

### database-reviewer - GO WITH FIXES

- Confirm concurrency defect and correction; require lock before journal read, re-read/recompute, held through verification, tests.
- Critical indirect owner path: `postgres` ADMIN on `dhoip_migrator`; D1/D2 alone insufficient.
- High dependent-revoke: migrator owner grant is granted by `postgres`; revoke ordering matters.
- Key/deployment: 02/03 independent after 0005; order is sound.
- Stage 12 plan GO WITH FIXES; execution NO-GO.

### security-reviewer - NO-GO

- Critical: no authorized PA/grantor; standing migrator grant, `postgres` ADMIN/BYPASSRLS/CREATEROLE, `postgres -> dhoip_migrator` ADMIN path.
- Critical: cleanup scripts/order cannot converge from two owner members; D1/D2 need PA and may require CASCADE.
- Critical: runner/final gate do not audit full owner graph or grantors.
- High: local privileged credentials; key CSV/DB key handling; backup/PITR; journal timestamps; pre-H1 exposure.
- Stage 12 plan GO WITH FIXES only after corrections; current execution NO-GO.

### architect - GO WITH FIXES

- Concurrency correction correct; add lock before read/recompute and tests.
- Owner path and grantor constraints must be included; PA required.
- 02/03 dependency independence confirmed; both after 0005 and owner session.
- Admin repair inside owner window; keep owner extensions privilege.
- Stage 12 single-window order is preferable unless a second owner window is explicitly governed.

**Recorded disagreement:** security reviewer requires NO-GO for execution; database and architecture support GO WITH FIXES for the plan. All agree execution is not approved.

## 14. Unresolved Blockers

1. Migration concurrency race not fixed/tested.
2. `postgres` indirect owner path and grantor/PA authority unresolved.
3. D1/D2 cannot be executed by the authorized migrator; need `supabase_admin`/PA and dependent-grant analysis.
4. Provisioning roles missing; `dhoip_owner` lacks extensions USAGE.
5. Journal timestamps/order unverified.
6. Candidate unfrozen.
7. Signing keys/deployment identity/Staff Write configuration absent/unverified.
8. Backups 7/PITR disabled/restore waived.
9. Admin repair and key ordering require an owner window; no separate PA approval.
10. H1 current pre-0006 exposure remains; accepted residual is post-0006 only.
11. Runner lacks full owner-graph and 0005/0006 postcondition gates.
12. No historical audit actor/timestamp for role provisioning.

## 15. Operations Not Performed

- No Production DDL/DML, migration, journal write, role/membership/grant change, password/credential change, key generation/seeding, admin repair, Clerk/Hostinger change, deployment, commit, tag, push, branch switch, reset, clean, or stash.
- No `postgres`/`supabase_admin` session used for writes.
- No source, migration, runner, test, or existing recovery SQL modified.
- No secret printed.

## 16. Final Decision

**GO WITH FIXES - SPECIFIC CORRECTIONS REQUIRED BEFORE APPROVAL.**

**Execution remains NO-GO** until the runner concurrency correction is implemented and tested, the owner graph is normalized by an authorized PA with the indirect path removed, journal timestamps are proven, prerequisites and recovery evidence are complete, and the candidate is frozen.

## Final Integrity

- Branch: `feature/hostinger-production-readiness`
- HEAD: `686f025220e8a25d0539b071920762004ee620c1`
- Entries: 110
- Modified: 34
- Untracked: 76
- Deleted: 0
- `git diff --check`: exit 0
- Only new workspace artifact: this report.
- No existing report overwritten.
- No Production changes occurred.
