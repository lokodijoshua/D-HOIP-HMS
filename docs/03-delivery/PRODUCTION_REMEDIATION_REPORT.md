# D-HOIP V1.0 - Production Remediation Report

**Date:** 2026-11-28
**Branch:** `feature/v1.0-patient-registry-encounter`
**Scope:** local code remediation only. No managed database, Clerk production instance, Vercel
deployment, DNS, or production data was changed.

## 1. Verdict

**NOT READY** for production release.

The local application now implements the session-revocation and safe-error behavior described below.
Managed database role feasibility, managed RLS evidence, production Clerk settings, Vercel Preview
isolation, backup/PITR restore evidence, and authenticated hospital UAT remain outstanding.

## 2. Implemented in this remediation

### Session revocation

- Added `employees.session_invalid_before` and `employees.sessions_revoked_at` in
  `src/server/db/schema/staff.ts` and migration `drizzle/0004_unknown_shotgun.sql`.
- Added `src/server/auth/clerk-sessions.ts` to list and revoke Clerk sessions through the Backend
  API, ignoring already-ended sessions.
- Deactivation commits the database status and invalidation timestamp before calling Clerk. A
  Clerk failure therefore cannot restore application access.
- A failed Clerk revocation produces an administrator warning, records a safe audit event, and
  blocks or safely retries reactivation.
- Added **Retry session revocation** in the staff administration UI.
- The server action now returns the session-revocation result and warning; blocked reactivation maps
  to an actionable conflict instead of a misleading success.
- Legacy inactive employees without revocation evidence are treated as revocation-pending.
- Reactivation always revokes Clerk sessions again before activating the employee, so a session
  created while the employee was inactive cannot become valid. If revocation still fails, the
  employee remains inactive and the action returns a conflict message.

### Safe errors and logging

- Added `src/app/error.tsx` and `src/app/global-error.tsx`. They show a generic message and a short
  error reference, not exception text, SQL, patient data, or provider responses.
- The boundaries log only the Next.js digest. Existing server actions map known domain failures to
  controlled messages and do not return raw provider errors to the browser.
- No new patient-data or secret logging was added.

### Related trial corrections retained

- Registration creates a verified identity and records `patient.identity.verified`.
- Legacy pending identities expose an explicit verification action.
- Duplicate-registration progress no longer labels an unfinished search as “Skipped”.
- Navigation and dashboard actions are filtered by server-derived permissions.
- Corrupted UI text in the registration, search, and profile screens was corrected.

## 3. Current local evidence

| Check | Result |
|---|---|
| TypeScript (`npm run typecheck`) | PASS |
| Unit/live database tests | **120 passed, 9 skipped** with disposable live DB; **90 passed, 39 skipped** offline |
| Production build | PASS |
| Unauthenticated Playwright boundary tests | **3 passed** |
| Drizzle static check | PASS |
| Fresh migration runner install | PASS; 5 applied, 17 tables |
| Migration upgrade and journal integrity | PASS |
| `git diff --check` | PASS (CRLF warnings only) |
| Managed environment checks | Not run; explicitly out of scope |

## 4. Residual blockers

1. Managed Supabase roles `dhoip_app`, `dhoip_owner`, and `dhoip_migrator` are not proven feasible
   without excessive privileges.
2. Managed RLS, `FORCE ROW LEVEL SECURITY`, policy behavior, schema ownership, and Data API
   exclusion are unverified.
3. The tracked migration runner and approval manifest are implemented locally; managed role,
   pooler and journal behavior remain unverified.
4. Production Clerk configuration, public-sign-up disablement, allowed origins, and session
   revocation against the real instance are unverified.
5. No Vercel Preview/Production deployment, pooler test, or environment isolation evidence exists.
6. No backup/PITR restore drill or incident owner is recorded.
7. No authenticated live browser UAT has been performed.
8. `npm run lint` is unavailable because the repository has no lint script.

## 5. Release conclusion

The code changes reduce the risk of deactivated employees retaining access and reduce the risk of
sensitive exception details reaching users. They do not satisfy the managed-platform, operational,
or clinical acceptance gates. See `MANUAL_PRODUCTION_ACTION_PLAN.md`.







