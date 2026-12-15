# Stage C1 — Local Production-Readiness Remediation and Candidate Freeze

## 1. Executive decision

**CONDITIONAL PASS** for the local remediation and candidate-freeze stage.

The local candidate is materially stronger and is ready for the next **external
read-only verification** stage, subject to the remaining governance and
operational blockers below. **Production migration and Production provisioning
remain NO-GO.** Local tests do not prove Production readiness.

Historical H1 blocker: at the Stage C1 freeze, the existing `system_admin` role
was seeded with all permissions, including clinical/patient-record read access.
The local H1 correction is now implemented in `0006_system_admin_permission_separation.sql`
and documented in `H1-GOVERNANCE-INVESTIGATION-AND-REMEDIATION.md`. Production
still requires an authorized migration apply and read-only verification; this
Stage C1 report remains the historical pre-H1 candidate record.

## 2. ECC activation and reviewers

Activated through actual tool output:

- Read `.opencode/instructions/INSTRUCTIONS.md`.
- Loaded skills: `tdd-workflow`, `security-review`, `database-migrations`,
  `verification-loop`, `deployment-patterns`, `production-audit`.
- Independent reviewers used:
  - **security-reviewer:** final re-review **GO**; no Critical/High finding;
    previous instance-binding, deprovisioned, issuer-boundary, key-conflict,
    preflight, environment-verifier, and GUC findings resolved.
  - **database-reviewer:** code-level C1 remediation **GO**; external candidate
    **NO-GO only because the C1 artifacts are intentionally uncommitted**, and
    Medium items M2–M4 remain as recorded. Its local DB suites were not run by
    the reviewer.
  - **architect:** **GO** for external read-only verification; no Critical/High
    mechanism defect. It recorded H1, the pre-existing system-admin permission
    policy conflict, and operational Medium items.

## 3. Initial preservation baseline

Recorded before edits:

- Branch: `feature/hostinger-production-readiness`
- HEAD: `686f025220e8a25d0539b071920762004ee620c1`
- Worktree entries: **88**
- Modified tracked files: **20**
- Untracked entries: **68**
- `git diff --check`: PASS
- Initial candidate `drizzle/0005_second_admin_provisioning.sql` raw/canonical
  SHA-256: `236a8448e19d6d79aa171d21e4a93e7d4b706596b8b710b5be13702368a519c4`
- Initial migration hashes:
  - `0000` `0479547a848314338ab156e07374514aacdb26e88f0b1c22863c6edd91310514`
  - `0001` `8ee07d2003c6e8a63792e2648f539bfa53ad8f3c1108d561130050ca3ee49cee`
  - `0002` `54d63ff7bdd2068011bbe4fa9c472c51a6e9a2e200d17ba231002bca97eabcb5`
  - `0003` `9f879f1f3b0540ae3a94a5952e771540ee3b2901524629317a09eb780e277702`
  - `0004` `64345d80337f948089a88e0bb1050d39292b3e6f3625977206d349b72b06789e`
  - `0005` `236a8448e19d6d79aa171d21e4a93e7d4b706596b8b710b5be13702368a519c4`
- Initial `scripts/db/approved-migrations.json` raw SHA-256:
  `6988bb0aa9af35ab7911ef0be4401309e632973118e082310f942c7778d1680b`
- Initial `drizzle/meta/_journal.json` raw SHA-256:
  `f1e3de74ac719aaa32f3cf9834f6dd9b6cb297ed1e5a52c411d143f664fbd380`
- Stage C report did not exist. Stage A working-tree artifacts were present but
  uncommitted/untracked.

No reset, clean, stash, checkout, overwrite, or unrelated reformat was used.

## 4. Stage C findings and disposition

| Stage C finding | Status |
|---|---|
| Clerk secret/publishable instance binding | **Corrected.** Issuer now fetches authenticated `/v1/instance` and `/v1/domains`; requires a production `ins_...` instance and the publishable-key host in that instance's domains; fails closed. |
| Deprovisioned/banned/locked/missing eligibility | **Corrected.** All three booleans are required; true, missing, or ambiguous primary email is rejected. |
| Caller identity override | **Corrected.** Attestation uses verified Clerk user/email/name; caller-supplied target identity is not authoritative. |
| Protected-admin session-revocation mutation | **Corrected.** Database guard rejects protected/active-admin targets; live test proves rejection and Admin A snapshot stability. |
| Production environment verifier | **Corrected.** Exact `DHOIP_RECEIPT_TOKEN_FILE`; expanded forbidden runtime set; staff-write key ID/format; destructive flags; tests added. |
| PGP readiness | **Covered by live test.** Owner-only PGP encrypt/decrypt round trip and unauthorized-role denial; migration prose no longer claims PGP is probed. |
| Post-commit runner semantics | **Corrected.** Runner distinguishes pre-commit failure from committed-then-verification failure; DB-backed regression test added and manually run. |
| Signing-key conflict handling | **Corrected.** `ensure_signing_key` accepts matching rows only; conflicting purpose/material/state fails closed; material reuse rejected; unauthorized execute denied. |
| Provisioner preflight/apply gate | **Corrected.** Requires found=true, state=`issued`, expected receipt ID and employee number; apply revalidates inside one transaction. |
| ACL/effective privilege drift | **Strengthened.** Live tests now cover schema usage/create, DELETE/TRUNCATE/REFERENCES/TRIGGER, PUBLIC ACLs, `SET ROLE`, and runtime membership. |
| Legacy bootstrap/relink | **Documented and bounded.** Second-admin runbook prohibits both; incident runbook requires separate owner containment; no public route found. |

Additional remediation from independent review:

- `staff_write` now checks `request.jwt.claim.sub` equals the signed actor subject.
- Reactivation requires a prior successful session-revocation record; service
  records revocation before reactivation.
- `provisioning_receipt_status` now returns receipt ID and employee number and
  checks environment binding.
- `search_path` post-condition is NULL-safe.
- Owner-membership check includes `authenticator`.
- `03` reads keys from protected `signing-keys.csv` via `\copy`, avoiding key
  material in SQL literals.
- `00/01/02/03` helper SQL sets `ON_ERROR_STOP`.
- Signed payloads are capped at 32 KB before JSON parsing.
- Key IDs are UUID-validated in issuer/environment checks.

## 5. Files modified and created

Tracked files modified in Stage C1 (22 total at freeze):

- `.github/workflows/ci.yml`
- `README.md`
- `docs/00-governance/CONFLICT_REGISTER.md`
- `docs/00-governance/STATUS_AND_APPROVAL.md`
- `docs/00-governance/V1_0_DECISION_AND_APPROVAL_REGISTER.md`
- `docs/03-delivery/HOSTINGER_PRODUCTION_DEPLOYMENT.md`
- `docs/03-delivery/PRODUCTION_CLERK_IDENTITY_RELINK_RUNBOOK.md`
- `docs/README.md`
- `drizzle/meta/_journal.json`
- `package.json`
- `scripts/db/approved-migrations.json`
- `scripts/db/migrate.mjs`
- `scripts/production-env-core.mjs`
- `scripts/production-env.test.mjs`
- `src/modules/clinical/server/service.live.test.ts`
- `src/modules/departments/server/service.live.test.ts`
- `src/modules/patient-registry/server/drizzle-repository.test.ts`
- `src/modules/staff/server/bootstrap.test.ts`
- `src/modules/staff/server/service.live.test.ts`
- `src/modules/staff/server/service.ts`
- `src/server/auth/staff-live.test.ts`
- `src/server/db/schema/index.ts`

New files created or finalized in this stage:

- `scripts/db/migrate-postcommit.test.mjs`
- `docs/production-admin/STAGE-C1-LOCAL-REMEDIATION-AND-CANDIDATE-FREEZE.md`
- `drizzle/0005_second_admin_provisioning.sql` (candidate, untracked)
- `drizzle/meta/0005_snapshot.json` (candidate, untracked)
- `scripts/db/migration-integrity.mjs` and test (existing candidate)
- `scripts/provisioning/` (issuer, provisioner, token-file, tests)
- `src/modules/staff/server/staff-write.ts` and test
- `src/server/db/schema/provisioning.ts`
- `src/server/provisioning/second-admin-provisioning.live.test.ts`
- `database/12-second-admin-provisioning/` package updates
- Documentation reconciliations in `docs/03-delivery/`.

All pre-existing unrelated worktree content was preserved.

## 6. Corrected behavior by defect

- **A — instance binding:** issuer requires authenticated `/instance` and
  `/domains` evidence; host must belong to the production instance.
- **B — eligibility:** deprovisioned/banned/locked true, missing booleans, or
  ambiguous primary email fail closed.
- **C — administrator protection:** `record_session_revocation` applies
  protected/active-admin guards; reactivation requires recorded revocation;
  app records revocation before reactivation.
- **D — verifier:** exact token variable, staff-write key UUID/format,
  provisioning/bootstrap/test secrets, and destructive flags checked.
- **E — PGP:** live owner-only round trip plus unauthorized-role denial.
- **F — runner:** post-commit failure message and test; no false rollback claim.
- **G — signing keys:** `ensure_signing_key` conflict/reuse handling; CSV copy
  avoids SQL key literals; runbook/README corrected.
- **H — provisioner:** preflight and in-transaction gate require issued state,
  receipt ID, and employee number.
- **I — ACLs:** effective privilege/membership tests added; migration checks
  include `authenticator`, NULL-safe `search_path`, and PUBLIC/ACL checks.
- **J — legacy paths:** second-admin and incident runbooks prohibit bootstrap
  and relink; no public provisioning route found.

## 7. Tests added and results

Unit/offline:

- `scripts/provisioning/issuance-core.test.mjs`: 12 tests, including instance
  binding, deprovisioned/missing fields, ambiguous email, caller override.
- `scripts/provisioning/provisioning-core.test.mjs`: 5 tests, including
  preflight state/receipt/employee gate.
- `scripts/production-env.test.mjs`: 9 tests.
- `scripts/db/migration-integrity.test.mjs`: 5 tests.
- `scripts/db/migration-policy.test.mjs`: 4 tests.
- `scripts/maintenance/relink-core.test.mjs`: 17 tests.

Database-backed, isolated PostgreSQL 17.12:

- `second-admin-provisioning.live.test.ts`: 9 tests.
- `staff/server/service.live.test.ts`: 9 tests.
- `staff/server/bootstrap.test.ts`: 3 tests.
- `server/auth/staff-live.test.ts`: 4 tests.
- `clinical/server/service.live.test.ts`: 3 tests.
- `departments/server/service.live.test.ts`: 3 tests.
- `patient-registry/server/drizzle-repository.test.ts`: 8 tests.
- **Total live suite: 39/39 passed.**
- `scripts/db/migrate-postcommit.test.mjs`: 1/1 passed with disposable DB
  environment; it creates and removes its own database.
- `03-signing-keys.sql` manual check: matching CSV accepted; conflicting key
  material failed with `22023`.

## 8. Full command results and exit codes

| Command | Result |
|---|---|
| `npm run typecheck` | PASS, exit 0 |
| `npm test` | 92 passed, 48 skipped, exit 0 |
| `npm run provision:test` | 20/20, exit 0 |
| `npm run db:migrate:test` | 9 pass / 1 skipped (post-commit env-gated), exit 0 |
| `npm run test:production-env` | 9/9, exit 0 |
| `npm run maintenance:test` | 17/17, exit 0 |
| `npm run build` | PASS, exit 0 |
| Live suite (7 files) | 39/39, exit 0 |
| Post-commit test with disposable env | 1/1, exit 0 |
| `git diff --check` | PASS, exit 0 |
| `node scripts/db/migrate.mjs --print-hashes` | PASS, exit 0 |

## 9. Database isolation evidence

- Private PostgreSQL **17.12** cluster initialized under `%TEMP%` on loopback
  port `55433`.
- Fresh databases used: `dhoip_stagec1`, `dhoip_stagec1b`, `dhoip_stagec1c`,
  `dhoip_stagec1d`, `dhoip_stagec1e`, `dhoip_stagec1f`.
- No Production, staging, Hostinger, Supabase, or shared database URL used.
- Test URLs were explicit disposable local URLs. Destructive tests gated by
  `ALLOW_DESTRUCTIVE_DB_TESTS=1`, non-production environment, and distinct
  admin/test URLs.
- Cluster and databases were removed after verification.

## 10. Migration integrity and final hashes

- Final `0005` canonical/raw SHA-256:
  `ef4cfb7ecce5df04dde0f828a10dcfecbc59759ac80e0aae144cdc081e3eb5ac`
- `scripts/db/approved-migrations.json` contains exactly that hash and no
  `0005` aliases.
- Journal contains the `0005` entry with `when=1796614980676`.
- Fresh apply: 6 applied, 0 pending, 23 application tables.
- Second apply: 6 applied, 0 pending, no reapplication.
- `0000`–`0004` were not modified.
- `--print-hashes` agrees with the approval manifest.

## 11. Reviewer findings and resolutions

- **Security reviewer:** final **GO**; no Critical/High. Low observations:
  `00` ON_ERROR_STOP initially missing (corrected), key uniqueness not indexed
  (recorded as Medium), helper-function tail assertions partial, owner trust
  boundary documented.
- **Database reviewer:** code-level **GO**; external candidate **NO-GO only
  because the C1 artifacts remain intentionally uncommitted**. Medium residuals:
  no unique index on `signing_keys.key_hex` (function-level check only), partial
  post-apply drift detection, read-side RLS GUC trust, and live suites not run
  in CI.
- **Architect:** **GO** for external read-only verification. H1: the
  `system_admin` role inherited all clinical/PHI permissions at Stage C1 time.
  This historical finding was subsequently addressed locally by migration
  `0006` and the H1 report; Production apply/verification remains outstanding.

## 12. Remaining blockers

1. **H1 governance policy conflict (locally corrected):** migration `0006`
   removes non-administrative grants from `system_admin`, adds an
   anti-escalation trigger, and enforces active-department RLS. Production
   provisioning remains NO-GO until `0006` is applied and verified under an
   authorized change, and the H1 report's blockers are cleared.
2. **Candidate is intentionally uncommitted.** The verifier must use the exact
   working-tree snapshot and final hashes, not `HEAD`; the tracked files and
   untracked Stage A/C1 files must be frozen/committed by an authorized
   maintainer outside this stage.
3. **Production evidence remains unavailable:** Hostinger deployment, intended
   Supabase project, real Clerk instance/user, pgcrypto PGP on target, role
   graph, and backup/PITR/restore are unverified.
4. **Medium residuals:** no DB unique index on signing key material; post-apply
   drift detection partial; pre-existing read-side RLS GUC trust; signing keys
   stored plaintext at rest under owner control; live DB suites not in CI;
   schema/migration drift risk from `.enableRLS()` only.
5. **No Production migration or provisioning is authorized.**

## 13. Final worktree integrity and preservation comparison

- Original baseline: 88 entries, 20 modified tracked, 68 untracked.
- Final post-report count: **92 entries**, **22 modified tracked**, **70
  untracked**. The original entries remain present. No reset, clean, stash,
  checkout, commit, push, merge, or deployment occurred.
- Final `git diff --check`: PASS.
- Unrelated pre-existing `.opencode/` and `DHOIP-*.txt` artifacts remain
  untouched.
- The report file is new and untracked until an authorized maintainer stages it.

## 14. No Production action

Confirmed:

- No Production or staging database connection.
- No migration applied to Production.
- No Clerk Dashboard/user/key change.
- No employee, role, receipt, or signing key created in Production.
- No Hostinger/Supabase/Vercel/GitHub/deployment setting changed.
- No commit, push, merge, pull request, or deployment.
- Existing Vercel Admin A untouched.
- All database work was in a disposable local PostgreSQL 17.12 cluster, now
  removed.

## 15. Candidate readiness for the next external evidence stage

**CONDITIONAL PASS** for external **read-only** verification.

The local code candidate is test-backed, hash-consistent, and free of confirmed
Critical/High implementation defects in the reviewed second-admin lifecycle.
Proceed only to external read-only verification of the intended Hostinger,
Supabase Production, Clerk Production, and backup/recovery evidence.

Production migration and provisioning remain **NO-GO** until H1 `0006` is
applied and verified under an authorized change, Production access evidence,
backup/PITR/restore readiness, and the candidate-freeze/commit process are
complete. The local H1 correction does not establish Production state.
