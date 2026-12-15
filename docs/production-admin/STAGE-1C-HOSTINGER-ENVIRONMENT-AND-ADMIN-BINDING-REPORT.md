# D-HOIP Production Stage 1C: Hostinger Environment and Administrator Binding

**Date:** 2026-12-07
**Repository/worktree:** `C:\projects\DHOIP-V1.0-Worktree` (worktree of `lokodijoshua/D-HOIP-HMS`)
**Branch:** `feature/hostinger-production-readiness`
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`
**Domain:** `https://dare2caremedhub.com/`
**Scope:** read-only evidence gathering only
**Production changes / DB access / migrations / provisioning / deploys:** none

**Reports read before investigation:** `docs/production-admin/STAGE-1-PRODUCTION-ACCESS-AND-IDENTITY-REPORT.md`, `docs/production-admin/STAGE-1B-CONNECTED-PROVIDER-VERIFICATION.md`.

**ECC:** activated from `.opencode/instructions/INSTRUCTIONS.md`; loaded `ecc-guide`, `verification-loop`, `security-review`, `production-audit`, `deployment-patterns`, `database-migrations`. Reviewer prompts applied read-only (see §9).

---

## 1. Executive Result

**BLOCKED (with partial evidence).**

Stage 1C's decisive unknowns are **not** resolved:

- The **Supabase project reference configured for the live Hostinger application**
  could not be obtained. **[BLOCKED]**
- The **existing Production administrator's role assignment** could not be
  verified. **[BLOCKED]**
- The **Hostinger deployment commit/branch** is not exposed by the platform. **[BLOCKED]**

What *was* newly confirmed, directly from the live Hostinger build surface:

- The live `dare2caremedhub.com` runtime is a **Next.js application served by
  Hostinger**, and its compiled client bundle embeds a Clerk **`pk_live_`**
  publishable key that decodes to **`clerk.dare2caremedhub.com`**, and it loads
  `clerk-js` from `https://clerk.dare2caremedhub.com/...`. This confirms the
  **Clerk Production instance** binding at the build level, not just at redirect
  time. **[OBSERVED]**
- The live bundle contains **no Supabase reference at all**, consistent with the
  documented design that the app uses a server-side `DATABASE_URL` and does not
  ship `NEXT_PUBLIC_SUPABASE_URL`. **[OBSERVED]**

Because the two items the stage was created to resolve (Supabase ref, admin
authorization) remain blocked, Stage 1C is **not complete**. **Do not proceed to
Stage 2.**

---

## 2. Hostinger Application Identity and Deployment Evidence

| Check | Result | Evidence |
|---|---|---|
| Hostinger integration / CLI / MCP available | **No** | No Hostinger MCP server in tool catalog; `hostinger`, `hpanel`, `hapi` not installed. `[OBSERVED]` |
| Read-only hPanel dashboard | **Blocked** | Playwright navigation to `https://hpanel.hostinger.com/` → `net::ERR_BLOCKED_BY_CLIENT`. `[OBSERVED]` |
| Website/app associated with the domain | **Hostinger runtime** | Live HTTPS response: `platform: hostinger`, `panel: hpanel`, `Server: hcdn`, `x-hcdn-request-id`, `x-hcdn-cache-status`. `[OBSERVED]` |
| Is it a deployed Next.js app? | **Yes** | `x-powered-by: Next.js`, `x-nextjs-cache`, `x-nextjs-prerender`, `x-matched-path`; app shell `<title>D-HOIP \| Hospital overview</title>`. `[OBSERVED]` |
| Deployment currently active | **Active runtime** (domain serves it); hPanel status unknown | Live `307`/`301`/`200` responses from `hcdn`. `[OBSERVED]` / `[BLOCKED]` |
| Separate Production vs staging environments | **Unknown** | No Hostinger dashboard/API. `[BLOCKED]` |
| Environment configuration readable | **No** | No Hostinger access. `[BLOCKED]` |
| Configured repository / branch / commit | **Unknown** | Not exposed by Hostinger publicly. `[BLOCKED]` |
| Latest successful deployment + timestamp | **Unknown** | Not exposed by Hostinger publicly. `[BLOCKED]` |

**Public build-surface probe (read-only):** Requesting
`https://dare2caremedhub.com/favicon.ico` returns the Next.js not-found page with
the application shell. From that shell and its chunks:

- Clerk browser bundle URL: `https://clerk.dare2caremedhub.com/npm/@clerk/clerk-js@6/dist/clerk.browser.js`; Clerk UI: `https://clerk.dare2caremedhub.com/npm/@clerk/ui@1/dist/ui.browser.js`. `[OBSERVED]`
- An inlined `pk_live_…` value (public) decodes to **`clerk.dare2caremedhub.com$`** (domain shown only; key not reproduced). `[OBSERVED]`
- `supabase` string count in shell + fetched chunks: **0**. `[OBSERVED]`

**Environment-variable inspection (names/identifiers only):**

| Variable | Finding | Label |
|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Configured; live mode; instance host `clerk.dare2caremedhub.com` | `[OBSERVED]` (via build output) |
| `CLERK_PUBLISHABLE_KEY` | Cannot read server-side value | `[BLOCKED]` |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` / Clerk routing vars | Not determinable; live redirect targets the Account Portal `accounts.dare2caremedhub.com` | `[OBSERVED]` redirect; variable values `[BLOCKED]` |
| `NEXT_PUBLIC_SUPABASE_URL` | Not present in public bundle; server-side value not readable | `[BLOCKED]` |
| `SUPABASE_URL` | Not readable | `[BLOCKED]` |
| Server-side Supabase service credential configured? | Cannot determine; app uses direct `DATABASE_URL` per design | `[BLOCKED]` |

No credential, token, secret, or connection string was read, used, or printed.

---

## 3. Hostinger Deployment Commit and Branch

- **Deployment commit on Hostinger: `[BLOCKED]`.** Hostinger exposes no public
  deployment metadata, and hPanel/API is inaccessible. No commit SHA, branch, or
  release identifier was observed in the live build surface (no `7e234a6…`,
  `GIT_COMMIT`, or build-manifest pointer present). `[OBSERVED]`
- **Branch: `[BLOCKED]`.**
- **Do not equate the GitHub commit with the deployed commit.** GitHub `main` HEAD
  is `7e234a6a2127f59fe4815fb8f8456fc7ea65d96d` (2026-12-05) and is the *reported*
  deployment commit (`[DOCUMENTED]`), but the Hostinger-hosted commit is
  unverified.
- A non-authoritative local-artifact check was performed and **rejected** as
  evidence: the live chunk `794-268803444e87b940.js` and CSS
  `a5c2c29c57e69823.css` also exist in the worktree `.next`, but the live
  `main-app-5dcf03ed…js` and `542-8d5a3b…js` do **not** — so the local build and
  the live build are not the same build. `[OBSERVED]` This neither confirms nor
  refutes `7e234a6`; commit remains `[BLOCKED]`.

**Conclusion:** deployed application version is **not verifiable** from available
evidence. Exact source of any deployment-version claim would have to be the
Hostinger hPanel/API deployment record.

---

## 4. Supabase Project-Reference Identification and Comparison

**Access path:** Supabase CLI `2.119.0`, authenticated, metadata only. No Supabase
MCP active. **No PostgreSQL connection and no SQL executed.**

[OBSERVED] Current visible projects:

| Ref | Org ID | Status | Region | Created (UTC) | Linked | Production label? |
|---|---|---|---|---|---|---|
| `hdxjlkhhvjdyrhmquvho` | `pxvkdzzkljgosiznplxr` | `ACTIVE_HEALTHY` | `eu-west-1` | 2026-11-20T21:42:29Z | false | **None** |
| `rrlfkcemzecazkxqleei` | `ibzjsynsingajreysyuf` (`dare2caredev`) | `ACTIVE_HEALTHY` | `eu-west-1` | 2026-11-25T17:24:44Z | false | **None** |

[OBSERVED] `kzdnjygxwmmndkkqfbfp` (the only project recorded in Stage 1/H1) is
**not present** in the current listing. Project display names are the owner's
email-derived default and are redacted; names are not identity proof.

**Comparison requested by the task:**

| Candidate | Observed in account? | Bound to live Hostinger app? | Basis |
|---|---|---|---|
| `hdxjlkhhvjdyrhmquvho` | Yes | **Cannot determine** | No Hostinger env access |
| `rrlfkcemzecazkxqleei` | Yes | **Cannot determine** | No Hostinger env access |
| `kzdnjygxwmmndkkqfbfp` | No (absent) | **Cannot determine** | Absent from current listing |

**Result:** configured Production Supabase ref = **matches neither candidate /
cannot be determined**. `[BLOCKED]` The live client bundle has no Supabase
reference, so the ref is not derivable from the app surface; it exists only in
server-side environment configuration. No project was selected by name, org name,
or presence.

Server-side Supabase service credential: **not observed, not accessed**. `[BLOCKED]`

---

## 5. Clerk Instance Consistency

| Check | Result | Evidence |
|---|---|---|
| Clerk MCP management tools | **Unauthorized** | `clerk_whoami` / `clerk_list_applications` → `Unauthorized`; resources enumerate only. `[OBSERVED]` |
| Clerk CLI | Authorized, linked | CLI `4.4.0`; application `Dare2care HMS` (`app_3MOMLreG0oWttCFFTd3NT9jYCrB`). `[OBSERVED]` |
| Production instance | `ins_3MbDsPEwS87upGBniorGeqKmeNN` | `clerk apps list`. `[OBSERVED]` |
| Development instance | `ins_3MOMLsH5T13L8dayr2xlRYIAxJE` (key decodes to `innocent-garfish-5389.clerk.accounts.dev`) | `[OBSERVED]` |
| Production custom domain | `dare2caremedhub.com` (`dmn_3MbDsTe5Q0iBQPegwj6mqPGakEq`); Frontend API `clerk.dare2caremedhub.com`; Account Portal `accounts.dare2caremedhub.com` | `GET /platform/applications/…/domains`. `[OBSERVED]` |
| Live Hostinger build uses this instance | **Yes** | `pk_live_` in live build decodes to `clerk.dare2caremedhub.com`; Clerk JS loaded from that host; signed-out redirect to `accounts.dare2caremedhub.com`. `[OBSERVED]` |
| Vercel deployment uses it | **No** (no Clerk config at all) | Vercel alias `/sign-in` renders "set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`…". `[OBSERVED]` |

**Conclusion:** the Clerk Production instance configured for the live Hostinger
application is **positively identified** and consistent across
CLI metadata, DNS, build artifact, and runtime redirect. `[OBSERVED]`

---

## 6. Production Administrator Identity and Authorization Evidence

### Clerk Production user inventory (read-only; personal data redacted)

[OBSERVED] Production instance has **2** users (`total_count = 2`):

| # | Clerk user ID | Created (UTC) | Last active (UTC) | Banned | Public/unsafe metadata role keys | Orgs |
|---|---|---|---|---|---|---|
| 1 | `user_3N1Up2TjRr4Vx6qPeRmRLculJLF` | 2026-12-04T19:57:26Z | 2026-12-06T17:02:52Z | false | **none** | none |
| 2 | `user_3N6n66eGf6WytaZ1avfoC6pbjcX` | 2026-12-06T16:56:45Z | 2026-12-06T16:56:45Z | false | **none** | none |

No email address, phone number, name, or profile data is reproduced here.

### Where application authorization actually lives

[DOCUMENTED]/[OBSERVED from source and migrations] Authorization is **database-side**,
not Clerk metadata:

- Identity: `dhoip.employees.clerk_user_id` (a **UNIQUE** index — one Clerk user
  per employee row) matched against the Clerk JWT subject.
- Active gate: `dhoip.employees.status = 'active'`.
- Role: `dhoip.employee_roles` (revoked_at null) → `dhoip.roles.key`.
- Permissions: `dhoip.role_permissions` → `dhoip.permissions`.
- Administrator role key: **`system_admin`** ("System Administrator"), seeded in
  `drizzle/0002_optimal_human_robot.sql`, which is inside the reported deployed
  commit range `0000–0004`.
- In `0002`, `system_admin` is granted **all** seeded permissions (the
  "17-permission administrator baseline" noted in Stage 1); the six-permission
  separation is in `0006`, which is **not** part of `7e234a6`.

**Therefore:** a Clerk dashboard label, Clerk user metadata, or mere existence of
a Clerk user **cannot** establish application administrative authority. None of
the two Production users carries any role/permission metadata. `[OBSERVED]`

### Administrator determination

- Whether the Production instance has users: **yes, 2**. `[OBSERVED]`
- Which user(s) hold `system_admin`: **UNVERIFIED** — requires reading the
  `dhoip.employees` → `dhoip.employee_roles` rows, which is database access that
  this stage does not authorize. `[BLOCKED]`
- Multiple administrators: **unknown** (`[BLOCKED]`).
- Distinguish existing vs newly provisioned administrator: **not authoritative**.
  `[INFERRED]` only, from creation order: user `…CulJLF` predates the deploy
  (2026-12-04) and is the more recently active; user `…pbjcX` was created after
  the deploy (2026-12-06) with no later activity. This ordering is suggestive but
  does **not** prove which row is mapped as `system_admin`.

**Administrator identity status: UNVERIFIED.** `[BLOCKED]` The stable Clerk user
IDs present are recorded above; their authorization is not.

---

## 7. Provider Consistency Matrix

| Plane | Observed | Identity / value | Consistency | Label |
|---|---|---|---|---|
| Hostinger runtime | Next.js served by `hcdn`, `platform: hostinger` | domain host = Hostinger | Confirmed host | `[OBSERVED]` |
| Hostinger deployment commit | not exposed | unknown | Unverified | `[BLOCKED]` |
| GitHub `main` | HEAD commit | `7e234a6a2127f59fe4815fb8f8456fc7ea65d96d` | Reported deploy commit | `[OBSERVED]` / `[DOCUMENTED]` |
| GitHub CI | `D-HOIP CI` success on `7e234a6…` | — | Build passed | `[OBSERVED]` |
| Clerk Production | build + CLI + DNS | `ins_3MbDsPEwS87upGBniorGeqKmeNN`, `clerk.dare2caremedhub.com` | **Consistent with live build** | `[OBSERVED]` |
| Clerk administrator | 2 users, no role metadata | IDs in §6 | Role assignment unverified | `[BLOCKED]` |
| Supabase (configured for Hostinger) | not derivable; no public ref | matches neither/unknown | Unverified | `[BLOCKED]` |
| Supabase candidates | `hdxj…`, `rrlf…` healthy; `kzdn…` absent | — | Neither bound | `[OBSERVED]` / `[BLOCKED]` |
| Vercel | separate deployment `d-hoip-hms.vercel.app`, no Clerk config | not the host | **Not used as Hostinger evidence** | `[OBSERVED]` |
| Migrations | `7e234a6` = `0000–0004`; `0005`/`0006` local only | not deployed (presumed) | Do not assume applied | `[OBSERVED]` / `[BLOCKED]` live DB state |

---

## 8. Exact Unresolved Blockers

1. **Hostinger hPanel/API read-only access** — needed to name the website/app, the
   subscription, branch/commit, deployment timestamp, active status, staging
   separation, and env-var *references* (no values). `[BLOCKED]`
2. **Supabase Production ref binding** — needed evidence: the host of the
   deployed `DATABASE_URL` (or `NEXT_PUBLIC_SUPABASE_URL` if set), expressed only
   as the project ref, or an owner-signed statement. Until then the ref **cannot
   be matched** to `hdxjlkhhvjdyrhmquvho`, `rrlfkcemzecazkxqleei`, or the absent
   `kzdnjygxwmmndkkqfbfp`. `[BLOCKED]`
3. **Administrator authorization** — needed evidence: read-only rows from
   `dhoip.employees` (`clerk_user_id`, `status`) joined to `dhoip.employee_roles`
   → `dhoip.roles.key = 'system_admin'`, or an authorized read-only verification
   in the app. `[BLOCKED]`
4. **Deployed application version** — needed evidence: Hostinger deployment
   record, or an exposed build identifier. `[BLOCKED]`

No access was bypassed; no secret was pulled from browser storage, local config,
process environment, logs, or undocumented APIs.

---

## 9. Security and Database Reviewer Findings

**security-reviewer (read-only):**

- No Critical findings. No secret, token, connection string, or key value is in
  this report; Clerk publishable material is represented only by its decoded
  host; Supabase display names/owner email are redacted.
- **Process finding (Low, remediated):** a `clerk api … --include` call wrote a
  response `Set-Cookie` header (a Clerk API session cookie) to a transient local
  scratch file and console buffer. The scratch file was deleted immediately; the
  value was not used, stored, or reproduced. Recommend never using `--include`
  for these reads.
- The untracked `DHOIP-SUPABASE-PRODUCTION-ADMIN-ACCESS-ASSESSMENT.txt` remains
  untrusted/unusable: it claims a "Production database" session but never names
  the target ref.
- Public client bundle exposure is expected and non-secret (`pk_live_` is a
  publishable key; the Supabase ref, if it were public, is an identifier).

**database-reviewer (read-only):**

- **Critical:** Production Supabase project is still not positively identified;
  no database connection, query, or SQL may be made. Do not select a project by
  name, org, or presence.
- Live DB migration state is **unknown**; `0005`/`0006` are local-only and must
  not be assumed applied or deployed.
- Administrator authorization cannot be asserted from Clerk; it requires the DB
  role rows, which are out of scope for this stage.

**architect (read-only):**

- Hostinger runtime and Vercel deployment are distinct; the Vercel deployment is
  not evidence of Hostinger's configuration and is Clerk-unconfigured.
- Clerk Production binding is confirmed at the build level; the Supabase binding
  is the remaining environment-level gap, gated on Hostinger env access.

---

## 10. Explicit No-Write / No-Database Statement

**No Production database connection occurred.** No PostgreSQL connection was
opened, no Supabase SQL Editor was used, no SQL/query was executed, and no
migration, rehearsal, backup, or restore was performed.

No Hostinger, Clerk, Supabase, Vercel, GitHub, DNS, or application configuration
was modified. No Clerk user was created, invited, modified, promoted, demoted,
relinked, or impersonated. No deployment, redeploy, restart, or rebuild occurred.
No credential, token, or secret was created, rotated, or revoked. No secret value
was printed or written.

The only file created by this stage is this report.

---

## 11. Before-and-After Git Status Comparison

Baseline captured before investigation; final captured after report creation.

| Metric | Before | After |
|---|---|---|
| HEAD | `686f025220e8a25d0539b071920762004ee620c1` | `686f025220e8a25d0539b071920762004ee620c1` |
| Branch | `feature/hostinger-production-readiness` | `feature/hostinger-production-readiness` |
| Status entries (porcelain lines) | 104 | 104 |
| Modified (tracked) | 31 | 31 |
| Untracked | 73 | 73 |
| Deleted | 0 | 0 |
| `git diff --check` | OK (clean) | OK (clean) |

The new report lives under the already-untracked `docs/production-admin/`
directory, so the untracked entry count is unchanged. No tracked file was
modified, and no reset/clean/stash/checkout/commit/push was run. Pre-existing
modified, untracked, and ignored files were preserved.

---

## 12. Final Gate

**Stage 1C: BLOCKED. Do not proceed to Stage 2.**

Established: live host = Hostinger; live build → Clerk Production
`ins_3MbDsPEwS87upGBniorGeqKmeNN`; Hostinger app is a Next.js deployment.

Not established (blockers preserved): Supabase project ref configured for
Hostinger; the `system_admin` administrator's stable identity + authorization;
Hostinger deployment commit/branch/version; Hostinger production-vs-staging
layout.

To close Stage 1C, provide read-only Hostinger environment/deployment evidence
(ref host only, no values) and authorized read-only role-row evidence (or a
signed owner statement) binding exactly one Clerk user ID to `system_admin`. No
Stage 2 action is authorized.
