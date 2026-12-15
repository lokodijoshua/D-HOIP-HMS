# Stage 5 — Owner Connection and Drizzle Migration Journal Readiness

**Date:** 2026-12-07
**Repository/worktree:** `C:\projects\DHOIP-V1.0-Worktree`
**Branch:** `feature/hostinger-production-readiness`
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`
**Verified Production project:** `hdxjlkhhvjdyrhmquvho`
**Scope:** connectivity, authorization, and migration-history investigation only
**Production writes / migrations / repair / role or grant changes:** none

Evidence labels: `[OBSERVED]`, `[DOCUMENTED]`, `[INFERRED]`, `[UNVERIFIED]`, `[BLOCKED]`.

---

## A. Executive Outcome

**BLOCKED — MULTIPLE ISSUES.**

1. **No legitimate owner-capable route exists.** `dhoip_owner` exists but is
   `NOLOGIN`; `dhoip_migrator` exists but is also **`NOLOGIN`** and is **not** a
   member of `dhoip_owner`; the only `dhoip_owner` member is `postgres`
   (`ADMIN` true, `INHERIT` false, `SET` false), which is an over-privileged
   platform identity with no project credential and cannot satisfy the runner.
2. **The Drizzle journal cannot be read.** `drizzle.__drizzle_migrations` exists
   and is owned by `dhoip_owner`; `dhoip_app` has no `drizzle` USAGE and receives
   `permission denied for schema drizzle`. No owner route is available to read
   the entries.
3. **0006-only is not representable by the current runner.** The runner applies
   pending migrations **by count** (`catalog.slice(before.rows.length)`), so with
   only `0000–0004` recorded it would apply `0005` then `0006`. A hand-inserted
   `0006` journal row breaks the journal-prefix invariant. A separate decision is
   required (see §F).
4. **Credential location conflict.** The repository design requires migration
   credentials in a dedicated CI/operations secret store (P0 R-04), not
   `.env.local`; the runner reads `process.env` directly and does not load
   `.env.local`.

No Production write, migration, repair, role alteration, grant, or journal
change was performed.

---

## B. Connection Inventory

| Variable | Configured | Auth result | Project ref | Authenticated role | Owner authority | Journal access |
|---|---|---|---|---|---|---|
| `DATABASE_URL` (worktree) | yes | success | `…vho` | `dhoip_app` (`LOGIN`, `NOINHERIT`, `NOBYPASSRLS`) | `pg_has_role(...,'dhoip_owner','MEMBER') = false` | **denied** (`permission denied for schema drizzle`) |
| `MIGRATION_DATABASE_URL` (worktree) | yes | **fail** `(EAUTHQUERY) user not found in the database` | `…vho` | `dhoip_migrator.<ref>` | n/a | n/a |
| `BOOTSTRAP_DATABASE_URL` (worktree) | yes | **fail** `(EAUTHQUERY) user not found in the database` | `…vho` | `dhoip_migrator.<ref>` | n/a | n/a |
| `DATABASE_URL` (desktop checkout) | yes | DNS failure | `rrlf…` (different project) | `postgres` (not used) | n/a | n/a |
| Any owner/dedicated owner variable | **missing** | — | — | — | — | — |

- `[OBSERVED]` Worktree `DATABASE_URL` connects to database `postgres` as
  `dhoip_app`; `transaction_read_only = on` for the read-only checks.
- `[OBSERVED]` The desktop `DATABASE_URL` targets a different project and its
  hostname does not resolve; it was not used.
- No credentials or complete connection strings are recorded.

---

## C. Owner Role Findings

`[OBSERVED]` Catalog state in `…vho`:

| Role | LOGIN | INHERIT | BYPASSRLS | SUPERUSER | CREATEDB/CREATEROLE |
|---|---|---|---|---|---|
| `dhoip_owner` | **false** | false | false | false | false |
| `dhoip_migrator` | **false** | false | false | false | false |
| `dhoip_app` | true | false | false | false | false |
| `postgres` | true | true | **true** | false | **true** |

- `[OBSERVED]` `dhoip_owner` owns schema `dhoip`, schema `drizzle`, and table
  `drizzle.__drizzle_migrations`.
- `[OBSERVED]` Owner memberships: **only `postgres`** — `admin_option=true`,
  `inherit_option=false`, `set_option=false`.
- `[OBSERVED]` `dhoip_migrator` is **not** a member of `dhoip_owner`;
  `pg_has_role('dhoip_migrator','dhoip_owner','MEMBER') = false`.
- `[OBSERVED]` `dhoip_app` is not an owner member.
- `[OBSERVED]` `postgres` has `USAGE` on `drizzle` and `dhoip`, but
  `pg_has_role('postgres','dhoip_owner','SET') = false`; it cannot `SET ROLE`
  `dhoip_owner`.
- `[OBSERVED]` Schema ACLs: `dhoip` = `{dhoip_owner=UC/dhoip_owner,
  authenticated=U/dhoip_owner}`; `drizzle` = `NULL` (owner-only). Journal table
  ACL = `NULL`, owner `dhoip_owner`.

**Conclusion:** no login role currently has a legitimate `SET ROLE dhoip_owner`
path. `dhoip_migrator` cannot even log in. The only owner member is the
over-privileged `postgres`, which has no project credential, cannot `SET ROLE`,
and cannot satisfy the runner's `session_user = dhoip_migrator` check.

---

## D. Authentication Failure Analysis

- `[OBSERVED]` `dhoip_migrator` exists (`to_regrole` non-null) with
  `rolcanlogin = false`.
- `[OBSERVED]` The configured migration/bootstrap URLs use the correct project
  ref and the session pooler endpoint (port 5432), and `dhoip_app` connects
  successfully to the same host. The failure is therefore **not** a wrong host or
  unreachable endpoint.
- `[OBSERVED]` The failure `(EAUTHQUERY) user not found in the database` is
  consistent with attempting to authenticate a **non-login role** through the
  pooler. The role is not `LOGIN`, and it is not an owner member.
- `[INFERRED]` The Production role drift (bootstrap intended `dhoip_migrator`
  `LOGIN`; Production has `NOLOGIN`) is the root cause of the credential failure.
  A correct password would not fix a `NOLOGIN` role.

No password guessing, authentication bypass, role creation, or privilege grant
was attempted.

---

## E. Drizzle Journal Findings

- `[OBSERVED]` Schema `drizzle` exists; owner `dhoip_owner`.
- `[OBSERVED]` Table `drizzle.__drizzle_migrations` exists (`relkind = r`), owner
  `dhoip_owner`, ACL `NULL` (owner-only).
- `[OBSERVED]` `dhoip_app` has no `USAGE` on `drizzle`; `select count(*) from
  drizzle.__drizzle_migrations` returns `permission denied for schema drizzle`.
- `[BLOCKED]` Journal entries (whether `0005`/`0006` are recorded) cannot be read
  without an owner-capable role.
- `[OBSERVED]` Repository journal `drizzle/meta/_journal.json` has **seven**
  entries: `0000`–`0006`; the approved manifest includes `0005` and `0006`.
- `[OBSERVED]` Production schema objects are at `0004`: no `0005` tables/
  `staff_write`, no `0006` separation function/trigger/policies; `system_admin`
  still has 17 permissions.
- `[OBSERVED]` `docs/03-delivery/SUPABASE_MIGRATION_RUNBOOK.md` still says the
  journal must contain **six** entries and documents only `0005`; it is stale
  against the seven-entry working tree and the 0006 scope.

**Journal reconciliation is `[BLOCKED]`:** the entries cannot be read, and no
read-only route exists to confirm the applied prefix.

---

## F. Exact Next User Action

No valid owner-capable route exists. Do **not** invent one. The following
requires **separate written approval** because it changes Production roles or
grants (prohibited in Stage 5):

1. **Provision a time-boxed, dedicated migrator route** (least privilege):
   - Make `dhoip_migrator` `LOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER
     NOCREATEDB NOCREATEROLE` (or create an equivalent dedicated login role),
     with a strong password.
   - Grant `dhoip_owner` to it **`WITH INHERIT FALSE, SET TRUE, ADMIN FALSE`**
     for the migration/validation window only.
   - Do **not** grant standing membership. Revoke after the window and rotate
     the password; verify `admin_option=false`, `inherit_option=false`,
     `set_option=true` during the window and zero owner memberships afterward.
2. **Store the secret in the dedicated CI/operations secret store** per P0 R-04.
   Do **not** put it in `.env.local`, source, shell history, logs, tickets, or
   chat. Inject `MIGRATION_DATABASE_URL` into the migration process environment
   only for the window; the runner does not load `.env.local`.
   - Use the dashboard-provided **session pooler** host
     `aws-0-eu-west-1.pooler.supabase.com`, port **5432**, username
     `dhoip_migrator.<project-ref>`, `sslmode=require` (or `verify-full`).
   - Set `MIGRATION_EXPECTED_DATABASE=postgres` (note: this is weak because the
     database name is generic; also verify the host/username project ref).
   - Do **not** use `postgres` as the migration route: it fails the runner's
     `session_user` check, and it is `BYPASSRLS`/`CREATEROLE` with
     `admin_option=true` over `dhoip_owner`.
3. **Decide the 0006-only journal strategy before any apply.** The current
   runner applies pending migrations by count; with `0000–0004` recorded it
   applies `0005` then `0006`. Safe options, each requiring separate approval:
   - **Defer 0006** (safest under Stage 5).
   - **Authorize 0005 + 0006** via the runner (scope change; `0005` additionally
     requires the provisioning roles, which Stage 5 does not allow creating).
   - **Approve a durable 0006-only mechanism** (runner enhancement/re-baseline
     plus tests) — a source change.
   - **Approve a manual 0006 transaction with a documented journal
     reconciliation** (a DB/journal write) — currently prohibited.
   Do **not** hand-insert a `0006` row into the journal; it breaks the
   prefix invariant and later full-catalog runs.

### Read-only validation once the route exists

```sql
-- identity/version
select current_database(), session_user, current_user,
       current_setting('is_superuser') as is_superuser,
       current_setting('server_version_num')::int as server_version_num;
select pg_backend_pid();

-- role attributes
select rolname, rolcanlogin, rolinherit, rolbypassrls, rolsuper,
       rolcreatedb, rolcreaterole, rolreplication
from pg_roles
where rolname in ('dhoip_migrator','dhoip_owner','dhoip_app','postgres')
order by rolname;

-- exactly one membership, exact options
select member.rolname, granted.rolname, m.admin_option, m.inherit_option, m.set_option
from pg_auth_members m
join pg_roles member on member.oid = m.member
join pg_roles granted on granted.oid = m.roleid
where member.rolname = 'dhoip_migrator';

-- all owner members (flag unexpected)
select member.rolname, m.admin_option, m.inherit_option, m.set_option
from pg_auth_members m
join pg_roles granted on granted.oid = m.roleid
join pg_roles member on member.oid = m.member
where granted.rolname = 'dhoip_owner'
order by member.rolname;

-- SET ROLE stability (read-only, rollback)
begin;
set transaction read only;
select pg_backend_pid();
set local role dhoip_owner;
select current_user, session_user, pg_backend_pid();
reset role;
rollback;

-- journal and absence of 0005/0006 objects (read-only, rollback)
begin;
set transaction read only;
set local role dhoip_owner;
select id, hash, created_at from drizzle.__drizzle_migrations order by id;
select to_regclass('dhoip.signing_keys') as signing_keys,
       to_regprocedure('dhoip.staff_write(text,text)') as staff_write,
       to_regprocedure('dhoip.enforce_system_admin_permission_separation()') as separation_fn;
select policyname from pg_policies
where schemaname='dhoip' and policyname like '%require_active_department%';
rollback;
```

Then `npm run db:migrate:status` (read-only). If the journal has `0000–0004`,
expect `applied=5; pending=2` (`0005`, `0006`). Do **not** run `--apply` until
the scope decision and approvals are complete. If the pooler backend PID changes
across `SET ROLE`, you are in transaction mode — stop.

---

## G. Execution Readiness

- **No migration or repair was executed in Stage 5.**
- **0006 cannot be safely executed now:** no owner-capable route, journal
  unreadable, and 0006-only is not representable by the current runner if
  `0005` is unrecorded.
- `[OBSERVED]` 0006 is unchanged since Stage 4: raw
  `c9fe4e0b6cc2b1c15d25c1a13a65b68018c61711974124a2429da601978c8c5c`,
  canonical `5fbfa5cc53a7bec885fdaf53745451de30bc097257a5600e4165583e65beacc0`;
  the four recovery SQL files also match their Stage 3/4 hashes.
- `[OBSERVED]` PostgreSQL 17.12 is in use, so the `pg_auth_members.set_option`
  and `SET TRUE` syntax requirements are satisfied.
- `[DOCUMENTED]` The runner's final verification is generic; it does not check
  the six-permission separation, trigger, or seven policies. Those must be
  verified separately after any apply.

---

## H. Repository Integrity

- `[OBSERVED]` Initial and final: branch
  `feature/hostinger-production-readiness`, HEAD
  `686f025220e8a25d0539b071920762004ee620c1`, **110 entries, 34 modified, 76
  untracked, 0 deleted**, `git diff --check` clean.
- `[OBSERVED]` No application source, migration, or recovery SQL file was
  modified; the four recovery SQL hashes and the 0006 hash are unchanged.
- `[OBSERVED]` The only new artifact is this report
  (`docs/production-admin/STAGE-5-OWNER-CONNECTION-AND-MIGRATION-JOURNAL-REPORT.md`).
- `[OBSERVED]` No Production write, migration, identity repair, role/grant
  change, journal change, Clerk/Hostinger change, commit, push, or deployment
  occurred. No temporary scripts remain; no secrets were printed or saved.

---

## Reviewer Participation

- `[OBSERVED]` ECC is active (`INSTRUCTIONS.md`, `ecc-install-state.json`,
  `opencode.json`; 327 skills, 19 agents, 105 commands). Runtime reviewer agents
  available in this session are `explore` and `general`; ECC persona files are
  not separate runtime agents.
- `[OBSERVED]` An independent `general` reviewer assessed the proposed owner
  route and journal plan: **GO WITH FIXES** for provisioning/validation under a
  separate approval; **NO-GO** for 0006-only via the current runner. Its High
  findings (secret-store location, time-boxed membership, `postgres` prohibition,
  journal prefix infeasibility, project-identity pinning) are incorporated above.
  No claim is made that an ECC persona agent ran.

**No migration 0006, migration 0005, or administrator repair was executed in
Stage 5.** The next step is a user decision and separate authorization for the
dedicated role/credential and the 0006-only journal strategy.
