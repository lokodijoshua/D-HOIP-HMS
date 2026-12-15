# Staff Provisioning, Role Boundaries, and Browser E2E

**Status:** implemented locally; managed Clerk/database/Vercel behavior unverified.

## 1. Provisioning boundary

- `employee.manage` is required to create/update employees, assign departments, and deactivate.
- `role.manage` is required to assign/revoke roles.
- The `/staff` workspace is server-protected; department administrators not holding these
  permissions are denied.
- An employee must already exist as a verified Clerk user with a verified primary email. The server
  retrieves it through the Clerk Backend API; the client-supplied Clerk ID is never treated as
  proof by itself.
- No Clerk invitation API or shared password is used.
- No self-registration, public bootstrap, or self-provisioning route exists.

## 2. Role boundaries

- A Doctor must have an active department assignment; provisioning or assigning the Doctor role without one is rejected. OPD is the recommended department.
- `system_admin` is required to assign the `system_admin` role.
- Self role changes and self department changes are denied.
- The last active System Administrator cannot be deactivated or have that role revoked.
- Department administrators may configure their authorized departments and view rosters, but cannot
  provision staff, create system administrators, or grant unrestricted permissions.
- Role and department assignments are history-preserving (`revoked_at`); active assignments are
  unique by partial indexes.

## 3. Employee lifecycle

| Action | Result |
|---|---|
| Create | Verified Clerk identity + employee + role + optional department + audit |
| Update details | Name/employee number update + audit |
| Assign role | New active assignment + audit |
| Revoke role | `revoked_at` set; historical assignment retained + audit |
| Assign/revoke department | History-preserving assignment + audit |
| Deactivate | Status inactive; next protected request denied; records retained |
| Reactivate | Status active; next request re-evaluates permissions |
| Last system administrator | Deactivation or system-admin role removal blocked |

Open encounters owned by a deactivated clinician are retained and not silently transferred or
altered. Operational reassignment/closure requires a separately authorized workflow.

## 4. Known limitations

- Clerk identity unlinking is not implemented. Clerk Backend session revocation is implemented
  locally and is not verified against a production instance.
- Employee deactivation denies application/database access on subsequent requests; it does not
  currently terminate an already-issued Clerk browser session.
- No Clerk invitation is sent.
- Managed environment behavior is unverified.

## 5. Browser E2E

Tooling: `@playwright/test`, `playwright.config.ts`, `tests/e2e/public-auth.spec.ts`,
`npm run test:e2e`.

Executed tests:

- sign-in page returns 200 without an application error;
- `/`, `/patients`, `/doctor`, `/departments`, `/staff` redirect unauthenticated users to sign-in;
- `/access-denied` renders;
- `/bootstrap` has no public route (404).

**Authentication level:** unauthenticated browser verification only. Authenticated Clerk browser
flows (provisioning, Registry, Doctor, Department) are covered by server/local-database integration
tests, not by a live Clerk browser session. This distinction must not be reported as real
Clerk-authenticated E2E success.

Run locally:

```powershell
npm run test:e2e
```

The browser test uses the local Next.js dev server and Chrome. It does not seed production data or
contact the managed database.




