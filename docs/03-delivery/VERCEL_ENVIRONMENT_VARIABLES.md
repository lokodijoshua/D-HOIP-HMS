# Vercel Environment Variables — Exact Inventory

**Status:** inventory only. No project or variable was created. Never put values in this file.

## 1. Application runtime variables

| Variable | Required | Source-code consumer | Visibility | Secret | Environment scope | Operator source | Vercel-runtime safe |
|---|---|---|---|---|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Yes for Clerk authentication | `src/server/auth/clerk-config.ts`, `src/components/auth/UserMenu.tsx`, root `ClerkProvider` | Public browser value | No | Local, Preview, Production | Clerk Dashboard → application → API keys | Yes; designed to be public |
| `CLERK_SECRET_KEY` | Yes for Clerk authentication | `src/server/auth/clerk-config.ts`; Clerk server SDK; `src/server/auth/clerk-admin.ts` | Server-only | Yes | Local, Preview, Production | Clerk Dashboard → application → API keys | Yes, server only; never `NEXT_PUBLIC_` |
| `DATABASE_URL` | Yes for database-backed features | `src/server/db/client.ts` | Server-only | Yes | Local, Preview, Production | Managed PostgreSQL runtime/pooler credentials | Yes, server only; restricted `dhoip_app` URL |
| `NODE_ENV` | Platform-managed | Next.js/Vercel; production behavior | Server/build | No | All | Platform | Yes; do not set manually on Vercel unless required by the platform |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | No | Not referenced by current application code | Public if added | No | Optional | Clerk/docs; no current consumer | Safe but do not add without a code consumer requirement |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | No | Not referenced by current application code | Public if added | No | Optional | Clerk/docs | Safe but currently unused |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | No | Not referenced by current application code | Public if added | No | Optional | Clerk/docs | Safe but currently unused |
| `NEXT_PUBLIC_APP_URL` | No | Not referenced | Public if added | No | Do not set | N/A | Do not add until implemented |

The optional server-runtime lifecycle names are configured only when managed pooler testing
requires them. Their defaults are local preparation values, not managed evidence:

| Variable | Purpose | Visibility | Vercel runtime | Default |
|---|---|---|---|---|
| `DATABASE_IDLE_TIMEOUT_SECONDS` | Close idle PostgreSQL connections | Server-only | Optional | 20 |
| `DATABASE_MAX_LIFETIME_SECONDS` | Recycle long-lived connections | Server-only | Optional | 300 |
| `DATABASE_CONNECT_TIMEOUT_SECONDS` | Bound connection establishment | Server-only | Optional | 10 |

Only `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` is a `NEXT_PUBLIC_` value actually consumed. No server
secret is public. The application has no Supabase URL, anon key, or service-role key runtime
dependency.

## 2. Controlled migration and bootstrap variables

These are **not Vercel runtime variables**.

| Variable | Required | Source-code consumer | Visibility | Secret | Scope | Operator source | Vercel runtime |
|---|---|---|---|---|---|---|---|
| `MIGRATION_DATABASE_URL` | Yes for migrations | `drizzle.config.ts`; `.local-work/managed-bootstrap/runner/migrate.mjs` | Server/CI only | Yes | Controlled migration shell/CI | Managed database migration credentials (`dhoip_migrator`) | Never |
| `BOOTSTRAP_DATABASE_URL` | Yes for first-admin bootstrap | `scripts/bootstrap-admin.mjs` | Server/operations only | Yes | One-time controlled bootstrap | Approved administrative DB channel | Never |
| `BOOTSTRAP_CLERK_USER_ID` | Yes for first-admin bootstrap | `scripts/bootstrap-admin.mjs` | Operations only; personal identifier | Not a password/secret, but sensitive | One-time bootstrap | Clerk Dashboard user ID (`user_…`) | Never |
| `BOOTSTRAP_EMPLOYEE_NUMBER` | Yes for first-admin bootstrap | `scripts/bootstrap-admin.mjs` | Operations only | No | One-time bootstrap | Hospital employee numbering authority | Never |

The bootstrap script requires the Clerk secret separately (`CLERK_SECRET_KEY`) to verify the
identity with the Clerk Backend API.

## 3. Local test-only variables

| Variable | Required | Consumer | Secret | Safe in Vercel |
|---|---|---|---|---|
| `TEST_DATABASE_URL` | Only live local tests | Vitest live suites | Yes | No |
| `TEST_DATABASE_ADMIN_URL` | Only local test setup | Vitest live suites | Yes | No |
| `ALLOW_DESTRUCTIVE_DB_TESTS` | Only when intentionally running destructive local tests | Vitest live suites | No | No |
| `STAGE_B_LIVE_TESTS` | Only the gated Stage B probe | Stage B live test | No | No |

Never place test/destructive variables in Vercel Production or Preview.

## 4. Validation and fail-closed behavior

- `src/server/db/client.ts` throws if `DATABASE_URL` is absent; there is no mock fallback.
- `src/server/auth/clerk-config.ts` reports Clerk unconfigured when either Clerk key is absent.
- `drizzle.config.ts` throws if `MIGRATION_DATABASE_URL` is absent or equals `DATABASE_URL`.
- `scripts/bootstrap-admin.mjs` requires all bootstrap variables and exits non-zero if any are
  missing.
- `NEXT_PUBLIC_` is never used for a database secret or Clerk secret.

## 5. Vercel scopes

| Scope | Clerk | Runtime database | Migration/bootstrap |
|---|---|---|---|
| Development | Development Clerk instance | Local disposable PG17 | Local only; no Vercel |
| Preview | Dedicated non-production Clerk instance or approved development instance | Dedicated Preview database; never Production | Not in Vercel runtime; controlled migration job only |
| Production | Production Clerk instance | Production runtime database | Controlled migration/bootstrap only; never Vercel runtime |

Do not let Preview inherit Production `CLERK_SECRET_KEY`, `DATABASE_URL`, or migration/bootstrap
credentials.

