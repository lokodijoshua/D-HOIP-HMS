# Stage 6 — Temporary Migration Role Provisioning and Read-Only Validation

**Date:** 2026-12-07
**Repository/worktree:** `C:\projects\DHOIP-V1.0-Worktree`
**Branch:** `feature/hostinger-production-readiness`
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`
**Verified Production project:** `hdxjlkhhvjdyrhmquvho`
**Scope:** temporary migration-role provisioning and read-only validation
**Production writes / role changes / migrations / repair:** none

Evidence labels: `[OBSERVED]`, `[DOCUMENTED]`, `[INFERRED]`, `[UNVERIFIED]`, `[BLOCKED]`.

---

## 1. Executive Outcome

**BLOCKED — OWNER-CAPABLE EXECUTION ROUTE UNAVAILABLE.**

No authorized, non-`postgres` owner-capable route exists to provision the
temporary migration login or to revoke it afterward. The execution-route gate
failed before any change:

- `[OBSERVED]` `dhoip_migrator` exists but is **`NOLOGIN`**, is **not** an owner
  member, and has no `drizzle` USAGE. Its configured URL still fails with
  `(EAUTHQUERY) user not found in the database`.
- `[OBSERVED]` `dhoip_owner` exists but is **`NOLOGIN`**, is **not**
  `CREATEROLE`, and has **no ADMIN OPTION** on itself. It therefore **cannot**
  `ALTER ROLE dhoip_migrator` and **cannot** `GRANT`/`REVOKE dhoip_owner`.
- `[OBSERVED]` The only `dhoip_owner` member is `postgres`
  (`admin_option=true`, `inherit=false`, `set=false`). `postgres` is explicitly
  **prohibited** by this stage, and the other admin-capable identities
  (`supabase_admin` superuser; `supabase_auth_admin`/`supabase_storage_admin`
  CREATEROLE) have no approved credential and are not an authorized route.
- `[OBSERVED]` A `postgres` credential entry exists in the local PostgreSQL
  `pgpass.conf` (non-secret fields only: pooler host, port 5432, database
  `postgres`, user `postgres.<ref>`). It was **not used** because the `postgres`
  role is prohibited.

Because the provisioning/revocation mechanism itself requires
`CREATEROLE`/`ADMIN` authority that the owner role does not have, the approved
task cannot be executed through `dhoip_owner` as specified. No role, grant,
password, journal, migration, or application data was changed.

---

## 2. ECC Activation and Reviewer Findings

- `[OBSERVED]` ECC is active: `.opencode/instructions/INSTRUCTIONS.md`,
  `.opencode/ecc-install-state.json`, `.opencode/opencode.json`; 327 skills,
  19 agents, 105 commands.
- `[OBSERVED]` Runtime reviewer agents available in this session are `explore`
  and `general`; ECC persona files are not separate runtime agents.
- `[DOCUMENTED]` The Stage 5 independent review (GO WITH FIXES for provisioning
  under a separate approval; NO-GO for 0006-only via the current runner) remains
  applicable. It specifically found that using `postgres` is not acceptable and
  that the role/membership must be time-boxed and revoked.
- `[OBSERVED]` No new reviewer agent was run in Stage 6 because the
  execution-route gate failed before any provisioning; no new SQL or source was
  introduced. No claim is made that an ECC persona agent ran.

---

## 3. Production Project Identity Evidence

- `[OBSERVED]` `supabase projects list` reports
  `hdxjlkhhvjdyrhmquvho` as `ACTIVE_HEALTHY` (org
  `pxvkdzzkljgosiznplxr`). The unrelated `rrlf…` project was not used.
- `[OBSERVED]` The working connection is to database `postgres`, server
  PostgreSQL `17.12`, via the session pooler
  `aws-0-eu-west-1.pooler.supabase.com:5432`.
- `[OBSERVED]` `dhoip_app` connects successfully; `current_user`/`session_user`
  = `dhoip_app`.
- `[UNVERIFIED]` The live Hostinger deployment's DB binding (Hostinger
  environment access unavailable). The user confirmed `…vho` as the intended
  project.

---

## 4. Owner-Capable Execution Route Used

**None.** No authorized owner-capable route was used, because none exists under
the stage's constraints.

- `DATABASE_URL` (`dhoip_app`) is not owner-capable and cannot provision roles.
- `MIGRATION_DATABASE_URL` / `BOOTSTRAP_DATABASE_URL` fail authentication
  (`dhoip_migrator` is `NOLOGIN`).
- `postgres` is prohibited; its `pgpass.conf` entry was discovered but not used.
- `supabase_admin` (superuser) and the other CREATEROLE platform roles have no
  approved credential and are not an authorized route.

---

## 5. Role Attributes — Before and After

`[OBSERVED]` Current (and unchanged) attributes:

| Role | LOGIN | INHERIT | BYPASSRLS | SUPERUSER | CREATEDB | CREATEROLE | REPLICATION |
|---|---|---|---|---|---|---|---|
| `dhoip_owner` | **false** | false | false | false | false | **false** | false |
| `dhoip_migrator` | **false** | false | false | false | false | false | false |
| `dhoip_app` | true | false | false | false | false | false | false |
| `postgres` | true | true | true | false | true | **true** | true |

- `[OBSERVED]` Other login admin-capable roles: `supabase_admin`
  (`SUPERUSER`), `supabase_auth_admin` (`CREATEROLE`),
  `supabase_storage_admin` (`CREATEROLE`). None was used.
- **No role attribute was changed.** Before = after.

---

## 6. Membership Flags — Before and After

`[OBSERVED]` `pg_auth_members` for `dhoip_owner`:

| Member | Granted role | ADMIN | INHERIT | SET |
|---|---|---|---|---|
| `postgres` | `dhoip_owner` | true | false | false |

- `[OBSERVED]` `dhoip_migrator` is **not** an owner member
  (`MEMBER=false`, `SET=false`).
- **No membership was added, changed, or revoked.** Before = after.

---

## 7. Credential Storage, Validity, and Revocation

- `[OBSERVED]` No temporary credential was created, stored, or used. No
  validity window was needed; no revocation was required.
- `[OBSERVED]` No credential was written to `.env.local`, `.env`, repository
  files, source, logs, command arguments, or reports.
- `[OBSERVED]` A pre-existing local PostgreSQL password store
  (`%APPDATA%\postgresql\pgpass.conf`) contains one entry for
  `postgres.<ref>` (host/port/db/user only were inspected; the password was not
  read or printed). It was **not used**.
- `[OBSERVED]` `cmdkey /list` contains only a Supabase CLI generic credential;
  no database credential was used.
- Because nothing was provisioned, there is no temporary access to revoke; the
  pre-existing `postgres` entry remains but was not exercised.

---

## 8. Connection and Session Identity Results

| Connection | Result | `session_user` | Project | Notes |
|---|---|---|---|---|
| `DATABASE_URL` | success (read-only) | `dhoip_app` | `…vho` | not owner; no `drizzle` USAGE |
| `MIGRATION_DATABASE_URL` | **fail** `(EAUTHQUERY) user not found in the database` | — | `…vho` | `dhoip_migrator` is `NOLOGIN` |
| `BOOTSTRAP_DATABASE_URL` | **fail** `(EAUTHQUERY) user not found in the database` | — | `…vho` | same role; not owner member |

No connection was made with `postgres` or any superuser/admin role.

---

## 9. `SET ROLE` Validation

- `[BLOCKED]` Not possible. `dhoip_app` is not an owner member; `dhoip_migrator`
  cannot authenticate and is not an owner member. No session was able to
  `SET ROLE dhoip_owner`.
- `[OBSERVED]` `pg_has_role('dhoip_app','dhoip_owner','MEMBER') = false`;
  `pg_has_role('dhoip_migrator','dhoip_owner','MEMBER'/'SET') = false`.
- `[OBSERVED]` `dhoip_owner` has no `CREATEROLE` and no admin option on itself,
  so even an authenticated owner-capable session could not perform the required
  `ALTER ROLE` / `GRANT` / `REVOKE`.

---

## 10. Drizzle Schema and Journal Read Access

- `[OBSERVED]` Schema `drizzle` exists; owner `dhoip_owner`.
- `[OBSERVED]` Table `drizzle.__drizzle_migrations` exists; owner `dhoip_owner`.
- `[OBSERVED]` `dhoip_app` has no `USAGE` on `drizzle`;
  `select count(*) from drizzle.__drizzle_migrations` returns
  `permission denied for schema drizzle`.
- `[BLOCKED]` Journal entries (whether `0005`/`0006` are recorded) were **not
  read**. No read-only owner route was available.
- `[OBSERVED]` Repository journal `drizzle/meta/_journal.json` contains seven
  entries (`0000`–`0006`); Production schema objects remain at `0004`.

---

## 11. Read-Only Migration-Status Command

- `[OBSERVED]` `scripts/db/migrate.mjs --status` is read-only by inspection; it
  does not apply pending migrations.
- **Not executed.** The command requires a valid `session_user = dhoip_migrator`
  connection (`scripts/db/migrate.mjs` identity assertion), and the configured
  `dhoip_migrator` role is `NOLOGIN`; the URL fails authentication. Running it
  would only reproduce the `EAUTHQUERY` failure and could not report status.
- No `--apply` or other migration command was run.

---

## 12. Current Journal Observations and 0005/0006 Sequencing

- `[OBSERVED]` Production schema is at `0004` (no `0005` tables/`staff_write`;
  no `0006` separation function/trigger/policies; `system_admin` still has 17
  permissions).
- `[BLOCKED]` The Production journal's applied entries are unreadable.
- `[DOCUMENTED]` The runner applies pending migrations **by count**
  (`catalog.slice(before.rows.length)`). With `0000–0004` recorded, it would
  apply `0005` then `0006`. A hand-inserted `0006` journal row breaks the
  journal-prefix invariant. **0006-only remains unresolved** and requires a
  separate decision (defer; authorize 0005+0006; approve a runner
  enhancement/re-baseline; or approve a manual 0006 apply with documented
  journal reconciliation). This stage did not attempt any workaround.

---

## 13. Exact SQL Statements Executed

Only read-only catalog queries were executed (as `dhoip_app`, read-only
transaction). No provisioning or modification SQL was executed. Representative
statements:

```sql
-- Executed read-only as dhoip_app:
select current_user, session_user, current_database(),
       current_setting('server_version'), current_setting('transaction_read_only');
select rolname, rolcanlogin, rolinherit, rolbypassrls, rolsuper,
       rolcreatedb, rolcreaterole, rolreplication
from pg_roles
where rolname in ('dhoip_owner','dhoip_migrator','dhoip_app','postgres')
order by rolname;
select rolname, rolsuper, rolcreaterole, rolbypassrls
from pg_roles where rolcanlogin and (rolsuper or rolcreaterole) order by rolname;
select member.rolname, granted.rolname, m.admin_option, m.inherit_option, m.set_option
from pg_auth_members m
join pg_roles member on member.oid = m.member
join pg_roles granted on granted.oid = m.roleid
where granted.rolname = 'dhoip_owner' order by member.rolname;
select nspname, pg_get_userbyid(nspowner) from pg_namespace
where nspname in ('dhoip','drizzle');
select n.nspname, c.relname, pg_get_userbyid(c.relowner)
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'drizzle' and c.relname = '__drizzle_migrations';
```

No `ALTER ROLE`, `GRANT`, `REVOKE`, `CREATE ROLE`, `INSERT`, `UPDATE`, `DELETE`,
`ALTER`, `DROP`, `TRUNCATE`, or journal write was executed.

---

## 14. No Migration or Journal Write

`[OBSERVED]` No migration was applied. No journal row was inserted, updated, or
deleted. No schema/object was created or modified. The migration runner was not
invoked.

---

## 15. Administrator Identity Repair Not Executed

`[OBSERVED]` `database/13-admin-recovery/02-repair.sql` was not executed. The
administrator's Clerk mapping, employee record, roles, permissions, and audit
history are unchanged.

---

## 16. No Application, Clerk, Hostinger, or Deployment Changes

`[OBSERVED]` No application source, Clerk user/metadata, Hostinger
configuration, Supabase project settings, RLS policy, permission, department, or
staff record was changed. No commit, push, or deployment occurred.

---

## 17. Cleanup and Temporary-Access Revocation

- **Nothing was provisioned, so nothing needed revocation.** No temporary login,
  password, membership, or secret was created.
- `[OBSERVED]` `dhoip_migrator` remains `NOLOGIN`; `dhoip_owner` remains
  `NOLOGIN`; the only owner member remains `postgres`.
- `[OBSERVED]` The pre-existing `pgpass.conf` `postgres` entry was not used and
  was not modified.
- No temporary sessions were left open.

---

## 18. Repository Integrity

- `[OBSERVED]` Initial and final: branch
  `feature/hostinger-production-readiness`, HEAD
  `686f025220e8a25d0539b071920762004ee620c1`, **110 entries, 34 modified, 76
  untracked, 0 deleted**, `git diff --check` clean.
- `[OBSERVED]` No application source, migration, recovery SQL, or journal file
  was modified. The four recovery SQL hashes and the `0006` hash match the
  previous reports.
- `[OBSERVED]` The only new artifact is this report. Temporary diagnostic scripts
  were removed; no secrets were printed or saved.

---

## 19. Remaining Blockers and Required Decision

**Structural blocker:** the approved provisioning/revocation operation requires
`CREATEROLE`/`ADMIN` authority that `dhoip_owner` does not have. The only
identity with `ADMIN OPTION` on `dhoip_owner` is `postgres` (prohibited); the
other admin-capable roles are platform/superuser roles with no approved
credential. Therefore the Stage 6 procedure cannot be performed as specified.

The user must choose one of the following, each requiring explicit approval:

1. **Authorize the `postgres` role for a one-time, time-boxed provisioning and
   revocation window** (the `pgpass.conf` entry exists; it is `BYPASSRLS`/
   `CREATEROLE`, not superuser). This is the only present route that can
   `ALTER ROLE dhoip_migrator` and `GRANT dhoip_owner ... ADMIN FALSE`. It must
   be scoped, logged, and immediately followed by revocation.
2. **Provision the temporary `dhoip_migrator` login and owner membership
   externally** through an authorized Supabase dashboard/SQL-editor procedure
   (platform admin), store the credential in the approved secret store, and
   have a later stage validate it. Note: revocation still requires the same
   admin route, so the admin authorization must cover cleanup too.
3. **Have the platform admin create a dedicated non-superuser admin login**
   (e.g., a role with `CREATEROLE` and `ADMIN OPTION` on `dhoip_owner`) whose
   credential is stored in the approved secret store; then a later stage can
   provision/validate/revoke.

Additionally, the **0006-only journal strategy** must be decided separately:
with `0000–0004` recorded, the current runner applies `0005` then `0006`.
Do not hand-edit the journal. Options: defer 0006; authorize 0005+0006; approve
a runner enhancement/re-baseline; or approve a manual 0006 apply with documented
journal reconciliation.

**No Production write, role/grant change, migration, journal write, identity
repair, Clerk/Hostinger change, commit, push, or deployment occurred in Stage 6.**
