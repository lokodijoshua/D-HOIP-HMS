# D-HOIP Production Stage 1B: Connected Provider Verification

**Date:** 2026-12-07
**Repository/worktree:** `C:\projects\DHOIP-V1.0-Worktree` (worktree of `lokodijoshua/D-HOIP-HMS`)
**Branch:** `feature/hostinger-production-readiness`
**HEAD:** `686f025220e8a25d0539b071920762004ee620c1`
**GitHub `main` HEAD:** `7e234a6a2127f59fe4815fb8f8456fc7ea65d96d` (2026-12-05)
**Domain under test:** `https://dare2caremedhub.com/`
**Scope:** read-only identity and hosting verification
**Production changes / DB access / migrations / deploys:** none performed

---

## 1. Executive Result

**PARTIAL.**

The connected providers resolve part of the Stage 1 blockade, and this stage
overrides the earlier assumption that the domain is merely "a Hostinger
property":

- **Actual application host — identified: Hostinger.** [OBSERVED] The live HTTPS
  response for `dare2caremedhub.com` carries `platform: hostinger`,
  `panel: hpanel`, `Server: hcdn`, and `x-hcdn-*` headers, and the runtime is a
  Next.js app (`x-powered-by: Next.js`) fronted by Clerk middleware. DNS
  (`hermes/artemis.dns-parking.com`, Hostinger anycast A/AAAA, `www` →
  `*.cdn.hstgr.net`) agrees. [OBSERVED]
- **Clerk Production instance — identified:** application `Dare2care HMS`
  (`app_3MOMLreG0oWttCFFTd3NT9jYCrB`), production instance
  `ins_3MbDsPEwS87upGBniorGeqKmeNN`, bound to custom domain
  `dare2caremedhub.com` with Frontend API `clerk.dare2caremedhub.com` and Account
  Portal `accounts.dare2caremedhub.com`. The live app redirects signed-out
  traffic to `https://accounts.dare2caremedhub.com/sign-in`. [OBSERVED]
- **Vercel/Hostinger distinction — resolved:** the domain is served by Hostinger,
  not Vercel. Vercel hosts a *separate* deployment of the same project at
  `d-hoip-hms.vercel.app`, and that deployment is **not configured with Clerk**
  (it renders a fail-closed "set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`…" page).
  [OBSERVED]
- **Intended Production Supabase project — NOT positively identified.** Two
  projects are visible and neither is authoritatively labeled D-HOIP Production;
  the previously observed `kzdnjygxwmmndkkqfbfp` is no longer visible to the
  current CLI identity. [OBSERVED] / [BLOCKED]
- **Existing administrator environment — NOT identifiable.** The Vercel
  environment has no Clerk configuration, and Hostinger environment/identity
  mapping is inaccessible read-only. [BLOCKED]

Because the Supabase Production binding and the administrator environment are
not positively identified, the Stage 1B exit criteria are **not fully met**.
Result: **PARTIAL**. **Do not proceed to Stage 2.**

---

## 2. ECC Activation and Reviewer Outcomes

### Activation

ECC is installed and active in this worktree:

- `.opencode/instructions/INSTRUCTIONS.md` — present and read.
- `.opencode/ecc-install-state.json` — present.
- `.opencode/opencode.json` — present (no active project `mcp` section).
- Surface: **327** skill directories, **19** agent files, **105** command files.

Loaded skills: `ecc-guide`, `verification-loop`, `security-review`,
`production-audit`, `deployment-patterns`, `database-migrations`.

### Reviewer passes (read-only; no edits, no execution against Production)

**security-reviewer** (`security-review` skill):

- No Critical findings.
- Low: provider metadata observed during enumeration contains personal data —
  Supabase project display names and the authenticated account are the owner's
  email address. These are redacted in this report and must not be copied into
  any tracked artifact.
- Low: the public Vercel alias serves a misconfiguration page that names missing
  environment variables (`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`).
  Variable *names* only; no values. Informational, not a secret disclosure.
- Low: `clerk config pull` wrote production instance configuration to a
  session-temp path outside the repository. It contains no secret keys in the
  observed top-level fields, but it must be deleted at session end (see §11).
- The untracked `DHOIP-SUPABASE-PRODUCTION-ADMIN-ACCESS-ASSESSMENT.txt` remains
  quarantined/untrusted: it claims a read-only "Production database" session but
  never names the target project reference, so it is **not** cited as Production
  identity evidence.

**database-reviewer** (`database-migrations` skill):

- Critical: the intended Production Supabase project is still not positively
  identified; no project may be selected by name or presence. **No database
  connection is authorized.**
- Confirms commit `7e234a6` contains migrations `0000`–`0004` only; later local
  `0005`/`0006` are not part of the deployed commit and must not be applied.

**architect** (`code-architect` lens + `production-audit`):

- Environment separation is now observed, not assumed: Hostinger is the runtime
  for `dare2caremedhub.com`; Vercel runs a separate, Clerk-unconfigured
  deployment. They must not be conflated.
- The Hostinger runtime is tied by domain to the Clerk production instance, but
  its database binding (`DATABASE_URL`, server-side) is not observable without
  Hostinger environment access, so the Supabase binding remains unproven.
- No administrator identity can be established read-only.

Reviewer verdict: **PARTIAL — host and Clerk production resolved; Supabase
Production, Hostinger internals, Vercel environment, and administrator identity
remain blocked.**

---

## 3. Supabase Project Identity Evidence

**Access path:** Supabase CLI `2.119.0`, authenticated; read-only metadata only
(`whoami`, `orgs list`, `projects list`). No Supabase MCP tools are active in
this session. **No PostgreSQL connection and no SQL were executed.**

[OBSERVED] Authenticated CLI identity: the owner account (email redacted).

[OBSERVED] Organizations visible:

| Organization ID | Organization name |
|---|---|
| `pxvkdzzkljgosiznplxr` | account default org (email-derived name redacted) |
| `ibzjsynsingajreysyuf` | `dare2caredev` |

[OBSERVED] Projects visible (`supabase projects list --output json`):

| Ref | Org ID | Status | Region | Created (UTC) | Linked | Identified as D-HOIP Production? |
|---|---|---|---|---|---|---|
| `hdxjlkhhvjdyrhmquvho` | `pxvkdzzkljgosiznplxr` | `ACTIVE_HEALTHY` | `eu-west-1` | 2026-11-20 21:42:29 | false | **No** — no explicit Production label |
| `rrlfkcemzecazkxqleei` | `ibzjsynsingajreysyuf` | `ACTIVE_HEALTHY` | `eu-west-1` | 2026-11-25 17:24:44 | false | **No** — no explicit Production label |

Both project display names are the owner's email-derived default name (redacted);
neither is named "D-HOIP Production". Display names are not identity proof.

[OBSERVED] **Discrepancy with prior stages:** `kzdnjygxwmmndkkqfbfp` (the only
project reported visible in Stage 1 / H1) is **not present** in the current CLI
listing. `hdxjlkhhvjdyrhmquvho` (previously recorded as the local/development
Stage B target) **is** now visible. This indicates the earlier listing was made
under a different credential/profile context, or project membership changed.
Either way, the current account sees a different project set, which further
weakens any prior identity inference.

[OBSERVED] Legacy context: the quarantined untracked assessment text records a
direct `postgres` connection to *some* project but never names the reference; it
is not usable as Production identity evidence.

**Identity assessment:** [DOCUMENTED] The application uses direct PostgreSQL via
`DATABASE_URL` (server-side); `NEXT_PUBLIC_SUPABASE_URL` is documented as unused.
Therefore the deployed Supabase project cannot be read from the public client
bundle. Because Hostinger environment values are inaccessible (§7), neither
`hdxj…` nor `rrlf…` can be positively bound to the live deployment. Selecting one
by name, org name (`dare2caredev`), or presence is prohibited and would be unsafe.

**Conclusion:** `[BLOCKED]` — intended Production Supabase project **not**
positively identified. Metadata access to two candidate projects is not
Production authorization.

---

## 4. Vercel Project and Deployment Evidence

**Access path:** Vercel CLI `63.1.2` — **logged out**. No Vercel MCP tools active.
Public GitHub API and public HTTP metadata used where possible. No project,
domain, or environment setting was changed.

[OBSERVED] `vercel whoami` → "Logged out"; `vercel teams ls` / `vercel project ls`
→ "No existing credentials found".

[OBSERVED] GitHub commit status for `7e234a6…` (public API):

| Field | Value |
|---|---|
| context | `Vercel` |
| state | `success` |
| description | `Deployment has completed` |
| target_url | `https://vercel.com/joshua-…-projects/d-hoip-hms/HxF5bpBprmtQ89LWq5TKbdi3pZkU` (owner surname partially redacted) |
| created_at | `2026-12-05T15:12:25Z` |

[OBSERVED] GitHub Deployments API (`/deployments`) returns `[]` — the Vercel
status is a commit status, not a GitHub Deployment record, so it carries **no
environment field** (no "production" vs "preview" indicator).

[OBSERVED] The project's public alias `https://d-hoip-hms.vercel.app/` is live and
returns `Server: Vercel`, `X-Powered-By: Next.js`, `X-Vercel-Id`, and `307` →
`/sign-in`. `[INFERRED]` This is the project's production alias (the canonical
`<project>.vercel.app` host).

[OBSERVED] The Vercel `/sign-in` page is a fail-closed configuration page whose
text instructs the operator to "Set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and
`CLERK_SECRET_KEY`". It contains no Clerk host, no `pk_test_`/`pk_live_`, and no
Supabase reference. **The served Vercel deployment has no Clerk configuration.**

[BLOCKED] Authoritative Vercel project/environment data (deployment list,
environment type, domain assignment, env scopes) requires an authenticated Vercel
API/dashboard, which is unavailable (CLI logged out; no MCP).

**Answers to the Stage 1B Vercel questions:**

- Accessible team/project: `[OBSERVED]` project path `joshua-…-projects/d-hoip-hms`
  (from commit status); full team list `[BLOCKED]`.
- Deployment for `7e234a6`: `[OBSERVED]` a successful Vercel status exists, created
  2026-12-05T15:12:25Z.
- Does that status equal the actual Production deployment? `[BLOCKED]` — the
  status proves a build/deploy completed, not the environment, and the domain is
  **not** served by Vercel (§6). Treat it as "another deployment environment"
  until Vercel access proves otherwise.
- Production domain aliases: `[BLOCKED]` (no API). `d-hoip-hms.vercel.app` is the
  only observed Vercel alias.
- Is `dare2caremedhub.com` assigned to this Vercel project? `[OBSERVED]` No — the
  domain resolves to and is served by Hostinger, with no Vercel headers.

---

## 5. Clerk Application / Instance Evidence

**Access path:** Clerk MCP is connected (resources enumerate) but management tools
return `Unauthorized`. Clerk CLI `4.4.0` is authenticated and linked. Read-only
platform endpoints and `config pull` were used. **No Clerk user, role, session,
setting, or key was changed; no secret key was retrieved or printed.**

[OBSERVED] `clerk whoami`:

| Item | Value |
|---|---|
| Application | `Dare2care HMS` — `app_3MOMLreG0oWttCFFTd3NT9jYCrB` |
| Development instance | `ins_3MOMLsH5T13L8dayr2xlRYIAxJE` |
| Production instance | `ins_3MbDsPEwS87upGBniorGeqKmeNN` |
| Resolved via | git common dir (linked) |

[OBSERVED] Production instance publishable key (`pk_live_…`, public) decodes to
Frontend API host **`clerk.dare2caremedhub.com`**. Development key (`pk_test_…`)
decodes to `innocent-garfish-5389.clerk.accounts.dev` (Clerk development domain).

[OBSERVED] `GET /platform/applications/app_3MOML…/domains` returns one domain:

| Field | Value |
|---|---|
| Domain ID | `dmn_3MbDsTe5Q0iBQPegwj6mqPGakEq` |
| Name | `dare2caremedhub.com` |
| Frontend API | `https://clerk.dare2caremedhub.com` |
| Account Portal | `https://accounts.dare2caremedhub.com` |
| Created | 2026-11-25T12:42:59Z |
| Updated | 2026-12-06T12:14:17Z |

[OBSERVED] Required DNS records for the production domain are present and resolve
(see §6): `clerk` → `frontend-api.clerk.services`, `accounts` →
`accounts.clerk.services`, plus `clkmail` and DKIM records under
`*.hyvgoo45tujm.clerk.services` and `_dmarc` TXT.

[OBSERVED] The **live Hostinger app** redirects signed-out requests to
`https://accounts.dare2caremedhub.com/sign-in` with
`x-clerk-auth-status: signed-out` and
`x-clerk-auth-reason: session-token-and-uat-missing`. This binds the deployed
runtime to the production instance above.

**Clerk conclusions:**

- D-HOIP Development instance: `ins_3MOMLsH5T13L8dayr2xlRYIAxJE`. `[OBSERVED]`
- D-HOIP Production instance: `ins_3MbDsPEwS87upGBniorGeqKmeNN`. `[OBSERVED]`
- The Hostinger application is configured to use that Production instance.
  `[OBSERVED]` (Clerk middleware redirect + domain-bound `pk_live`, not
  Hostinger env inspection).
- The Vercel deployment does **not** use a separate Clerk instance — it has **no**
  Clerk configuration. `[OBSERVED]`

---

## 6. DNS and Domain Evidence

All values `[OBSERVED]` via system resolver and public HTTP (read-only).

**Authoritative DNS**

- NS: `hermes.dns-parking.com`, `artemis.dns-parking.com` (Hostinger nameservers).
- Apex `A`: `77.37.53.204`, `77.37.83.59`.
- Apex `AAAA`: `2a02:4780:23:8d3b:d63b:c31:8d68:8c39`,
  `2a02:4780:33:c6dc:80e2:925e:62f6:fc47`.
- Apex `CNAME`: none (type SOA returned); apex also carries no Vercel target.
- `www` `CNAME` → `www.dare2caremedhub.com.cdn.hstgr.net`
  → `A` `93.127.179.77`, `91.108.98.238`; `AAAA` `2a02:4780:32:…`, `2a02:4780:33:…`.

**Clerk hostnames**

- `clerk.dare2caremedhub.com` → `frontend-api.clerk.services` →
  `worker.clerkprod-cloudflare.net`.
- `accounts.dare2caremedhub.com` → `accounts.clerk.services` →
  `worker.clerkprod-cloudflare.net`.
- `clkmail.dare2caremedhub.com` → `mail.hyvgoo45tujm.clerk.services`.
- `clk._domainkey…` → `dkim1.hyvgoo45tujm.clerk.services`;
  `clk2._domainkey…` → `dkim2.hyvgoo45tujm.clerk.services`.
- `_dmarc.dare2caremedhub.com` TXT = `v=DMARC1; p=none;`.

**HTTP metadata**

| Request | Result |
|---|---|
| `https://dare2caremedhub.com/` | `307` → `https://accounts.dare2caremedhub.com/sign-in?redirect_url=…`; `platform: hostinger`, `panel: hpanel`, `Server: hcdn`, `x-hcdn-cache-status: DYNAMIC`; `x-clerk-auth-status: signed-out`; `x-clerk-auth-reason: session-token-and-uat-missing` |
| `http://dare2caremedhub.com/` | `301` → `https://dare2caremedhub.com/`; `platform: hostinger`, `Server: hcdn` |
| `https://www.dare2caremedhub.com/` | `307` → Clerk account portal; `platform: hostinger`, `Server: hcdn` |
| `https://dare2caremedhub.com/favicon.ico` | `404`; `x-powered-by: Next.js`, `platform: hostinger`, `x-nextjs-*` |
| TLS certificate (apex) | Let's Encrypt, CN `dare2caremedhub.com`, valid to 2027-04-03 |

**Interpretation:** [OBSERVED] The domain is served by a Hostinger CDN/hosting
edge running a Next.js application, and auth is enforced by Clerk's production
instance via `accounts.dare2caremedhub.com`. No Vercel indicators appear on the
domain. Per the Stage 1B caution, DNS/headers are corroborating — not sole —
proof, but here they are consistent with every other signal (Hostinger `hcdn`,
Hostinger NS, `cdn.hstgr.net` `www`).

---

## 7. Hostinger Hosting Evidence / Manual Verification Blocker

- Hostinger integration/CLI available? `[OBSERVED]` **No** — no Hostinger MCP
  tools and no `hostinger`/`hpanel`/`hapi` CLI in this session.
- Host identity for the domain: `[OBSERVED]` **Hostinger** (response headers and
  DNS, §6).
- Exact Hostinger subscription/application, environment variables, deployment
  history, configured repo/branch, and deployed commit: `[BLOCKED]` without
  hPanel/API read-only access.

**Manual hPanel verification still required** (user, no credentials requested):

1. Identify the hosting subscription that contains D-HOIP.
2. Determine whether `dare2caremedhub.com` is a **Web App** application or only a
   domain/DNS property.
3. Review the application deployment history.
4. Review the configured Git repository and branch.
5. Record the deployed commit/release identifier.
6. Confirm whether the domain is instead connected to a Vercel deployment (the
   external evidence says it is **not**; hPanel is the tie-breaker).

Read-only evidence that would resolve the Supabase binding without exposing
values: confirm whether the app's `DATABASE_URL` host is
`db.hdxjlkhhvjdyrhmquvho.supabase.co` or `db.rrlfkcemzecazkxqleei.supabase.co`,
and the `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` mode (`pk_live_…` expected).

---

## 8. Deployment Commit Reconciliation

| Source | Commit / Identifier | Timestamp | Environment | Evidence |
|---|---|---|---|---|
| GitHub `main` HEAD | `7e234a6a2127f59fe4815fb8f8456fc7ea65d96d` | 2026-12-05T15:11:30Z (commit) | repository | `[OBSERVED]` public GitHub API `/git/ref/heads/main` |
| GitHub Actions `D-HOIP CI` (run 25) | `7e234a6…` | created 2026-12-05T15:11:34Z, success | CI | `[OBSERVED]` |
| GitHub status "Vercel" | `7e234a6…` | 2026-12-05T15:12:25Z, success | Vercel (env unspecified) | `[OBSERVED]` |
| Vercel deployment (alias `d-hoip-hms.vercel.app`) | built from `7e234a6…` per status | 2026-12-05 | Vercel, Clerk-unconfigured | `[OBSERVED]` status + HTTP; environment type `[BLOCKED]` |
| Hostinger deployed commit | unknown | unknown | Hostinger (runtime host of domain) | `[BLOCKED]` |
| Reported deployment commit | `7e234a6…` | 2026-12-05 | presumed Hostinger | `[DOCUMENTED]` user report + GitHub |
| Local remediation migrations | `0005`, `0006` (untracked working tree) | later | not deployed | `[OBSERVED]` |

**What the domain actually serves:** `[OBSERVED]` a **Hostinger** Next.js runtime
(with Clerk production auth) — not Vercel, not "another provider", not an
unverified destination. The exact Hostinger-hosted commit is `[BLOCKED]`, so it
is **not proven** to be `7e234a6`; it is `[INFERRED]` likely `7e234a6` because
that is `main` HEAD and the reported deployment commit, but this must be
confirmed in hPanel.

**Migrations at `7e234a6`:** `[OBSERVED]` `drizzle/meta/_journal.json` at that
commit lists `0000`–`0004` only (idx 0–4), and the tree contains
`drizzle/0000…0004` with no `0005`/`0006`. The local worktree additionally holds
`drizzle/0005_second_admin_provisioning.sql` and
`drizzle/0006_system_admin_permission_separation.sql` (untracked, uncommitted,
undeployed). `[OBSERVED]` **These later remediation migrations are not part of the
deployed commit and were not applied or deployed.**

---

## 9. Existing Vercel Administrator Environment Identifiability

**Not identifiable.** `[BLOCKED]`

- The observed Vercel deployment (`d-hoip-hms.vercel.app`) is fail-closed with no
  Clerk configuration, so it cannot be the "existing administrator environment"
  under the production Clerk instance. `[OBSERVED]`
- Vercel CLI is logged out and no Vercel MCP is active, so environment scopes,
  env vars, and any prior admin mapping cannot be inspected. `[BLOCKED]`
- No employee/administrator identity mapping was read or changed. `[OBSERVED]`

The Hostinger administrator environment is likewise not identifiable: the
deployed runtime uses the production Clerk instance, but the specific
administrator user and its identity mapping are not observable read-only.

---

## 10. Exact Unresolved Blockers

1. **Hostinger read-only access (hPanel/API)** to confirm subscription, Web App
   vs domain-only status, deployment history, Git repo/branch, deployed
   commit/release, and env-var *references* (no values). `[BLOCKED]`
2. **Supabase Production identity** — two candidate refs
   (`hdxjlkhhvjdyrhmquvho`, `rrlfkcemzecazkxqleei`), neither authoritatively
   labeled; previously observed `kzdnjygxwmmndkkqfbfp` no longer visible. Need an
   owner-signed statement naming ref + org + environment. `[BLOCKED]`
3. **Supabase↔Hostinger binding** — which ref the deployed `DATABASE_URL`
   targets. `[BLOCKED]`
4. **Vercel authenticated access** — deployment environment (production vs
   preview), domain assignment, and env scopes. `[BLOCKED]`
5. **Administrator identity/environment** — no verifiable mapping in either
   Vercel or Hostinger. `[BLOCKED]`

Non-blocking observations to retain: the domain host (Hostinger) and Clerk
Production instance are now positively identified.

---

## 11. Operations Explicitly Not Performed

- No PostgreSQL connection, SQL, query, migration, migration rehearsal, backup,
  or restore.
- No Supabase link/unlink, project mutation, or secret retrieval.
- No Vercel project link, domain change, env change, deploy, redeploy, restart,
  or rebuild.
- No Clerk user, organization, role, session, metadata, application, instance, or
  key change; no relink; no secret key retrieval.
- No DNS, hosting, HTTP, or environment-setting change.
- No repository working-tree change to tracked files; no commit, push, merge,
  reset, clean, stash, or checkout.
- No credential, token, or secret creation/rotation/revocation.
- No secret, password, token, private key, connection string, or full environment
  value was printed. Supabase refs/org IDs, Clerk app/instance IDs, and the
  decoded (public) publishable-key host are identifiers, not secrets.
- Personal data (owner email appearing in account/project names) was redacted.

The only file created by this stage is this report. Session-temp scratch files
(`vercel-signin.html`, `clerk-prod-config.json`) were created outside the
repository and are deleted at session end.

---

## 12. Final Recommendation

**Stage 1B status: PARTIAL. Do not proceed to Stage 2.**

Exit-criteria scorecard:

| Criterion | Result |
|---|---|
| Actual application host identified | **PASS** — Hostinger `[OBSERVED]` |
| Intended Production Supabase project positively identified | **FAIL** — `[BLOCKED]` |
| Clerk Production instance positively identified | **PASS** — `ins_3MbDsPEwS87upGBniorGeqKmeNN` `[OBSERVED]` |
| Deployed app tied to correct Supabase + Clerk | **PARTIAL** — Clerk `[OBSERVED]`; Supabase `[BLOCKED]` |
| Vercel/Hostinger distinction resolved | **PASS** — Hostinger serves domain; Vercel separate/unconfigured `[OBSERVED]` |
| Existing administrator environment identifiable | **FAIL** — `[BLOCKED]` |

Next permitted actions (all read-only):

1. Obtain an owner-signed Supabase Production identity statement (ref, org,
   environment, region, owner, tenant), and a written disposition of
   `hdxjlkhhvjdyrhmquvho`, `rrlfkcemzecazkxqleei`, and the now-absent
   `kzdnjygxwmmndkkqfbfp`.
2. Obtain Hostinger hPanel/API read-only confirmation of the deployed commit and
   of the env-var *hosts* (Supabase ref, Clerk key mode) without values.
3. Authenticate Vercel read-only to confirm the deployment environment and
   whether any domain is assigned.
4. Only after the Supabase ref is bound to the Hostinger deployment: proceed to
   authorized Stage 2 database inspection. **Do not apply `0005`/`0006` or any
   migration.**
