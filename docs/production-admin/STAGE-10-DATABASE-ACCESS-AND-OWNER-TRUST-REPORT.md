# Stage 10 - Database Access and Owner Trust-Boundary Investigation

**Date:** 2026-12-08  
**Repository:** `C:\Projects\DHOIP-V1.0-Worktree`  
**Branch:** `feature/hostinger-production-readiness`  
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`  
**Production project:** `hdxjlkhhvjdyrhmquvho`  
**Scope:** read-only database access and owner trust-boundary investigation  
**Production writes:** none

## 1. Executive Decision

**NO-GO - DATABASE ACCESS OR OWNER TRUST BOUNDARY UNSAFE.**

The `dhoip_migrator` failure is now a credential-verification failure, not a missing-role or `NOLOGIN` failure:

- The role exists and is `LOGIN`.
- It is a direct `dhoip_owner` member with `ADMIN=false`, `INHERIT=false`, `SET=true`, matching the runner's required shape.
- The configured connection uses the correct project-qualified username, pooler host, port, database, and TLS mode.
- Authentication still fails with `password authentication failed for user "dhoip_migrator"`.
- `dhoip_app` connects successfully to the same pooler, so DNS, host, port, database, and basic routing are working.

The owner trust boundary is not safe:

- `dhoip_owner` has two direct members: `dhoip_migrator` and `postgres`.
- `postgres` has `ADMIN OPTION` on `dhoip_owner` and has `CREATEROLE`, `CREATEDB`, `REPLICATION`, and `BYPASSRLS`.
- `postgres` is **not** a superuser. Stage 9 incorrectly reported `SUPERUSER=true`; the current catalog shows `rolsuper=false`.
- `postgres` cannot directly `SET ROLE dhoip_owner` because its `SET` option is false, but its `ADMIN` option lets it grant owner to a new or existing role, and `CREATEROLE` lets it create that role. That is an owner-delegation path.
- `dhoip_migrator` has a standing `SET` membership, not a time-boxed migration-window grant.

The Production journal remains unreadable through an approved route.

## 2. ECC Activation Evidence

- `.opencode/ecc-install-state.json`: `schemaVersion: ecc.install.v1`, installed `2026-11-27T08:43:43.832Z`, target `opencode`.
- 327 skill directories, 19 agent files, 105 command files.
- Skills loaded: `database-migrations`, `security-review`, `verification-loop`, `production-audit`, `deployment-patterns`.
- Reviewers invoked: `database-reviewer`, `security-reviewer`, `architect`.

All three reviewers returned a result. None was unavailable. No reviewer recommendation was implemented.

## 3. Repository Identity and Integrity

### Current repository

- Root: `C:\Projects\DHOIP-V1.0-Worktree`
- Remote: `https://github.com/lokodijoshua/D-HOIP-HMS.git`
- Branch: `feature/hostinger-production-readiness`
- HEAD: `686f025220e8a25d0539b071920762004ee620c1`
- Entries: 110
- Modified: 34
- Untracked: 76
- Deleted: 0
- `git diff --check`: exit 0
- Stage 8 report: present
- Stage 9 report: present

This matches the Stage 8/9 worktree baseline. The candidate remains uncommitted.

### Separate Desktop worktree

`C:\Users\USER\Desktop\DHOIP Production` is a different Git worktree of the same remote:

- Branch: `feature/m2-stage-b-security-spike`
- HEAD: `8fb85980b5c7472f300433ae2ee1895d67784c76`
- Clean status
- Stage 8 report absent

It was not used, copied, merged, reset, or switched. The investigation remained in the Stage 8/9 worktree.

## 4. Production Target Verification

| Check | Result | Evidence |
|---|---|---|
| Project `hdxjlkhhvjdyrhmquvho` | `[VERIFIED]` active | `supabase projects list --output json` shows `ACTIVE_HEALTHY`, unlinked. |
| Pooler host/port | `[VERIFIED]` | Migration URL host `aws-0-eu-west-1.pooler.supabase.com`, port `5432`, database `postgres`, TLS `sslmode=require`. |
| Project-qualified migration username | `[VERIFIED]` | `dhoip_migrator.hdxjlkhhvjdyrhmquvho`. |
| Invalid project reference ending in `vbo` | `[VERIFIED]` not used | No connection or query. |
| `dhoip_app` read-only route | `[VERIFIED]` | Read-only transaction succeeded; `session_user=current_user=dhoip_app`. |
| `dhoip_migrator` route | `[BLOCKED]` | `password authentication failed for user "dhoip_migrator"`. |

No credential-bearing URL or password was printed.

## 5. Historical Successful Connection Evidence

The user's Stage 10 statement says an intermediate TLS connection succeeded using `dhoip_migrator.<project-ref>`, with `session_user=dhoip_migrator`, `SET ROLE dhoip_owner` succeeding, and five journal entries read.

Repository evidence is inconsistent:

- `[DOCUMENTED]` Stage 5 (2026-12-07) reported `dhoip_migrator` as `NOLOGIN`, not an owner member, with `(EAUTHQUERY) user not found in the database`.
- `[DOCUMENTED]` Stage 6 reported no owner-capable route, `dhoip_migrator` `NOLOGIN`, and no journal read.
- `[DOCUMENTED]` Stage 9 reported current `LOGIN` shape but `password authentication failed`; no successful journal read.
- `[UNVERIFIED]` The intermediate successful TLS/journal read is user-reported; no repository report contains the successful command output, timestamp, or secret-source identity.

The current state proves the role shape can change between stages, but it does not reproduce the successful connection. The journal's five-entry prefix is therefore still unverified.

## 6. Stage 9 Authentication Failure Analysis

### What is ruled out

- DNS/routing: `dhoip_app` connects to the same host/port/database.
- Wrong project/username: the username includes `hdxjlkhhvjdyrhmquvho`.
- TLS mode: `sslmode=require` is configured.
- Missing role: `dhoip_migrator` exists.
- `NOLOGIN`: `rolcanlogin=true`.
- Missing owner membership: direct membership exists with `admin=false, inherit=false, set=true`.
- Wrong membership options for the runner: options match the runner's expected shape.
- `rolvaliduntil`: current value is null (no expiry).

### Remaining hypothesis

The failure is at password verification:

- The password was never set when `LOGIN` was enabled.
- The stored password was rotated or replaced after the last successful use.
- The role was dropped/recreated and the password was lost.
- The local `.env.local` value is stale or from a different point in time.

A definitive distinction between "no password" and "wrong password" is not possible through `dhoip_app`; `pg_authid`/`pg_shadow` require elevated access. No password reset was attempted.

## 7. Current Authentication Test

`[BLOCKED]` `MIGRATION_DATABASE_URL` authentication failed with:

```text
password authentication failed for user "dhoip_migrator"
```

No Production session was established through that route. No `SET ROLE`, schema access, or journal read followed.

## 8. Authentication versus Authorization Matrix

| Condition | Result | Evidence |
|---|---|---|
| 1. Authentication as `dhoip_migrator` | `[BLOCKED]` | Password authentication failed. |
| 2. Session identity | `[BLOCKED]` | No session. |
| 3. Membership in `dhoip_owner` | `[VERIFIED]` | Catalog: direct member, `admin=false`, `inherit=false`, `set=true`. |
| 4. SET capability | `[INFERENCE]` static true; runtime untested | `set_option=true`; cannot authenticate to test. |
| 5. Schema access to `drizzle` | `[BLOCKED]` | No owner session; `dhoip_app` denied. |
| 6. Journal access | `[BLOCKED]` | No journal rows read. |
| 7. Runner identity compatibility | `[BLOCKED]` | Static role/membership shape matches; authentication and journal checks cannot complete. |

The failure is authentication/credential state, not a role/membership-shape mismatch.

## 9. Migration Journal Verification

- `[VERIFIED]` `drizzle.__drizzle_migrations` exists.
- `[VERIFIED]` The table is owned by `dhoip_owner`.
- `[BLOCKED]` `dhoip_app` has no SELECT on `drizzle`.
- `[BLOCKED]` No approved owner-capable session is available.
- `[BLOCKED]` The five-entry 0000-0004 prefix, hashes, timestamps, and ordering are unverified.
- `[INFERENCE]` Production schema is consistent with 0004: 17 application tables + 2 approved Stage B legacy tables; zero 0005 provisioning tables; no 0006 trigger; zero restrictive active-department policies; `system_admin` has 17 permissions.

No journal row was inserted, updated, or deleted.

## 10. Complete Recursive Owner-Membership Table

| Member | Granted role | Path | ADMIN | INHERIT | SET | LOGIN | SUPERUSER | CREATEROLE | CREATEDB | REPLICATION | BYPASSRLS |
|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `dhoip_migrator` | `dhoip_owner` | direct | false | false | true | true | false | false | false | false | false |
| `postgres` | `dhoip_owner` | direct | true | false | false | true | **false** | true | true | true | true |

- No other direct owner members were found.
- No transitive owner members beyond these two were found.
- No upward `dhoip_owner` memberships were found.
- `dhoip_owner`: NOLOGIN, NOSUPERUSER, NOBYPASSRLS, NOCREATEROLE, NOCREATEDB, NOREPLICATION.
- `dhoip_app` and `authenticated` are not owner members.
- Stage 9 incorrectly described `postgres` as SUPERUSER; current catalog says `rolsuper=false`. The trust risk remains due `ADMIN` + `CREATEROLE` + `BYPASSRLS`.

## 11. `postgres` Membership Analysis

`postgres` is direct owner member with `ADMIN OPTION=true`, `INHERIT=false`, `SET=false`.

What this permits:

- `ADMIN OPTION` allows it to grant or revoke `dhoip_owner` membership to/from another role. It can create a new login role (`CREATEROLE=true`) and grant that role owner membership. This is a persistent owner-delegation path.
- `BYPASSRLS=true` allows reading protected rows without owner membership.
- `SET=false` blocks direct `SET ROLE dhoip_owner` for its current membership, but does not prevent delegation or a new `SET=true` grant.
- `SUPERUSER=false` means it is not an all-powerful superuser, but it has enough authority to obtain owner control and bypass RLS.
- It has no password expiry reported (`rolvaliduntil` null).

This is not compliant with the repository design, which requires zero non-migrator owner members outside an approved bootstrap/window and prohibits retaining `postgres` ADMIN.

## 12. Proposed Least-Privilege Owner-Membership Policy

Investigation only; no change was executed.

1. `dhoip_owner` remains NOLOGIN, NOSUPERUSER, NOBYPASSRLS, NOCREATEDB, NOCREATEROLE, NOREPLICATION, and is a member of nothing.
2. `dhoip_app` remains runtime-only; no owner membership, no `drizzle` access. It continues to use `SET LOCAL ROLE authenticated`.
3. `dhoip_migrator` is a dedicated LOGIN with NOINHERIT, NOBYPASSRLS, NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION.
4. `dhoip_migrator` receives `dhoip_owner` only for a documented, time-boxed migration window with `ADMIN=false, INHERIT=false, SET=true`; the credential is stored in the approved secret store, never `.env.local`.
5. The window closes immediately after apply/verification: revoke the owner grant, verify zero owner members, set the role NOLOGIN if not needed, and rotate the password.
6. `postgres` must not retain `ADMIN` or `SET` on `dhoip_owner`; its owner grant and any implicit creator grant must be removed by a platform administrator with explicit approval.
7. If a platform administrator role is unavoidable for role DDL or schema grants, document it as a break-glass dependency with scope, operator, approval, and evidence. Do not use it as the migration runner identity.
8. The runner should gain an owner-graph audit and fail if any unexpected owner member, ADMIN option, or privileged delegation path exists.

Removing `postgres` ownership may require platform/superuser authority (`supabase_admin`) and is not assumed safe or self-service. It requires a separate approved change.

## 13. Migration Runner Compatibility

Runner requirements (`scripts/db/migrate.mjs`):

- `session_user = dhoip_migrator`.
- Initial `current_user = dhoip_migrator`.
- Not superuser.
- `dhoip_migrator`: LOGIN, NOINHERIT, NOBYPASSRLS, NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION.
- Exactly one direct membership: `dhoip_owner`, `ADMIN=false`, `INHERIT=false`, `SET=true`.
- `dhoip_owner`: NOLOGIN, NOBYPASSRLS, NOSUPERUSER, no create/replication.
- Then `SET ROLE dhoip_owner`; `current_user = dhoip_owner`; read journal; pending is `catalog.slice(journalRows.length)`.
- Advisory lock after pending computation; single transaction; generic final ownership verification.

Current static compatibility:

| Check | Result |
|---|---|
| Role exists, LOGIN, no bypass/create | `[VERIFIED]` |
| Direct owner membership exact | `[VERIFIED]` |
| Authentication | `[BLOCKED]` |
| `SET ROLE` runtime | `[INFERENCE]` possible but untested |
| Journal prefix | `[BLOCKED]` |
| Owner graph fully trusted | `[NO-GO]` `postgres` ADMIN member |
| Migration-specific postconditions | `[GAP]` runner does not assert 0005/0006 effects |

The runner also does not audit all owner members, so it would not reject the `postgres` delegation path. Migration execution is not compatible with the current Production trust state.

## 14. Reviewer Findings and Verdicts

### database-reviewer - NO-GO

- The migrator failure is credential-layer, not role-shape: role is LOGIN and membership matches the runner; host/port/db/TLS and username are correct; `dhoip_app` works on the same pooler.
- `dhoip_owner` direct members are `dhoip_migrator` and `postgres`; `postgres` has ADMIN, CREATEROLE, BYPASSRLS, and is not superuser.
- The standing migrator grant and undocumented role mutation are High risks.
- Journal denial is expected for `dhoip_app`; it is coupled to migrator authentication, not a separate ACL defect.
- Narrow credential re-establishment is GO WITH FIXES; full migration execution is NO-GO.

### security-reviewer - NO-GO

- Critical: standing `dhoip_migrator -> dhoip_owner` membership with unverified credential; current state is not time-boxed.
- Critical: `postgres` ADMIN on owner plus CREATEROLE/BYPASSRLS; can create a role and grant owner, or bypass RLS.
- High: privileged migration/bootstrap credentials in `.env.local`; local postgres pgpass entry is a control weakness.
- High: no audit trail/monitoring for privileged role/membership changes.
- Stage 9's SUPERUSER=true for `postgres` is incorrect; risk remains from ADMIN/CREATEROLE/BYPASSRLS.
- No evidence of active compromise in the repository, but the trust boundary is not compliant.

### architect - NO-GO

- Migration identity design is GO WITH FIXES; current Production state is NO-GO.
- Owner set violates S1/S2/S3/S4 sequence: two owner members (`postgres`, `dhoip_migrator`) instead of zero/one.
- 0005 prerequisites (provisioning roles, extensions USAGE) still fail.
- Runner static checks pass for the migrator shape but do not audit the owner graph and do not assert 0005/0006 postconditions.
- Required ordering: freeze artifacts; close current window; normalize owner set; satisfy prerequisites; rotate credential; reopen timed window; status/journal read; apply only with combined authorization; postcondition gate; close/revoke/rotate.

## 15. Exact Unresolved Blockers

1. **Migrator authentication:** password verification fails; credential state (unset/stale/rotated) is unresolved. No reset was attempted.
2. **Journal:** no owner-capable read; five-entry prefix and hashes unverified.
3. **Owner trust:** `postgres` has `ADMIN` + `CREATEROLE` + `BYPASSRLS`; `dhoip_migrator` has a standing owner grant; both violate the intended trust model.
4. **Mutation provenance:** Stage 5/6 to Stage 9/10 role changes are not documented or approved in the repository.
5. **Stage 9 0005 prerequisites:** `dhoip_provisioning_issuer` and `dhoip_provisioner` absent; `dhoip_owner` lacks `extensions` USAGE.
6. **Candidate:** exact execution artifact is uncommitted/unfrozen.
7. **Recovery:** PITR disabled; restore rehearsal waived; backup count changed from 8 to 7.
8. **Deployment:** signing keys, deployment identity, Hostinger/Clerk binding, and Staff Write env are absent/unverified.

## 16. Exact Read-Only Commands and Queries Executed

No credentials, URLs with passwords, or secret values are printed.

- `git rev-parse`, `git remote get-url`, `git status --porcelain`, `git diff --check`.
- `supabase projects list --output json`: confirmed `hdxjlkhhvjdyrhmquvho` active.
- `supabase backups list --project-ref hdxjlkhhvjdyrhmquvho --output json`: confirmed physical backup/PITR metadata.
- `psql` with `MIGRATION_DATABASE_URL` in a read-only transaction: authentication failed; no journal read.
- `psql` with `DATABASE_URL` as `dhoip_app` in a read-only transaction:
  - identity: database `postgres`, `session_user=dhoip_app`, `current_user=dhoip_app`, read-only.
  - `pg_roles` for `dhoip_migrator`, `dhoip_owner`, `postgres`, `dhoip_app`, `authenticated`, `service_role`.
  - recursive `pg_auth_members` for `dhoip_owner`.
  - `pg_has_role` membership/usage/set checks.
  - `pg_namespace`, `pg_extension`, `pg_proc`, `pg_policies`, `pg_trigger`, `pg_class` catalog checks.
  - `drizzle` journal access attempt from `dhoip_app`: denied (expected).
  - authenticated-RLS staff counts: returned zeros; not reliable and not treated as proof.
- `.env.local` inspected by key name and safe host/user/ref/TLS metadata only; values not printed.

## 17. Operations NOT Performed

- No Production migration, journal write, role change, membership change, grant, revoke, password reset, or credential rotation.
- No `postgres`, `supabase_admin`, or other elevated identity used for database queries.
- No `SET ROLE dhoip_owner` executed in Production.
- No administrator identity repair, Clerk relink, staff provisioning, or role assignment.
- No Clerk, Hostinger, or application configuration change.
- No source, migration, runner, journal, SQL, or test modification.
- No dependency installation.
- No commit, push, deploy, reset, clean, stash, or checkout.
- No backup restore, PITR change, or restore operation.
- No secret printed, logged, or written to the report.

## 18. Final Git/Worktree Integrity

Before investigation:

- Branch: `feature/hostinger-production-readiness`
- HEAD: `686f025220e8a25d0539b071920762004ee620c1`
- Entries: 110
- Modified: 34
- Untracked: 76
- Deleted: 0
- `git diff --check`: exit 0

After report creation:

- Branch: `feature/hostinger-production-readiness`
- HEAD: `686f025220e8a25d0539b071920762004ee620c1`
- Entries: 110
- Modified: 34
- Untracked: 76
- Deleted: 0
- `git diff --check`: exit 0
- Only new workspace artifact: this report.
- Desktop worktree not modified, copied, merged, reset, or switched.
- No Production changes occurred.

## Final Decision

`NO-GO - DATABASE ACCESS OR OWNER TRUST BOUNDARY UNSAFE`
