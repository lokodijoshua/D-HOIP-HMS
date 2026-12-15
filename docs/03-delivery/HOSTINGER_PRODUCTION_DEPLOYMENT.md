# D-HOIP Hostinger production deployment

This runbook prepares the existing D-HOIP application for Hostinger with the
existing Supabase production database and the Clerk Production instance. It does
not deploy anything and does not change Vercel.

## 1. Verified build compatibility

| Item | Value |
|---|---|
| Local Node.js | v24.22.3 |
| CI Node.js | 24.22.3 |
| Hostinger target Node.js | 22 LTS (minimum Next.js requirement is 20.9.0) |
| Local npm | 11.19.1 |
| Next.js | 16.4.6 |
| Build bundler | webpack (`next build --webpack`) |
| SWC fallback | `@next/swc-wasm-nodejs@16.4.6`, staged before build |
| Lockfile | `package-lock.json`, npm lockfileVersion 3 |

Hostinger's build host does not provide `GLIBC_2.29`, which the
`@next/swc-linux-x64-gnu` native binary requires. The build therefore uses the
official WASM SWC fallback and webpack instead of Turbopack.

## 2. Root cause of the Hostinger failure

1. `next.config.ts` was TypeScript. Next.js compiles it with SWC. When the
   native SWC binary failed to load on Hostinger, the compiled config module
   (`*.next.config`) was never produced, so `next.config.compiled.js` failed with
   `ERR_MODULE_NOT_FOUND`.
2. Next.js 16 defaults to Turbopack. Turbopack requires the native SWC/Turbopack
   binary and does not support the WASM fallback.
3. The native `@next/swc-linux-x64-gnu` binary requires `GLIBC_2.29`; Hostinger's
   runtime is older. The `@next/swc-linux-x64-musl` package was not installed.
4. The WASM fallback was downloaded but the build never reached the app
   compilation stage because the config failed first.

## 3. Implemented corrections

- Replaced `next.config.ts` with ESM `next.config.mjs`; no SWC config transpile.
- Changed `build` to `next build --webpack`; no Turbopack native dependency.
- Pinned `@next/swc-wasm-nodejs@16.4.6` in `package.json` and the lockfile.
- Added `prebuild` (`scripts/stage-wasm-swc.mjs`) that copies the installed WASM
  package into `node_modules/next/wasm/@next/swc-wasm-nodejs`, where Next's
  fallback loader looks for it. This avoids a build-time download.
- Added `.nvmrc` (`22`) and retained `engines.node >=20.9.0`.
- Added `verify:production-env` for presence/shape/role/TLS checks without
  printing secret values.

## 4. Required Hostinger application settings

| Setting | Value |
|---|---|
| Application root | repository root |
| Node.js version | 22 LTS (accept 20.9+; do not use 18) |
| npm version | 10 or newer |
| Install command | `npm ci` |
| Build command | `npm run build` |
| Start command | `npm run start` |
| Port | Hostinger `PORT` environment variable (Next.js reads it) |
| Build output | `.next` |
| Health check path | `/sign-in` (public) |

Do not use `npm install` without the lockfile for a production release. Do not
delete `package-lock.json`. Do not use `--omit=optional` for the SWC packages.

## 5. Environment variable inventory

Never paste secret values into Git, chat, logs, reports, or screenshots. Set the
following in Hostinger's secure environment-variable configuration.

| Variable | Required | Build | Runtime | Browser-visible | Purpose |
|---|---|---|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Yes | Yes | Yes | Yes, by design | Clerk Production publishable key (`pk_live_...`). Must match the Production instance. |
| `CLERK_SECRET_KEY` | Yes | Yes | Yes | No | Clerk Production secret key (`sk_live_...`). Server-only. |
| `DATABASE_URL` | Yes | Yes | Yes | No | Existing Supabase database as `dhoip_app`; TLS required. |
| `DATABASE_IDLE_TIMEOUT_SECONDS` | No | No | Yes | No | Pool idle timeout, default 20. |
| `DATABASE_MAX_LIFETIME_SECONDS` | No | No | Yes | No | Pool max lifetime, default 300. |
| `DATABASE_CONNECT_TIMEOUT_SECONDS` | No | No | Yes | No | Connect timeout, default 10. |
| `STAFF_WRITE_KEY_ID` | Yes | No | Yes | No | Key identifier for the controlled staff-write assertion. |
| `STAFF_WRITE_SIGNING_KEY` | Yes | No | Yes | No | 32-byte lowercase-hex HMAC key for controlled staff writes. Never expose to the browser. |
| `MIGRATION_DATABASE_URL` | Ops only | No | No | No | Direct/session connection authenticated as `dhoip_migrator`; never an `authenticator`/application pooler or the app runtime. |
| `BOOTSTRAP_DATABASE_URL` | One-time only | No | No | No | Owner-capable first-admin bootstrap. Never expose to the app runtime. |
| `BOOTSTRAP_CLERK_USER_ID` | One-time only | No | No | No | Verified Clerk identity for first-admin bootstrap. |
| `BOOTSTRAP_EMPLOYEE_NUMBER` | One-time only | No | No | No | Employee number for first-admin bootstrap. |
| `TEST_DATABASE_URL` | Local/CI only | No | No | No | Disposable test database as `dhoip_app`. |
| `TEST_DATABASE_ADMIN_URL` | Local/CI only | No | No | No | Disposable test setup/truncate. |
| `ALLOW_DESTRUCTIVE_DB_TESTS` | Local/CI only | No | No | No | Explicit destructive-test opt-in; keep 0 in production. |
| `STAGE_B_LIVE_TESTS` | Local/CI only | No | No | No | Stage B probe test opt-in; keep 0 in production. |
| `NEXT_PUBLIC_SUPABASE_URL` | No | No | No | Yes if set | Currently unused by the application; do not add unless a future feature uses it. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | No | No | No | Yes if set | Currently unused by the application. |
| `DHOIP_RECEIPT_TOKEN_FILE` | No | No | No | No | Issuer/provisioner one-time token path; must be absent from Hostinger runtime. |
| `DHOIP_PROVISIONING_*` keys and IDs | No | No | No | No | Issuer/PII key material; must be absent from Hostinger runtime. |
| `DHOIP_*` maintenance variables | One-time maintenance only | No | No | No | Used only by approved issuer, provisioner, or relink workflows; not by Hostinger runtime. |

Rules:

- `NEXT_PUBLIC_*` values are embedded in the browser bundle at build time. Build
  and runtime must use the same Clerk Production publishable key.
- `CLERK_SECRET_KEY`, `DATABASE_URL`, and `MIGRATION_DATABASE_URL` must never be
  exposed to the browser or committed.
- `DATABASE_URL` must use the `dhoip_app` runtime role, not `postgres`,
  `service_role`, or a BYPASSRLS role.
- `DATABASE_URL` must include TLS (`sslmode=require`, or `verify-full` with the
  Supabase CA).
- `MIGRATION_DATABASE_URL` must differ from `DATABASE_URL`.

Validate the production environment without printing secrets:

```bash
npm run verify:production-env
```

It checks presence, `pk_live_`/`sk_live_` shape, matching live/test key pairs,
the `dhoip_app` database role, TLS, the migration/runtime URL separation, the
staff-write key, absence of issuer/provisioner/bootstrap/test/token variables,
and optional timeout ranges. A PASS is a presence/shape check only; it does not
prove that a secret is absent from the host or that the values belong to the
intended Clerk/Supabase environment.

## 6. Clerk Production configuration

1. Use the Production Clerk instance keys in Hostinger.
2. Add the Hostinger production domain to the Clerk Production allowed origins
   and redirect URLs.
3. Keep the sign-in route `/sign-in`.
4. Do not use Development (`pk_test_`/`sk_test_`) keys in Hostinger.
5. Confirm the Production administrator's verified primary email matches the
   approved administrator before the identity relink.
6. The application resolves the employee from the verified Clerk user ID via
   `dhoip.employees.clerk_user_id`. Do not trust client-supplied roles.

## 7. Supabase configuration

- Keep the existing Supabase project and database.
- Use the existing `dhoip_app` runtime role and RLS model.
- Do not use the service-role key, `postgres`, or a BYPASSRLS role for runtime.
- Confirm the connection uses TLS and the intended pooler/direct endpoint.
- The app sets `SET LOCAL ROLE authenticated` per transaction and supplies
  `request.jwt.claim.sub`; RLS policies resolve the employee from that claim.
- Do not run the application against a different database.

## 8. Deployment procedure

1. In Hostinger, set Node.js 22 LTS and npm 10+.
2. Add all required environment variables in Hostinger's secret configuration.
3. Deploy the reviewed branch/commit.
4. Run `npm ci`.
5. Run `npm run verify:production-env` and resolve every failed check.
6. Run `npm run build`. The `prebuild` step stages the WASM SWC fallback.
7. Start with `npm run start` under Hostinger's process manager.
8. Confirm HTTPS and the domain.
9. Open `/sign-in` and sign in with the Clerk Production administrator identity.
10. Confirm the administrator resolves to `DHC-ADMIN-0001` and receives the
    existing role and permissions.
11. Confirm an unauthenticated visitor is redirected from protected routes.
12. Confirm a non-administrator cannot open administrator-only functionality.
13. Check server logs for errors without printing tokens, Clerk IDs, emails,
    connection strings, or patient data.

The administrator relink must be completed under its separate approval before
step 10 can pass. Before the relink, the Production identity has no employee
mapping and will be redirected to `/access-denied`.

## 9. Health checks

- `GET /sign-in` returns the sign-in page over HTTPS.
- `GET /` redirects to `/sign-in` when unauthenticated.
- `GET /api/stage-b/probe` returns 404 in production by design.
- Authenticated administrator can load the workspace.
- Authenticated non-employee is redirected to `/access-denied`.

Do not use real patient data as a smoke-test fixture.

## 10. Failure diagnosis

| Symptom | Check |
|---|---|
| `GLIBC_2.29 not found` or SWC load failure | Confirm Node 22 and that `npm run build` runs the webpack build with the staged WASM fallback. Do not switch back to Turbopack on this host. |
| `Cannot find module ...next.config` | Confirm `next.config.ts` is removed and `next.config.mjs` is present. |
| `next: not found` or install failure | Run `npm ci` from the committed lockfile; confirm npm 10+. |
| App builds but crashes at startup | Check Node version, required env vars, and `.next` output. |
| Sign-in says authentication is not configured | Set both Clerk variables in Hostinger and rebuild so the public key is inlined. |
| `DATABASE_URL is not configured` | Set `DATABASE_URL` for the runtime. |
| Employee access denied after sign-in | Confirm the approved Clerk Production identity relink has been executed for `DHC-ADMIN-0001`. |
| Database permission/RLS errors | Confirm the runtime role is `dhoip_app` and the existing RLS policies are intact. Do not grant broad privileges. |

## 11. Rollback

- Application rollback: redeploy the previous reviewed build. No database
  migration is part of the app build.
- Do not change Vercel.
- Do not reset or replace the Supabase database.
- The administrator relink is a separate production operation with its own
  rollback/reconciliation procedure in
  `docs/03-delivery/PRODUCTION_CLERK_IDENTITY_RELINK_RUNBOOK.md`.
