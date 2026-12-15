# Stage 21 Provisioning Membership Direction and Disposable Verification Report

**Date:** 2026-12-10  
**Repository:** `C:\Projects\DHOIP-V1.0-Worktree`  
**Branch:** `feature/hostinger-production-readiness`  
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`  
**Production Supabase project:** `hdxjlkhhvjdyrhmquvho` — identification only; not contacted  
**Final disposition:** **BLOCKED (OWNER DECISION REQUIRED) — LOCAL EVIDENCE COMPLETE**  
**Production disposition:** **NO-GO**

## 1. Executive Summary

The membership direction is now proven from PostgreSQL 17.12 catalog evidence.

When a non-superuser `postgres` with `CREATEROLE` creates a provisioning
role, PostgreSQL records:

```text
pg_auth_members.roleid  = <provisioning role>   (the role being granted)
pg_auth_members.member  = postgres              (the creator/grantee)
pg_auth_members.grantor = supabase_admin        (the bootstrap superuser)
ADMIN OPTION           = true
INHERIT OPTION         = false
SET OPTION             = false
```

This is an **incoming** membership to the provisioning role, not an outgoing
membership from it. The Stage 20 proposed SQL attempted to revoke
`supabase_admin` from the provisioning roles, which is the wrong edge. It is a
no-op under `supabase_admin` and fails with `42501` under `postgres`; it cannot
remove the creator row.

The exact `0005` check is outgoing-only:

```sql
WHERE member.rolname IN ('dhoip_provisioning_issuer', 'dhoip_provisioner')
```

It returns zero for the reproduced incoming creator row and ignores
`rolreplication`. The approved runner, provisioning CLIs, and the updated
`00`/`01` SQL accept zero incoming or at most one exact platform-bootstrap
incoming row and reject every other incoming membership, outgoing membership,
and `rolreplication=true`.

Stage 21 added local validation, a disposable PostgreSQL direction test, and
fail-closed SQL verification. The remaining policy decision cannot safely be
made by the agent:

1. Accept the exact platform bootstrap incoming row and align `0005` with an
   assert-only amendment; or
2. Require zero incoming memberships and perform a separate, owner-approved
   `supabase_admin` role repair, then adopt a strict-zero policy.

`0005` was not edited. No Production operation occurred.

## 2. Authorization Boundary

Permitted and used:

- Local source inspection.
- Local unit tests.
- A disposable PostgreSQL 17.12 cluster bound to loopback only.
- Temporary test roles and membership experiments inside that cluster.
- Local test, SQL verification, documentation, and implementation changes.
- ECC reviewer invocations.

Not performed:

- No Production connection, pooler connection, or Supabase query.
- No Production role, membership, grant, revoke, migration, receipt, schema,
  extension, policy, trigger, or database change.
- No Clerk, Hostinger, deployment, secret, signing-key, employee, or credential
  change.
- No `0005` edit, journal edit, canonical hash edit, commit, push, deploy, tag,
  PR, branch switch, reset, clean, or stash.

## 3. Starting State and File Hashes

Starting state:

- Branch: `feature/hostinger-production-readiness`
- HEAD: `686f025220e8a25d0539b071920762004ee620c1`
- Worktree: 126 status entries; 37 modified; 89 untracked; 0 deleted.

Starting hashes:

| File | SHA-256 |
|---|---|
| `drizzle/0005_second_admin_provisioning.sql` | `ef4cfb7ecce5df04dde0f828a10dcfecbc59759ac80e0aae144cdc081e3eb5ac` |
| `scripts/db/migrate.mjs` | `358b6a95645996f944a794ccc88510e7882fad49e735c48692d5fede8235565b` |
| `scripts/provisioning/role-preflight.mjs` | `98ec6049957ae5b9de101f2823365a4e64240ab84123568d4f93d2036b26e580` |
| `scripts/provisioning/issuance-core.mjs` | `0fdc22e56d77fbc2c22a3d8dd9f25d079aeada3d19115e0a3c6510a3e1c7f8c7` |
| `scripts/provisioning/provisioning-core.mjs` | `3b82ae7b99a4d3961a5b9a23d34ee0774106331b5ada0e6d1341faffcea72fd8` |
| `database/12-second-admin-provisioning/00-provisioning-roles.sql` | `153d496c1a6c69b78520d439eca291a298d71cb42075147956dead4d2b54a609` |
| `database/12-second-admin-provisioning/01-verification.sql` | `3b47dc48aa81d668ba91b92d9b682f300965c7cdd59e31f2333899a64889ea7b` |
| `scripts/db/function-acl-policy.mjs` | `878b3abbd721ec1a3f822a856ce47605a7a2d9516cbf0ed361d95da896e7acd6` |
| `drizzle/0007_function_acl_and_default_hardening.sql` | `c6442e9ff8d6ff40529d0a33f0bad8d15f5fd8af0fc1a0ab438881a576497c13` |

## 4. ECC Activation and Reviewers

ECC installation: `2.2.3`, source commit
`4adeee6732a12d1540f49a4d50a38ce8c97f9a53`, profile `full`.

The required reviewer roles were available through the OpenCode agent registry:

- Database reviewer
- Security reviewer
- Architecture reviewer

All three performed an initial source review and a final re-review of the
changed state. Reviewers were explicitly instructed not to connect to
Production or modify files. Their findings are summarized in Section 17.

ECC reviewer files are not all materialized as `.opencode/agents/*.md`; the
reviewer roles were invoked through the available agent registry. This is
recorded as an activation-surface limitation, not a claim that a separate
command-line process ran.

## 5. Source Files and Membership Predicates

The following current files were inspected:

- `drizzle/0005_second_admin_provisioning.sql`
- `scripts/db/migrate.mjs`
- `scripts/db/migration-owner-graph.mjs`
- `scripts/provisioning/role-preflight.mjs`
- `scripts/provisioning/issuance-core.mjs`
- `scripts/provisioning/provisioning-core.mjs`
- `scripts/provisioning/issue-second-admin-receipt.mjs`
- `scripts/provisioning/provision-second-admin.mjs`
- `database/12-second-admin-provisioning/00-provisioning-roles.sql`
- `database/12-second-admin-provisioning/01-verification.sql`
- `database/01-roles-and-privileges/01-bootstrap-roles.sql`
- `database/02-schemas-and-extensions/01-schemas.sql`
- `docs/03-delivery/SECOND_PRODUCTION_ADMIN_PROVISIONING_RUNBOOK.md`
- `docs/03-delivery/SUPABASE_MIGRATION_RUNBOOK.md`
- Stage 19 and Stage 20 reports.

### 5.1 `0005`

- Role attributes: `0005:1839-1849`.
- Outgoing membership check: `0005:1851-1857`.
- The query joins `pg_roles member` on `m.member`; it does not constrain
  `m.roleid`/granted role.
- `rolreplication` is omitted from the attribute SELECT and IF conditions.
- Runtime-role-to-owner check is separate at `0005:1858-1866`.

### 5.2 Runner

- `scripts/db/migrate.mjs:406-454` is `provisioningRolePreflight`.
- It checks all attributes including `rolreplication`, rejects any outgoing
  membership, and rejects every incoming row except at most one exact
  `isExactPlatformBootstrapMembership`.
- It runs before apply when the catalog contains `0005_` and again in final
  security verification.

### 5.3 Owner-graph predicate

- `scripts/db/migration-owner-graph.mjs:15-24` requires:
  `member=postgres`, `grantor=supabase_admin`, `ADMIN=true`,
  `INHERIT=false`, `SET=false`.
- Re-exported at `:114-116`.

### 5.4 Provisioning CLI

- `scripts/provisioning/role-preflight.mjs:30-35` filters the exact bootstrap
  row out of incoming memberships and leaves every other incoming row in the
  rejection set.
- `:50-61` calls the shared evaluator.
- `scripts/provisioning/provisioning-core.mjs:64-119` rejects elevated
  attributes (including replication), outgoing memberships, any non-exact
  incoming row, more than one exact row, missing owner, and owner SET/USAGE.

### 5.5 SQL bootstrap and verification

- `database/12-second-admin-provisioning/00-provisioning-roles.sql:21-43`
  creates/validates `LOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB
  NOCREATEROLE NOREPLICATION`.
- `00:56-110` now rejects non-exact incoming, outgoing, and duplicate bootstrap
  rows.
- `database/12-second-admin-provisioning/01-verification.sql:168-196` reports
  the state; `:198-276` now fails closed on attributes, outgoing, unexpected
  incoming, duplicate bootstrap, and owner SET/USAGE.

## 6. Exact Original Membership Predicates

| Component | Predicate | Direction | Result |
|---|---|---|---|
| `0005:1851-1857` | `member.rolname IN (provisioning roles)` | Outgoing only | Rejects provisioning role as member; ignores incoming |
| `0005:1839-1849` | Attribute checks without `rolreplication` | n/a | Replication drift can pass direct 0005 |
| `migrate.mjs:406-454` | Attributes + outgoing + exact incoming | Both | Zero outgoing; zero or one exact incoming |
| `provisioning-core.mjs:64-119` | Same shared policy | Both | Same |
| `role-preflight.mjs:30-61` | Same shared policy | Both | Same |
| `00:56-110` | Exact incoming/outgoing/duplicates | Both | Same |
| `01:198-276` | Exact incoming/outgoing/duplicates/owner | Both | Same |

The Stage 20 statement that `0005` requires “zero memberships” was inaccurate:
the actual code requires zero **outgoing** memberships and does not test
incoming at all.

## 7. Disposable PostgreSQL 17.12 Environment

- Server: PostgreSQL `17.12` on x86_64-windows, compiled by MSVC 19.44.
- Data directory:
  `C:\Users\USER\AppData\Local\Temp\opencode\dhoip-stage21-pg17\data`.
- Port: `55434`.
- `initdb -U supabase_admin -A trust --no-locale --encoding=UTF8`.
- Bootstrap superuser: `supabase_admin`.
- Created non-superuser `postgres` with `LOGIN CREATEROLE NOINHERIT
  NOSUPERUSER NOCREATEDB NOREPLICATION NOBYPASSRLS`.
- HBA was a temporary file outside the repository, loopback-trust only.
- The server was stopped with `pg_ctl stop -m fast`; the temporary data
  directory and HBA/start log were removed.
- A second final disposable cluster was used only to re-run the role test after
  its password-auth cleanup change; it was also stopped and removed.

The disposable bootstrap superuser name is a deliberate local fixture. The
exact Production bootstrap name is `supabase_admin` by documented Platform
evidence; the mirror used `supabase_admin` for the exact fixture and a
`postgres` non-superuser creator.

## 8. Reproduced Membership Rows

As `postgres` with `current_user=postgres`, `session_user=postgres`,
`is_superuser=off`:

```text
roleid    member    grantor         admin  inherit  set
stage21_issuer       postgres  supabase_admin  true   false    false
stage21_provisioner  postgres  supabase_admin  true   false    false
```

Role attributes for both roles:

```text
rolcanlogin=true, rolinherit=false, rolbypassrls=false,
rolsuper=false, rolcreatedb=false, rolcreaterole=false,
rolreplication=false
```

`pg_has_role` for the creator:

```text
MEMBER=true, USAGE=false, SET=false
```

`SET ROLE stage21_issuer` from the non-superuser creator failed with `42501`.
A superuser session can bypass SET restrictions, so the test uses a real
non-superuser creator connection; it does not infer behavior from a superuser
`SET ROLE`.

## 9. Revocation Experiments A-D

### Candidate A — Stage 20 direction

Executed as non-superuser `postgres`:

```sql
REVOKE supabase_admin FROM stage21_issuer;
```

Result: `ERROR 42501: permission denied to revoke role "supabase_admin"`; the
row was unchanged. Only roles with SUPERUSER may revoke a role with SUPERUSER.

Executed as the bootstrap superuser `supabase_admin`:

```sql
REVOKE supabase_admin FROM stage21_issuer;
```

Result: `REVOKE ROLE`, with
`WARNING: role "stage21_issuer" has not been granted membership in role
"supabase_admin" by role "supabase_admin"`; the row was unchanged. The
statement targets the opposite edge (`roleid=supabase_admin,
member=stage21_issuer`), which does not exist.

### Candidate B — creator-role direction

Executed as non-superuser `postgres`:

```sql
REVOKE stage21_issuer FROM postgres;
```

Result: `REVOKE ROLE` with a warning that `postgres` has not been granted
membership by itself; the row was unchanged. The creator has ADMIN=true but the
recorded grantor is `supabase_admin`, so the creator cannot revoke the grantor's
row.

### Candidate C — bootstrap-superuser direction

Executed as `supabase_admin`:

```sql
REVOKE stage21_provisioner FROM postgres;
```

Result: row removed; `pg_has_role('postgres','stage21_provisioner','MEMBER')`
became false; no row remained.

### Candidate D — exact Supabase-shaped fixture

The exact reproduced row already had `member=postgres` and
`grantor=supabase_admin`, so no synthetic row was needed. The same exact shape
was verified against the real provisioning role names in the manual fixture.
The correct removal statement is directionally:

```sql
REVOKE dhoip_provisioning_issuer, dhoip_provisioner FROM postgres;
```

and must be executed by `supabase_admin` (or another superuser with authority
over that grantor). It is not safe inside `0005` under `dhoip_owner` or
`dhoip_migrator`.

### Unauthorized executor

Executed as an unprivileged `stage21_executor`:

```sql
REVOKE stage21_issuer FROM postgres;
```

Result: `ERROR 42501: permission denied to revoke role "stage21_issuer"`;
detail said only roles with ADMIN option on the role may revoke it. The row was
unchanged.

### `0005` predicate on the reproduced state

With the incoming creator row present:

```text
zero_outgoing_membership_check = 0
incoming_rows                 = 1
role_rows                     = 1
```

This proves that `0005` passes the incoming creator row because it checks only
`member=provisioning role` (outgoing).

## 10. Before/After Catalog Evidence

Before experiments:

- Two incoming rows: `roleid=provisioning`, `member=postgres`,
  `grantor=supabase_admin`, `ADMIN=true`, `INHERIT=false`, `SET=false`.
- No outgoing rows from either provisioning role.
- Creator `pg_has_role(... 'MEMBER')=true`, `USAGE=false`, `SET=false`.

After Candidate A: unchanged.  
After Candidate B: unchanged.  
After Candidate C: provisioner incoming row removed; the issuer row remained.  
After unauthorized attempt: unchanged.  
After test cleanup: no `stage21_*` roles or memberships remained in the
disposable cluster.

## 11. Role-Attribute Verification

| Attribute | Expected | Reproduced |
|---|---|---|
| LOGIN | true | true |
| NOINHERIT | true | true |
| NOSUPERUSER | true | true |
| NOCREATEDB | true | true |
| NOCREATEROLE | true | true |
| NOREPLICATION | true | true |
| NOBYPASSRLS | true | true |
| Outgoing memberships | 0 | 0 |
| Incoming exact bootstrap | 0 or 1 | 1 in exact fixture; 0 in superuser-created variant |
| Owner SET/USAGE | false | false |
| ADMIN OPTION | true only for exact bootstrap row | true |
| INHERIT OPTION | false | false |
| SET OPTION | false | false |

`NOINHERIT` is not equivalent to `NOSET`; the test checks `SET` separately.

## 12. Authoritative Membership-State Matrix

Recommended policy:

```text
Provisioning role:
  attributes: LOGIN, NOINHERIT, NOBYPASSRLS, NOSUPERUSER,
              NOCREATEDB, NOCREATEROLE, NOREPLICATION
  outgoing:   0 rows where member=provisioning role
  incoming:   0 rows, or exactly one per role:
              roleid=provisioning role, member=postgres,
              grantor=supabase_admin, ADMIN=true,
              INHERIT=false, SET=false
  effective:  no SET/USAGE on dhoip_owner
```

| Component/file | Expected roleid | Expected member | Expected grantor | ADMIN | INHERIT | SET | Permitted? | Why |
|---|---|---|---|---|---|---|---|---|
| `0005:1851-1857` | any granted role | provisioning role | any | any | any | any | **No** | Outgoing membership rejected |
| `0005` incoming dimension | provisioning role | any | any | any | any | any | **Not checked** | Gap; runner/00/01 close it |
| Runner `406-454` | provisioning role | postgres | supabase_admin | true | false | false | **Yes, max 1** | Exact platform bootstrap |
| Runner `406-454` | provisioning role | any other | any | any | any | any | **No** | Unexpected incoming |
| `provisioning-core:64-119` | provisioning role | postgres | supabase_admin | true | false | false | **Yes, max 1** | Shared exact predicate |
| `role-preflight:30-61` | provisioning role | postgres | supabase_admin | true | false | false | **Yes, max 1** | CLI runtime |
| `00:56-110` | provisioning role | postgres | supabase_admin | true | false | false | **Yes, max 1** | Pre-0005 creation gate |
| `01:198-276` | provisioning role | postgres | supabase_admin | true | false | false | **Yes, max 1** | Post-0005 verification |
| Any layer | any | provisioning role | any | any | any | any | **No** | Outgoing membership |
| Any layer | dhoip_owner | provisioning role | any | any | any | any | **No** | Owner reach |
| Any layer | provisioning role | any | any | any | any | any | **No** | Superuser-created role has zero incoming, not an arbitrary row |
| `0005` role attributes | n/a | n/a | n/a | n/a | n/a | n/a | `rolreplication` omitted | Source gap |
| `00`/`01`/runner/CLI | n/a | n/a | n/a | n/a | n/a | n/a | `rolreplication` rejected | Closed |

## 13. Migration/Runner/Issuer/Provisioner Consistency

- **0005**: zero outgoing; ignores incoming; omits `rolreplication`.
- **Runner**: zero outgoing; zero or one exact incoming; rejects
  `rolreplication`; invoked pre-apply and post-apply.
- **Issuer/provisioner CLI**: same exact policy as runner.
- **00**: same exact policy before 0005.
- **01**: same exact policy after 0005; now raises on deviation.
- **Runbooks**: updated to state zero outgoing + exact-or-zero incoming and to
  identify the exact creator row.
- **Direct `0005`**: remains weaker than the approved runner. A direct
  application could accept an unexpected incoming member or a
  `REPLICATION`-capable role.
- **Can a runner pass a state 0005 rejects?** For the exact row, no: 0005
  ignores incoming, so it passes. For an unexpected incoming row, the runner
  rejects before apply, while 0005 alone would pass. For `rolreplication=true`,
  the runner rejects before apply, while 0005 alone would pass.
- **Can a provisioning role retain ADMIN or delegation after repair?** Yes, if
  the exact platform row is retained. ADMIN permits delegation, not INHERIT or
  SET. The accepted row is a documented platform trust exception; it is not
  isolation from `postgres`.

## 14. Regression Tests and Results

| Command | Result |
|---|---|
| `npm run provision:test` without live env | 28 total; 27 passed; 1 skipped; 0 failed (live role test skipped) |
| `npm run provision:test` with live env | 28/28 passed |
| `node --test role-membership-direction.live.test.mjs` | 1/1 passed |
| `npm run db:migrate:test` without live env | 58 total; 38 passed; 20 skipped; 0 failed |
| Selected live migration suite (`migrate-postcommit`, `migrate-real-catalog`, `migration-concurrency`) | 10/10 passed |
| `migration-owner-graph.live.test.mjs` on `supabase_admin` fixture | 10/10 passed |
| `npm test` | 110 passed; 52 skipped; 0 failed |
| `npx --no-install tsc --noEmit` | PASS |
| `npm run build` | PASS |
| `npm run test:production-env` | 9/9 passed |
| `npx --no-install drizzle-kit check` with disposable URL | PASS |
| `git diff --check` | PASS |

The live role test covers:

- correct direction (roleid/member/grantor);
- exact ADMIN/INHERIT/SET options;
- every role attribute;
- zero outgoing memberships;
- `MEMBER=true`, `USAGE=false`, `SET=false`;
- `SET ROLE` denial from a non-superuser creator;
- wrong-direction revoke failure/no-op;
- creator-direction no-op under a different grantor;
- bootstrap-superuser removal;
- unauthorized revoke failure.

### 14.1 `00` and `01` Execution

- `00` was run as `postgres` with exact incoming rows and passed.
- `00` was run with zero incoming rows (superuser-created roles) and passed.
- `01` was run after the real `0000`-`0007` catalog on `stage21_verify` with
  zero incoming rows and passed.
- `01` was run with exact incoming rows on both provisioning roles and passed.
- No PGP secret or key material was placed in the repository or command line.

## 15. Proposed `0005` Amendment Options

**PROPOSAL ONLY — NOT EXECUTED AGAINST PRODUCTION.**

### Option A — migration-owned cleanup

The Stage 20 cleanup direction is **not technically viable** in `0005`.

- `0005` executes in the owner/migrator context, not as the bootstrap superuser.
- The actual row is `roleid=<provisioning role>, member=postgres,
  grantor=supabase_admin`.
- The migration identity lacks ADMIN on that row and cannot revoke a
  superuser-granted role; PostgreSQL returns `42501`.
- The Stage 20 `REVOKE supabase_admin FROM <provisioning role>` is the wrong
  edge and changes nothing.
- A REVOKE in `0005` would be an authorization failure or a silent no-op, not
  a safe cleanup.

**Conclusion:** Do not use Option A.

### Option B — separately authorized role repair

If the owner requires zero incoming memberships, the only technically valid
removal is a separate operation executed by `supabase_admin`:

```sql
-- Execute only as supabase_admin, in the approved role-repair window.
REVOKE dhoip_provisioning_issuer, dhoip_provisioner FROM postgres;
```

Before-state assertion:

```sql
SELECT roleid::regrole, member::regrole, grantor::regrole,
       admin_option, inherit_option, set_option
FROM pg_auth_members
WHERE roleid IN ('dhoip_provisioning_issuer'::regrole,
                 'dhoip_provisioner'::regrole);
-- Expect exactly member=postgres, grantor=supabase_admin,
-- admin=true, inherit=false, set=false.
```

After-state assertion:

```sql
SELECT count(*) AS remaining
FROM pg_auth_members
WHERE roleid IN ('dhoip_provisioning_issuer'::regrole,
                 'dhoip_provisioner'::regrole);
-- Expect 0.
```

Properties:

- Executor: `supabase_admin` or equivalent bootstrap superuser.
- Authority: grantor/superuser authority over the platform-created grant.
- Failure: `42501` if not authorized; wrong direction is a no-op warning.
- Retry: the `REVOKE` itself is idempotent, but rerunning
  `00-provisioning-roles.sql` as non-superuser `postgres` recreates the row;
  zero incoming is not durable unless roles are created by `supabase_admin`.
- Migration hash: no `0005` hash change for the separate repair.
- Owner approval: required.
- Current runner/CLI compatibility: they accept zero incoming; however the
  current predicate also accepts the exact row, so the runner must be tightened
  if zero is the authoritative policy.
- Original zero-membership requirement: satisfies zero outgoing and zero
  incoming only after the repair and a strict-zero policy.

### Recommended assert-only source-parity amendment

If the owner accepts the exact platform bootstrap row, `0005` should be amended
to validate it rather than remove it. The amendment must add `rolreplication`
and an incoming/duplicate check, and must not issue a REVOKE.

Illustrative SQL (proposal only; requires new hash, snapshot, approval entry,
and real-catalog test):

```sql
-- In the 0005 role attribute check, add rolreplication to both SELECTs
-- and to both IF conditions.

-- Incoming policy: zero or one exact platform bootstrap row per role.
SELECT count(*) INTO v_count
FROM pg_auth_members m
JOIN pg_roles member ON member.oid = m.member
JOIN pg_roles granted ON granted.oid = m.roleid
JOIN pg_roles grantor ON grantor.oid = m.grantor
WHERE granted.rolname IN ('dhoip_provisioning_issuer', 'dhoip_provisioner')
  AND NOT (
    member.rolname = 'postgres'
    AND grantor.rolname = 'supabase_admin'
    AND m.admin_option
    AND NOT m.inherit_option
    AND NOT m.set_option
  );
IF v_count <> 0 THEN
  RAISE EXCEPTION USING errcode = '55000',
    message = 'Provisioning roles have an unexpected incoming membership.';
END IF;

-- Add the duplicate-exact-row check from 00/01.
```

This changes `0005`'s canonical hash and invalidates the current approval entry.

## 16. Remaining Owner Decisions and Production Blockers

### Owner decisions

1. **Accept or remove the exact platform bootstrap ADMIN row.**
   Recommended: accept it, matching the existing `dhoip_owner`/`dhoip_migrator`
   platform exception, and document that `postgres` can delegate the
   provisioning roles.
2. **If accepted:** approve an assert-only `0005` amendment for
   `rolreplication` and exact incoming/duplicate checks, then re-hash,
   re-snapshot, re-approve, and re-run the real catalog.
3. **If zero incoming is required:** authorize the separate
   `supabase_admin` repair, decide whether roles will be created by
   `supabase_admin` for durability, and tighten the runner/CLI/00/01 to strict
   zero.
4. **CI live-test scope:** the provisioning step now supplies DB env and runs
   the live role test. There is still no fail-on-skip guard; a future env
   regression could report green with a skipped live test. Decide whether to
   add a guard.
5. **Direct `0005` policy:** explicitly prohibit direct application, or
   amend `0005` for source parity. The approved runner is not a substitute for
   the migration artifact's own assertions.

### Production blockers

Production remains NO-GO because:

- `0005` is unamended and still omits `rolreplication`/incoming enforcement.
- The exact platform ADMIN row is either accepted by policy (not yet owner
  approved) or must be removed by a separately authorized `supabase_admin`
  operation.
- Fresh authorized Production proof that `0005`/`0006` are absent and
  `0000`-`0004` journal order/hashes/timestamps are exact is still required.
- Production extensions, HMAC/PGP, public fallback, ACLs, RLS, triggers, and
  grants remain unverified in the target.
- Backup/PITR/restore, candidate freeze, signing-key custody, deployment
  identity, and administrator repair sequencing remain unresolved.

## 17. Final ECC Findings

Initial and final reviews agreed on the core facts:

- The exact row is incoming: `roleid=provisioning`, `member=postgres`,
  `grantor=supabase_admin`, ADMIN=true, INHERIT=false, SET=false.
- Stage 20's proposed REVOKE is wrong and must be withdrawn.
- `0005` checks outgoing only and omits `rolreplication`; the runner/CLI/00/01
  enforce the stronger exact-incoming policy.
- The accepted ADMIN row is a platform-trust exception, not isolation from
  `postgres`; delegation remains possible.
- No new privileged Production path was introduced by Stage 21.
- The remaining open issue is the owner policy/`0005` amendment, not a new
  local runtime grant.

Final reviewer dispositions:

- Database: **PASS WITH CONDITIONS**; HIGH remains on `0005` self-verification.
- Security: **GO WITH RESIDUALS (LOCAL VALIDATION ONLY)**; Production NO-GO.
- Architecture: **GO WITH FIXES (LOCAL)**; Production NO-GO; owner decisions
  remain.

Post-review fixes applied:

- Provisioning evaluator now revalidates exact bootstrap rows itself.
- `00` and `01` now assert exact incoming, outgoing, duplicates, attributes,
  and owner reach.
- Live test handles password-auth CI and only drops roles it created.
- CI provisioning step now supplies the loopback DB env.
- Docs distinguish the generic creator test from the exact manual fixture.
- Stage 20's wrong proposal is marked superseded.

## 18. Worktree and Hash Comparison

Starting worktree: 126 entries; 37 modified; 89 untracked; 0 deleted.  
Final worktree: 126 entries; 37 modified; 89 untracked; 0 deleted.

Stage 21 changes:

| File | Starting | Final | Change |
|---|---|---|---|
| `drizzle/0005_second_admin_provisioning.sql` | `ef4cfb7…` | `ef4cfb7…` | **Unchanged** |
| `scripts/db/migrate.mjs` | `358b6a9…` | `358b6a9…` | Unchanged |
| `scripts/provisioning/role-preflight.mjs` | `98ec604…` | `98ec604…` | Unchanged |
| `scripts/provisioning/issuance-core.mjs` | `0fdc22e…` | `0fdc22e…` | Unchanged |
| `scripts/provisioning/provisioning-core.mjs` | `3b82ae7…` | `7c43de8…` | Exact validation added |
| `database/12.../00-provisioning-roles.sql` | `153d496…` | `e9760ba…` | Membership assertions added |
| `database/12.../01-verification.sql` | `3b47dc4…` | `5986f43…` | Fail-closed assertions added |
| `scripts/db/function-acl-policy.mjs` | `878b3ab…` | `878b3ab…` | Unchanged |
| `drizzle/0007_function_acl_and_default_hardening.sql` | `c6442e9…` | `c6442e9…` | Unchanged |
| `scripts/provisioning/role-membership-direction.live.test.mjs` | absent | `716407e…` | New regression test |
| `package.json` | — | — | Added live role test to `provision:test` |
| `.github/workflows/ci.yml` | — | — | Provisioning live env |
| docs | — | — | Membership policy and cleanup corrections |

`0005` and `0007` hashes and the journal were not changed. No migration was
applied to Production.

## 19. Cleanup and Authorization Confirmation

- Stage 21 PostgreSQL 17.12 server on port `55434`: stopped with
  `pg_ctl stop -m fast`; temporary data directory, HBA, and logs removed.
- Final re-test server on port `55435`: stopped and removed.
- Temporary `stage21_*` roles and memberships: removed.
- Temporary `stage21_verify` database: removed with the cluster data.
- No Production connection was opened.
- No Production object, role, membership, grant, migration, receipt, secret,
  Clerk identity, Hostinger setting, environment variable, or deployment was
  changed.
- No commit, push, deploy, tag, PR, branch switch, reset, clean, or stash was
  performed.

## 20. Final Disposition

**BLOCKED (OWNER DECISION REQUIRED) — LOCAL EVIDENCE COMPLETE.**  
**Production: NO-GO.**

The PostgreSQL direction, authority, and edge semantics are proven. The local
runner, CLIs, `00`, `01`, unit tests, and disposable live test are internally
consistent for the proposed exact-or-zero incoming policy. The remaining
blocker is the owner policy decision and the corresponding `0005` amendment or
separate `supabase_admin` repair.
