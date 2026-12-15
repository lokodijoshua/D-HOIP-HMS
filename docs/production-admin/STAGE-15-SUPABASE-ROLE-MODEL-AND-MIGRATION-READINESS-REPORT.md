# Stage 15 - Supabase Role Model and Migration Readiness Report

**Date:** 2026-12-09  
**Status:** **LOCAL IMPLEMENTATION GO â€” PRODUCTION NO-GO**  
**Repository:** `C:\Projects\DHOIP-V1.0-Worktree`  
**Branch:** `feature/hostinger-production-readiness`  
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`  
**Production project:** `hdxjlkhhvjdyrhmquvho`  
**Production changes:** none

## A. Executive decision

The Stage 14 owner-graph incompatibility is **confirmed and safely corrected locally**.

Stage 14 required exactly one `dhoip_owner` member and rejected every `postgres`/platform membership.
That was too strict for the documented Supabase bootstrap model. Supabase's current Knowledge Base
explains that PostgreSQL 16+ custom-role creation produces an ADMIN membership for `postgres`; the
bootstrap superuser `supabase_admin` is recorded as grantor; `INHERIT` and `SET` are false; `postgres`
cannot revoke that platform-granted membership. Stage 15 recognizes **only that exact record**, for the
exact approved custom roles, while preserving every other fail-closed check.

This is a trust-boundary correction, not isolation from the Supabase platform administrator.
`postgres` remains a trusted database administrator with `BYPASSRLS` and `CREATEROLE`; it can delegate
and can change its own membership options. The runner can detect catalog deviations at its checkpoints,
but it cannot prevent a trusted platform administrator from administering the database. The Production
security model must explicitly accept or reject that platform trust before execution.

**Local implementation:** GO, with all local tests passing and no CRITICAL/HIGH code finding in the
final ECC reviews.  
**Production readiness:** **NO-GO**. The outstanding items are governance, Production read-only
verification, prerequisites, and release approvals, not a local code workaround.

## B. ECC activation and historical evidence

ECC is active in OpenCode through `.opencode/opencode.json` and the ECC plugin. Installation evidence:

- ECC version: **2.2.3**
- Source commit: `4adeee6732a12d1540f49a4d50a38ce8c97f9a53`
- Schema: `ecc.install.v1`
- Installed: `2026-11-27T08:43:43.832Z`
- Profile: `full`
- Hook consent: `enabled`
- Installed surface: 19 agent files, 327 skill directories, 105 command files

Available ECC reviewers used:

- `database-reviewer`
- `security-reviewer`
- `architect`

All three were available and independently reviewed the final Stage 15 files. A separate
`code-reviewer` was not needed for the final pass; the database, security, and architecture reviewers
covered the changed surface.

Reports located and read in full:

- `C:\Projects\DHOIP-V1.0-Worktree\docs\production-admin\STAGE-13-TARGETED-BLOCKER-RESOLUTION-AND-MIGRATION-INTEGRITY-REPORT.md`
- `C:\Projects\DHOIP-V1.0-Worktree\docs\production-admin\STAGE-14-AUTONOMOUS-REMEDIATION-AND-READINESS-REPORT.md`
- Supporting: `STAGE-10-DATABASE-ACCESS-AND-OWNER-TRUST-REPORT.md`, `STAGE-11-MIGRATION-PREREQUISITE-AND-REMEDIATION-SPECIFICATION.md`, `STAGE-C1-LOCAL-REMEDIATION-AND-CANDIDATE-FREEZE.md`, and the Stage 8 combined migration report.

## C. Production facts versus local implementation

### C.1 Production facts supplied by the project owner

The project owner executed read-only SQL in the Supabase Production SQL Editor for
`hdxjlkhhvjdyrhmquvho` and supplied these results:

| Role | super | inherit | createrole | createdb | canlogin | replication | bypassrls |
|---|---:|---:|---:|---:|---:|---:|---:|
| `dhoip_migrator` | false | false | false | false | true | false | false |
| `dhoip_owner` | false | false | false | false | false | false | false |
| `postgres` | false | true | true | true | true | true | true |

Relevant membership records:

| Member | Granted role | Grantor | ADMIN | INHERIT | SET |
|---|---|---|---:|---:|---:|
| `dhoip_migrator` | `dhoip_owner` | `postgres` | false | false | true |
| `postgres` | `dhoip_owner` | `supabase_admin` | true | false | false |
| `postgres` | `dhoip_migrator` | `supabase_admin` | true | false | false |

Production server version recorded in earlier repository evidence: **PostgreSQL 17.12**. The
`pg_auth_members.inherit_option` and `set_option` columns used by the runner are therefore available.

### C.2 Official documentation

- Supabase KB, "Can't revoke a role membership granted by supabase_admin": confirms the PG16+
  creator-ADMIN membership, `supabase_admin` grantor, disabled `INHERIT`/`SET`, and the inability of
  `postgres` to revoke the platform row without the grantor.
- Supabase Postgres Roles guide: confirms `postgres` is the default administrative role and
  `supabase_admin` is an internal platform role.
- PostgreSQL 17 Role Membership: confirms `SET` and `INHERIT` are independent options, and that
  `SET ROLE` requires a chain of grants with `SET TRUE`.

### C.3 Source-code observations

- Stage 14 accepted only one `dhoip_owner` member and rejected any incoming member of
  `dhoip_migrator`.
- Stage 14 did not compare `grantor`, so it could not distinguish the documented Supabase bootstrap
  row from an arbitrary administrator-created row.
- Stage 14 did not permit a superuser-free platform-admin trust model.

### C.4 Local implementation and test facts

The Stage 15 disposable environment is **not** Supabase Production. It was initialized with
`supabase_admin` as the bootstrap superuser and a non-superuser `postgres` carrying the documented
Production attributes. This is the closest reproducible local model. The live suite passed 40 tests
with zero skipped tests; it did not contact a managed or Production database.

### C.5 Unverified assumptions and conflicts

- Earlier repository files state that `dhoip_migrator` is NOLOGIN and must remain disabled. The
  project owner's Stage 15 Production result says `rolcanlogin = true`. Stage 15 treats the supplied
  current result as the latest evidence, but this conflict must be rechecked read-only before any
  apply.
- The exact Production `created_at`/order of the five journal rows remains unverified.
- The Production read-only owner-graph query in Section I has not yet been run under the Stage 15
  policy.
- Restore rehearsal remains waived; Backup/PITR readiness is not established.
- The managed Supabase bootstrap implementation could change its grantor or options in a future
  provider update. The runner will fail closed; it will not silently broaden the exception.

## D. Stage 14 correction register

### D.1 What Stage 14 concluded

Stage 14 treated the `postgres` ADMIN path as a P0 normalization item:

- remove the `postgres` owner/admin path;
- remove the `postgres` membership in `dhoip_migrator`;
- leave only `dhoip_migrator -> dhoip_owner` (`ADMIN=false`, `INHERIT=false`, `SET=true`).

That conclusion was incomplete for a Supabase-managed database. It treated a documented platform
bootstrap record as an application-created delegation path.

### D.2 What the newer Production catalog established

The current Production catalog matches the documented Supabase bootstrap model:

- the application owner membership is exactly the Stage 14-required row;
- `postgres` has an ADMIN-only bootstrap membership on both custom roles, granted by
  `supabase_admin`;
- the bootstrap membership has `INHERIT=false` and `SET=false`;
- `postgres` remains a non-superuser but is an administrative principal with `CREATEROLE` and
  `BYPASSRLS`.

### D.3 Final interpretation

Stage 15 **supersedes Stage 14 H-14-01's removal requirement** with a narrower recognition rule:

1. The only non-platform `dhoip_owner` member must be `dhoip_migrator` with
   `ADMIN=false`, `INHERIT=false`, `SET=true`, grantor `postgres` or `supabase_admin`.
2. The exact Supabase bootstrap row may be present on `dhoip_owner` and `dhoip_migrator`:
   `member=postgres`, `grantor=supabase_admin`, `ADMIN=true`, `INHERIT=false`, `SET=false`.
3. The exact row is optional; an absent platform row is safe.
4. Any other member, grantor, option combination, duplicate exact row, incoming member of
   `dhoip_migrator`, or upward membership of `dhoip_owner` fails closed.
5. `postgres` is trusted as a platform database administrator. It is not isolated by this
   recognition rule. The risk acceptance is a separate human governance gate, not a claim made by
   the code.

H-14-01 is therefore **superseded/revised**, not silently closed. Removing the platform row remains
permitted only if the platform authority can do it and the resulting graph still satisfies the exact
model; it is no longer required solely because the platform row exists.

## E. Threat model: platform administrator, not application isolation

The following capabilities are distinct:

| Capability | App migrator membership | Supabase bootstrap row | Consequence |
|---|---|---|---|
| Inherit owner privileges | `INHERIT=false` | `INHERIT=false` | Neither path directly inherits. |
| `SET ROLE dhoip_owner` | `SET=true` | `SET=false` | `dhoip_migrator` can assume owner; `postgres` cannot directly. |
| Grant/revoke owner memberships | `ADMIN=false` | `ADMIN=true` | `postgres` can delegate and change the graph. |
| Administer/delegate migrator | `ADMIN=false` | `ADMIN=true` on `dhoip_migrator` | `postgres` can grant the migrator role or change its options. |
| Independent platform privileges | â€” | `CREATEROLE`, `BYPASSRLS`, `CREATEDB`, `REPLICATION` | `postgres` can already administer roles and bypass RLS. |

`postgres` can grant itself `SET` on `dhoip_migrator`, assume the migrator, and then reach
`dhoip_owner` through the migrator's `SET=true` grant. It can also grant itself or another role direct
access to `dhoip_owner`. These are consequences of the platform ADMIN row; they are not eliminated by
the runner. The runner's controls are:

- detect catalog deviations at preflight and post-apply checkpoints;
- reject any deviation it observes;
- refuse to run rather than silently accepting a different graph.

They are not a sandbox against a trusted database administrator. `supabase_admin` is a superuser and
is outside the application boundary entirely. Production approval must explicitly accept this for
PHI, or the architecture must change to a non-Supabase-administered database where that trust can be
enforced.

## F. Exact local changes

| ID | File | Change | Reason |
|---|---|---|---|
| F1 | `scripts/db/migration-owner-graph.mjs` | New exact owner-graph classifier | Accept only the app row and exact optional Supabase bootstrap rows; reject every deviation. |
| F2 | `scripts/db/migrate.mjs` | Queries now select grantor, run the classifier, verify effective SET/USAGE, and reject unexpected grantors/members/options | Close Stage 14's grantor-blind and platform-model gap without weakening the app boundary. |
| F3 | `scripts/db/migrate.mjs` | Post-apply owner-graph recheck after resetting to `dhoip_migrator`; `owner_graph` emitted on status/apply success | Detect graph changes during the migration window and make the accepted model auditable. |
| F4 | `scripts/db/migration-owner-graph.test.mjs` | 15 unit cases for accepted/rejected shapes | Deterministic coverage of the classifier. |
| F5 | `scripts/db/migration-owner-graph.live.test.mjs` | 10 live cases against a PG17 Supabase-shaped fixture | Prove exact acceptance and rejection on a real catalog. |
| F6 | `scripts/db/migrate-postcommit.test.mjs` | Loopback URL gate and admin/migration separation | Prevent destructive tests from contacting a non-loopback cluster. |
| F7 | `package.json` | `db:migrate:test` includes owner-graph unit/live and related suites | One regression command. |
| F8 | `.github/workflows/ci.yml` | PostgreSQL 17 service with `supabase_admin` bootstrap, exact fixture roles, loopback live migration tests | Prevent the live suite from silently skipping in CI. |
| F9 | `docs/03-delivery/SUPABASE_MIGRATION_RUNBOOK.md` | Exact platform exception, trust boundary, PG16+ and role prerequisites, post-apply recheck, 40-test evidence | Operator-facing correction. |
| F10 | `docs/03-delivery/SUPABASE_ROLE_AND_SECURITY_VALIDATION.md` | Owner/member/grantor query and expected platform records | Read-only validation alignment. |
| F11 | `database/LOCAL_TESTING.md` | Stage 15 fixture, 40-test requirement, new test files | Reproducibility. |

### F.1 Recorded hashes

Raw file hashes (SHA-256):

| File | SHA-256 |
|---|---|
| `drizzle/0005_second_admin_provisioning.sql` | `ef4cfb7ecce5df04dde0f828a10dcfecbc59759ac80e0aae144cdc081e3eb5ac` |
| `drizzle/0006_system_admin_permission_separation.sql` | `c9fe4e0b6cc2b1c15d25c1a13a65b68018c61711974124a2429da601978c8c5c` |
| `scripts/db/migrate.mjs` | `1d9c695e3ca5999ac23043c9b74b5d4199960f0fe1db77741e9c89cd174c5259` |
| `scripts/db/migration-owner-graph.mjs` | `b2a85fc5d0d71a52f559b0c336468074d025b94e50729c4c6cf37b761d91f2d5` |
| `scripts/db/migration-owner-graph.test.mjs` | `8375a3bcaaeaf384564a48229dda7ba647487ee6e372777fcf57829dc59cb533` |
| `scripts/db/migration-owner-graph.live.test.mjs` | `7bcdaa6ad790ff799849d67c4442715d1f75ceb33578c77365dfac60c7b2dbe3` |
| `scripts/db/migration-concurrency.test.mjs` | `fbaf641a427853b64d1351c057eb6f874b2635f007f0bd3ae887e34cf8c956d6` |
| `scripts/db/migrate-postcommit.test.mjs` | `f07a1d83b931fc0ca52fb06814e20fe52ceaefb6ff9f819a3ec1674fa344b8c8` |
| `scripts/db/approved-migrations.json` | `40f9422da1502cd965e5996d4c5a8b3e7f19854838ac4a62168e0e9fb459f251` |
| `package.json` | `17a17fe7eeb61d153401126ccad8f322506ec5b8afd7280c85a13d2dca2a52fc` |
| `.github/workflows/ci.yml` | `aacc3116f7745cdf1e26f7b92ec52ac2a3c0acb6679be405dcaa8772964692e0` |
| `docs/03-delivery/SUPABASE_MIGRATION_RUNBOOK.md` | `a9384bf59f8b8244291b3b2be8ec6d1891b364a9d7c596b5060a2e921b687bea` |
| `docs/03-delivery/SUPABASE_ROLE_AND_SECURITY_VALIDATION.md` | `3133f667ff860ede16fa30312ad2068990f58b28e8cfa7516386c7206f92ca6b` |
| `database/LOCAL_TESTING.md` | `b2d4e47b2be7cbca93659cd02766df8181be35a065945769eaf4a60069c41797` |

Canonical runner hashes (LF-normalized; the runner enforces these):

| Migration | Canonical SHA-256 |
|---|---|
| `0005_second_admin_provisioning` | `ef4cfb7ecce5df04dde0f828a10dcfecbc59759ac80e0aae144cdc081e3eb5ac` |
| `0006_system_admin_permission_separation` | `5fbfa5cc53a7bec885fdaf53745451de30bc097257a5600e4165583e65beacc0` |

`0006` raw bytes differ from its canonical hash because of line-ending normalization. Stage 14's
`c9fe4e0b...` entry was the raw-byte hash; it was not the runner approval value. Stage 15 records both
values explicitly so the freeze certificate cannot repeat that ambiguity.

The Stage 15 report's own checksum is recorded in the companion file
`STAGE-15-SUPABASE-ROLE-MODEL-AND-MIGRATION-READINESS-REPORT.sha256`, generated after this report is
finalized.

## G. Validation evidence

Environment: disposable PostgreSQL 17.12, initialized with `supabase_admin` as bootstrap superuser,
non-superuser `postgres` with the documented Production attributes, and the exact three membership
records. No managed or Production database was contacted.

| Command | Result |
|---|---|
| `node --check scripts/db/migrate.mjs` | PASS |
| `node --check scripts/db/migration-owner-graph.mjs` | PASS |
| `node --check` owner-graph/unit/live/postcommit test files | PASS |
| `npm run db:migrate:test` with live fixture | **40 passed, 0 failed, 0 skipped** |
| `npm run typecheck` | PASS |
| `npm test` | 18 files passed / 9 skipped; 110 tests passed / 52 skipped |
| `npm run build` | PASS |
| `git diff --check` | PASS |
| CI workflow fixture/live command | Added; not yet executed on GitHub |

Executed migration cases include:

- exact Supabase bootstrap rows accepted;
- bootstrap owner SET/INHERIT/ADMIN deviations rejected;
- bootstrap migrator SET/INHERIT/ADMIN deviations rejected;
- different platform grantor rejected by unit classifier;
- unexpected owner member rejected;
- unexpected migrator member rejected;
- upward owner membership rejected;
- app owner grantor/ADMIN/INHERIT/SET deviations rejected;
- duplicate exact bootstrap records rejected;
- two-runner serialization and stale-journal protection;
- held advisory lock timeout;
- post-commit verification failure reported as committed, not rolled back;
- the live status output includes
  `owner_graph=application_plus_exact_supabase_bootstrap`.

The disposable cluster was stopped and removed after the final test run; no test database remains.

## H. ECC final review disposition

### Database reviewer

- Final local implementation: **PASS**.
- No CRITICAL/HIGH code defect in the Stage 15 files.
- Confirmed exact platform recognition, app membership constraints, post-apply recheck, loopback
  gates, CI fixture, and 40-test arithmetic.
- Residual medium/low: older Vitest live suites lack the same loopback gate; post-apply
  `owner_graph` output lacks a direct parse assertion; concurrency suite depends on the documented
  fixture; legacy-table-only RLS final check.

### Security reviewer

- Final local implementation: **PASS with caveats**; no CRITICAL/HIGH code bypass.
- Production: **NOT VERIFIED/BLOCKED**. The review treated the older â€œmigrator NOLOGINâ€ assessment as
  current; the Stage 15 user-supplied Production result says `rolcanlogin=true`. This conflict is
  explicitly tracked in H-15-02 rather than silently resolved.
- Confirmed the platform-admin trust is real, not harmless: `BYPASSRLS` gives full PHI access,
  `CREATEROLE` and ADMIN permit delegation, and the runner cannot sandbox `postgres` or
  `supabase_admin`.
- Production requires explicit acceptance of that trust boundary, exact read-only Production graph
  verification, and the remaining prerequisites.

### Architecture reviewer

- Architecture is the right shape for Supabase managed PostgreSQL **only if** the platform-admin
  trust is recorded as an accepted risk; it is not an isolation mechanism.
- Local GO is defensible for the runner implementation.
- Production NO-GO is the only defensible production decision given the open risk acceptance,
  read-only verification, journal timestamp proof, candidate freeze, and unchanged prerequisites.
- Stage 14's â€œremove postgresâ€ instruction must be formally superseded by the Stage 15 risk
  disposition; otherwise the governing documents contradict each other.

## I. Human action register

| ID | Priority | Action | Why | Owner can perform? | Mutates Production? | Evidence |
|---|---|---|---|---|---|---|
| H-15-01 | P0 | Sign an explicit platform-admin trust acceptance: `postgres` and `supabase_admin` are trusted; `postgres` has BYPASSRLS/CREATEROLE and can delegate/assume owner; named risk owner, scope, expiry, monitoring, prohibited actions, revocation plan | The code cannot accept this risk on the hospital's behalf; Stage 13 required risk acceptance for this model | Yes, project/security owner | No | Signed decision recorded in the governance register/Stage 15 addendum |
| H-15-02 | P0 | Run the read-only Stage 15 Production query in Section J; send the exact output | Confirms current PG version, exact platform rows, `postgres` status, effective SET/USAGE, and resolves the LOGIN/NOLOGIN conflict | Yes, Supabase SQL Editor | No | Query output; all three membership rows and role attributes match |
| H-15-03 | P0 | Create `dhoip_provisioning_issuer` and `dhoip_provisioner` with exact attributes and zero memberships | 0005 precondition; required for second-admin issuance | Yes, as `postgres`/`supabase_admin` in SQL Editor | Yes | Role inventory matches 0005 |
| H-15-04 | P0 | Grant `dhoip_owner` USAGE on `extensions` and required HMAC/PGP execution; run the HMAC/PGP probe | 0005 runtime functions require it | Yes, SQL Editor with extension authority | Yes | Probes succeed as owner |
| H-15-05 | P0 | Freeze the candidate using canonical hashes; produce a signed hash certificate; correct Stage 14's raw/canonical 0006 ambiguity | Prevents applying an unreviewed or ambiguous candidate | Yes, release owner | No | Canonical certificate matches Section F |
| H-15-06 | P0 | Create/verify a pre-change backup or record a formal no-PITR/restore-waiver decision | Recovery confidence; PITR is disabled and restore rehearsal is waived | Yes, Supabase Dashboard | No (unless backup is created) | Backup identifier or signed waiver |
| H-15-07 | P0 | Execute the signing-key ceremony and store secrets outside the repository | Required by 0005 and provisioning | Yes, approved operator | Yes, when seeded | Key references; no secret in repo/logs |
| H-15-08 | P1 | Establish Clerk/Hostinger deployment identity, `STAFF_WRITE_*`, and runtime bindings | Session/admin deployment readiness | Yes, provider consoles | Yes, when deployed | Environment manifest; no secret exposure |
| H-15-09 | P1 | Reconcile the older Production assessment that says `dhoip_migrator` is NOLOGIN; if it is NOLOGIN, open an approved timed migration window | The runner requires LOGIN and a SET-only owner membership | Yes, SQL Editor/approval | Yes if enabled | Catalog row and timestamped window approval |
| H-15-10 | P1 | Execute the approved H1 administrator repair after 0005/0006 and verify the intended Clerk identity `user_3N1Up2TjRr4Vx6qPeRmRLcul` | Restore the intended System Administrator; identity mutation is sensitive | Yes, owner session | Yes | Preflight/repair/verify evidence |
| H-15-11 | P1 | Deploy the matching application and run controlled smoke tests | Confirm administrator-only access and clinical denial | Yes, deployment owner | Yes | Smoke evidence; no dual admin/clinical permissions |
| H-15-12 | P1 | Execute CI at least once and confirm 40 migration tests, not skips; add fail-on-skip if required | CI fixture is added but not yet observed | Yes, repository owner | No | Green CI run with 0 skipped |
| H-15-13 | P1 | Add/execute a read-only 0005/0006 postcondition verifier (permissions, trigger, policies, provisioning RLS) | Runner's generic final check does not prove the H1 security outcome | Yes, release engineer | No | Postcondition evidence |
| H-15-14 | P2 | Decide schema-creation transaction semantics and long-migration connection lifetime | Stage 14 residual; no Production duration evidence | Yes, release engineer | No | Written decision or timed rehearsal |
| H-15-15 | P2 | Reconcile/supersede the older `SUPABASE_PRODUCTION_SETUP_RUNBOOK.md` five-entry instructions with the seven-entry runbook | Prevents applying an obsolete migration set | Yes, documentation owner | No | Single authoritative runbook |

### Read-only Production query for H-15-02

Run in **Supabase Dashboard -> SQL Editor**. This is read-only; it changes no roles or data.

```sql
select current_database() as database,
       current_setting('server_version') as server_version,
       current_setting('server_version_num')::int as server_version_num;

select r.rolname as member,
       g.rolname as granted_role,
       grantor.rolname as grantor,
       am.admin_option,
       am.inherit_option,
       am.set_option
from pg_auth_members am
join pg_roles r on r.oid = am.member
join pg_roles g on g.oid = am.roleid
join pg_roles grantor on grantor.oid = am.grantor
where g.rolname in ('dhoip_owner', 'dhoip_migrator')
order by g.rolname, r.rolname, grantor.rolname;

select rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb,
       rolcanlogin, rolreplication, rolbypassrls
from pg_roles
where rolname in ('postgres', 'supabase_admin', 'dhoip_owner', 'dhoip_migrator')
order by rolname;

select pg_has_role('postgres', 'dhoip_owner', 'set') as postgres_can_set_owner,
       pg_has_role('postgres', 'dhoip_owner', 'usage') as postgres_uses_owner,
       pg_has_role('dhoip_migrator', 'dhoip_owner', 'set') as migrator_can_set_owner,
       pg_has_role('dhoip_migrator', 'dhoip_owner', 'usage') as migrator_uses_owner;

select rolname, rolcanlogin, rolsuper, rolbypassrls, rolcreaterole,
       rolcreatedb, rolreplication
from pg_roles
where rolname in ('dhoip_provisioning_issuer', 'dhoip_provisioner')
order by rolname;
```

Expected current graph under the Stage 15 policy:

- three rows exactly as supplied;
- `postgres` non-superuser, with the documented attributes;
- `postgres_can_set_owner=false`, `postgres_uses_owner=false`;
- `migrator_can_set_owner=true`, `migrator_uses_owner=false`;
- provisioning roles either both present with zero memberships or visibly absent (still blocked).

Do not paste passwords, connection strings, service keys, or signing keys into the response. Only the
query result grid is needed.

## J. Production sequence after all approvals

1. **Risk and evidence gate**
   - Record H-15-01 risk acceptance.
   - Run H-15-02 read-only query and reconcile the LOGIN/NOLOGIN conflict.
   - Freeze canonical hashes and candidate.

2. **Prerequisites**
   - Create provisioning roles; grant `extensions` usage/HMAC/PGP; verify.
   - Establish backup/PITR or signed waiver.
   - Complete the signing-key ceremony and deployment identity.
   - Record active staff/departments and journal timestamp/order evidence.

3. **Preflight**
   - Verify exact graph, roles, schemas, extensions, journal hashes and `created_at`/order.
   - Confirm one runner and a controlled maintenance/backward-compatible deployment state.
   - Confirm `MIGRATION_EXPECTED_DATABASE` and migration-only credential.

4. **Apply**
   - Run `--status`, then one `--apply` as `dhoip_migrator`.
   - The runner must report `owner_graph=application_plus_exact_supabase_bootstrap` and seven applied
     entries.
   - No concurrent runner; no Production `postgres` migration session.

5. **Postconditions and identity**
   - Verify 0005/0006 postconditions independently.
   - Run 02 deployment identity/Admin A protection, then 03 signing keys (or the approved order).
   - Run H1 admin repair while the owner-capable window is open; verify intended Clerk identity.

6. **Deploy and close**
   - Deploy matching app/runtime configuration; run admin/clinical smoke tests.
   - Confirm administrator access and clinical denial; monitor auth, journal, and audit events.
   - Revoke the temporary migration window and rotate/disable credentials.
   - Close only after all evidence is recorded.

## K. Final disposition

| Dimension | Disposition |
|---|---|
| Supabase role-model incompatibility | **Confirmed and corrected locally** for the runner |
| Local runner implementation | **GO** |
| Local test suite | **PASS** â€” 40 migration tests, 0 skipped |
| ECC database review | **PASS**, no CRITICAL/HIGH code finding |
| ECC security review | **PASS local with production caveats**; Production **NOT VERIFIED** |
| ECC architecture review | **Local GO conditional**; Production **NO-GO** |
| Production owner-graph readiness | **Pending H-15-01/H-15-02**; exact model is accepted by code |
| Provisioning-role readiness | **NO-GO** â€” roles absent/unverified |
| Extension privilege readiness | **NO-GO** â€” usage/HMAC/PGP not evidenced |
| Backup/PITR readiness | **NO-GO** â€” PITR disabled, restore waiver |
| Signing-key readiness | **NO-GO** â€” ceremony/custody not evidenced |
| Migration readiness | **NO-GO** â€” journal timestamps/order and candidate freeze incomplete |
| Administrator identity recovery | **NO-GO** â€” H1 package not executed; identity mutation prohibited |
| Deployment readiness | **NO-GO** â€” Clerk/Hostinger/Staff Write not verified |
| Production execution | **NOT AUTHORIZED** |
| Commit/push/deployment | **NOT PERFORMED** |

## L. User handoff

### Report paths

- Stage 15: `C:\Projects\DHOIP-V1.0-Worktree\docs\production-admin\STAGE-15-SUPABASE-ROLE-MODEL-AND-MIGRATION-READINESS-REPORT.md`
- Stage 14: `C:\Projects\DHOIP-V1.0-Worktree\docs\production-admin\STAGE-14-AUTONOMOUS-REMEDIATION-AND-READINESS-REPORT.md`
- Stage 13: `C:\Projects\DHOIP-V1.0-Worktree\docs\production-admin\STAGE-13-TARGETED-BLOCKER-RESOLUTION-AND-MIGRATION-INTEGRITY-REPORT.md`
- Additional supporting report: `C:\Projects\DHOIP-V1.0-Worktree\docs\production-admin\STAGE-12-PRODUCTION-PREREQUISITE-REMEDIATION-PLAN.md`

### Clipboard commands

Run these on the project owner's Windows machine after verifying the paths:

```powershell
Get-Content -LiteralPath "C:\Projects\DHOIP-V1.0-Worktree\docs\production-admin\STAGE-15-SUPABASE-ROLE-MODEL-AND-MIGRATION-READINESS-REPORT.md" -Raw | Set-Clipboard
```

```powershell
Get-Content -LiteralPath "C:\Projects\DHOIP-V1.0-Worktree\docs\production-admin\STAGE-14-AUTONOMOUS-REMEDIATION-AND-READINESS-REPORT.md" -Raw | Set-Clipboard
```

```powershell
Get-Content -LiteralPath "C:\Projects\DHOIP-V1.0-Worktree\docs\production-admin\STAGE-13-TARGETED-BLOCKER-RESOLUTION-AND-MIGRATION-INTEGRITY-REPORT.md" -Raw | Set-Clipboard
```

```powershell
Get-Content -LiteralPath "C:\Projects\DHOIP-V1.0-Worktree\docs\production-admin\STAGE-12-PRODUCTION-PREREQUISITE-REMEDIATION-PLAN.md" -Raw | Set-Clipboard
```

### Next single action

**Do not enable roles, migrate, seed keys, or deploy.** Run the read-only H-15-02 query in Section I
in the Supabase SQL Editor and send back the result grid. This resolves the current Production graph
and the LOGIN/NOLOGIN conflict before any mutating action.

No Production mutation is currently authorized by this report.

## M. Report checksum

The final report checksum is stored in:

`C:\Projects\DHOIP-V1.0-Worktree\docs\production-admin\STAGE-15-SUPABASE-ROLE-MODEL-AND-MIGRATION-READINESS-REPORT.sha256`

Compute or verify it with:

```powershell
(Get-FileHash -Algorithm SHA256 -LiteralPath "C:\Projects\DHOIP-V1.0-Worktree\docs\production-admin\STAGE-15-SUPABASE-ROLE-MODEL-AND-MIGRATION-READINESS-REPORT.md").Hash.ToLower()
```
