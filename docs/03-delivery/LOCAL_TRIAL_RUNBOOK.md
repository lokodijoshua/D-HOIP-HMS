# D-HOIP Local Trial Runbook

**Status:** local-only trial preparation. No managed Supabase, managed SQL/migration, Vercel deployment,
or production data is used.

## 1. Prepared local resources

- Disposable PostgreSQL 17.12 cluster at `127.0.0.1:55432`.
- Isolated database: `dhoip_trial`.
- Runtime identity: `dhoip_app`; object owner: `dhoip_owner`; migration identity:
  `dhoip_migrator`.
- Migrations applied: `0000_foundation`, `0001_foundation_security`,
  `0002_optimal_human_robot`, `0003_faulty_scorpion`, `0004_unknown_shotgun`.
- Verified: 17 `dhoip` tables, 16 forced-RLS tables, seeded roles/permissions, zero employees, zero
  patients and zero departments. The trial database is empty of patient/employee data.

## 2. Start the application against the local trial database

Run PowerShell in `C:\Projects\DHOIP-V1.0-Worktree`. This reads the disposable local password into
the process without printing it and overrides the configured `.env.local` database URL for this
shell only.

```powershell
$cred = Get-Content "$env:LOCALAPPDATA\Temp\opencode\dhoip-pg17\test-credentials.txt"
$appPassword = (($cred | Where-Object { $_ -match '^DHOIP_APP_PASSWORD' }) -replace '^[^:=]+[:=]\s*','').Trim()
$env:DATABASE_URL = "postgresql://dhoip_app:$([uri]::EscapeDataString($appPassword))@127.0.0.1:55432/dhoip_trial?sslmode=disable"
npm run dev -- -p 3000
```

Open `http://localhost:3000`.

Do not run plain `npm run dev` without this `DATABASE_URL` override: `.env.local` may contain a
managed database URL. The shell override takes precedence and was verified with `@next/env`.

## 3. Clerk test identity

Use the existing Clerk development application configured by `.env.local` (do not print or modify
the keys):

1. Open the Clerk Dashboard for that development instance.
2. Create or select a test user with a clearly synthetic email such as
   `trial-admin@example.test`.
3. Copy the Clerk user ID beginning with `user_`.
4. Use the same Clerk application; sign in at `/sign-in`.

A Clerk user without an active D-HOIP employee mapping is intentionally redirected to
`/access-denied`.

## 4. First-administrator bootstrap

Use the isolated local database and the Clerk user ID obtained above. The local admin connection is
for the disposable trial database only.

```powershell
$cred = Get-Content "$env:LOCALAPPDATA\Temp\opencode\dhoip-pg17\test-credentials.txt"
$adminPassword = (Get-Content "$env:LOCALAPPDATA\Temp\opencode\dhoip-pg17\superuser.pwd" -Raw).Trim()
$env:BOOTSTRAP_DATABASE_URL = "postgresql://postgres:$([uri]::EscapeDataString($adminPassword))@127.0.0.1:55432/dhoip_trial?sslmode=disable"
$env:BOOTSTRAP_CLERK_USER_ID = "user_REPLACE_WITH_TEST_USER_ID"
$env:BOOTSTRAP_EMPLOYEE_NUMBER = "DHC-ADMIN-0001"

# Load the local Clerk secret into this process without printing it.
$secretLine = Get-Content .env.local | Where-Object { $_ -match '^CLERK_SECRET_KEY=' } | Select-Object -First 1
$env:CLERK_SECRET_KEY = ($secretLine -split '=',2)[1].Trim()

npm run bootstrap:admin
```

Expected: `First administrator provisioned.` The script verifies the Clerk user through the Clerk
Backend API, refuses any existing `system_admin`, uses an advisory lock, and writes an employee audit
event. Re-running it must fail closed.

## 5. Manual scenarios and expected outcomes

| Scenario | Expected result |
|---|---|
| First administrator sign-in | Sign in with the bootstrapped Clerk user; dashboard loads; `/staff` is accessible; role is `system_admin`. |
| Create a department | On `/departments`, create a code/name; department is active and listed; activity audit records creation. |
| Provision Registry staff | On `/staff`, use a second Clerk test user ID, role `registry`, assigned department; employee appears with role/department. |
| Provision a doctor | On `/staff`, use a third Clerk test user ID, role `doctor`, and an active department (OPD recommended). The form rejects Doctor without a department; employee appears with doctor role and department. |
| Assign roles/departments | Use `/staff` as system admin; assignments persist after refresh; self role/department changes are rejected. |
| Register synthetic patient | Registry user `/patients/new`: complete search first, register an obviously synthetic patient; receive `D2C-YYYY-NNNNNN`; profile opens. |
| Find/open patient | Search by hospital ID/name; refresh browser; record remains. |
| Start/save consultation | Doctor user opens `/doctor`, finds patient, starts encounter, saves a draft; draft survives reload. |
| Finalize consultation | Doctor finalizes after required fields; record becomes read-only; direct edit is refused; addendum remains available. |
| Longitudinal history | Registry profile and Doctor workspace show encounter history; doctor sees previous consultation. |
| Unauthorized access | Registry user cannot open `/staff` or `/doctor`; department-scoped user cannot edit an unrelated department; server redirects/denies. |
| Deactivate employee | System admin deactivates doctor on `/staff`; doctor's next protected request is denied; records remain; reactivation restores access subject to roles. |
| Patient verification | New registrations are internally verified by the authorized Registry employee. Existing pending records show a Verify registration action and write an audit event. |
| Duplicate search status | After a successful no-match search the progress shows **No matches**, not **Skipped**; failed/unchecked/search-pending states are distinct. |

Use only synthetic names, phone numbers and clinical text in `dhoip_trial`. Do not enter real patient
information.

## 6. Known blockers / limits

- A Clerk test user and `CLERK_SECRET_KEY` are required for bootstrap and sign-in. Without them, local
  sign-in is intentionally denied and bootstrap cannot run.
- Authenticated browser E2E was not automated without an authorized Clerk session; server/local
  database tests cover provisioning/authorization.
- Clerk sessions are revoked server-side on deactivation in application code. Verify the warning
  and retry path against the configured trial Clerk instance before relying on it.
- The trial database has no Drizzle journal table because migrations were replayed directly against
  the disposable local database. Do not use this local procedure against managed Supabase.



