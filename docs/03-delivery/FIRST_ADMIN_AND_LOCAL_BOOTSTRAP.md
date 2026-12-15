# First Administrator and Local Bootstrap

**Status:** operational setup guidance for the implemented V1.0 application. No production user,
password, or secret is created by this document. No public bootstrap route exists.

The application has no self-registration, first-user endpoint, or universal administrator password.
An authenticated Clerk user receives no hospital access until an active `dhoip.employees` row is
linked to that verified Clerk subject and an active role is assigned.

## 1. First-administrator bootstrap

Use the controlled CLI after the database migrations and roles exist. It verifies the Clerk identity
server-side, opens one transaction, takes an advisory lock, refuses if any `system_admin`
assignment already exists, and records an employee audit event. It does not trust a client-supplied
role, employee ID, department ID, or permission list.

Required process variables:

| Name | Purpose |
|---|---|
| `BOOTSTRAP_DATABASE_URL` | Separate administrative bootstrap connection. Never the Next.js runtime URL. |
| `BOOTSTRAP_CLERK_USER_ID` | Existing Clerk user subject, verified through the Clerk Backend API. |
| `BOOTSTRAP_EMPLOYEE_NUMBER` | Unique internal employee number. |
| `CLERK_SECRET_KEY` | Server-side Clerk Backend API secret. Never expose to the browser. |

Run from a controlled operations shell:

```powershell
npm run bootstrap:admin
```

The command exits non-zero if any condition fails. Do not put the values in source, documentation,
shell history, or logs. The script prints only success/failure text, not the subject or email.

Bootstrap is intentionally closed after the first `system_admin` assignment, including after that
administrator is deactivated. A replay or concurrent attempt fails. Recovery from a partial or
incorrect bootstrap requires a separately reviewed administrative correction, not a new public
bootstrap route.

## 2. Employee provisioning

After signing in as the first administrator, use `/staff` to:

1. Enter an existing Clerk user identifier (`user_...`).
2. Let the server verify the Clerk user and verified primary email.
3. Create the employee record with an employee number, name, initial role and optional department.
4. Assign or revoke additional roles/departments as authorized.
5. Deactivate or reactivate an employee.

Only employees with `employee.manage` and `role.manage` can use this workspace. Department
administrators are intentionally not allowed to provision Clerk identities, create system
administrators, or grant unrestricted permissions. Self role and department changes are rejected.
The last active System Administrator cannot be deactivated or have that role removed.

## 3. Access verification

1. Sign in through `/sign-in` with the linked Clerk account.
2. Verify the employee name and active roles appear in the dashboard.
3. Verify a Clerk account without an active employee link is redirected to `/access-denied`.
4. Deactivate the employee and confirm the next protected request is denied.
5. Reactivate and confirm access returns only after the next server-side identity evaluation.

## 4. Local development

Use the disposable local PostgreSQL 17 cluster and a dedicated test database. Do not modify or print
`.env.local` secrets.

```powershell
$env:DATABASE_URL = 'postgresql://dhoip_app:<password>@127.0.0.1:55432/dhoip_test?sslmode=disable'
npm run dev
```

The runtime role must be `dhoip_app`, must be `NOBYPASSRLS`, and must not own application objects.
The migration/bootstrap role and URL are separate and are never used by the Next.js runtime.

## 5. Local authorization tests

The destructive live tests are gated. Use an isolated disposable database only:

```powershell
$env:TEST_DATABASE_URL = 'postgresql://dhoip_app:<password>@127.0.0.1:55432/dhoip_test?sslmode=disable'
$env:TEST_DATABASE_ADMIN_URL = 'postgresql://postgres:<password>@127.0.0.1:55432/dhoip_test?sslmode=disable'
$env:ALLOW_DESTRUCTIVE_DB_TESTS = '1'
npm test
```

Never enable `ALLOW_DESTRUCTIVE_DB_TESTS` for a shared or production database.

## 6. Known limitations

- This workbook does not implement Clerk invitations; an existing verified Clerk identity is
  required.
- Clerk identity unlinking is not implemented. Employee deactivation now revokes Clerk sessions in
  application code, but the production-instance behavior has not been verified. A revocation failure
  leaves the employee inactive and requires the documented retry.
- Browser-authenticated Clerk verification requires external test credentials and was not run.
- Managed database and Vercel deployment approvals remain external prerequisites.

## 7. Prohibitions

- Do not create a shared superuser or universal password.
- Do not add a public first-admin or self-provisioning route.
- Do not assign `system_admin` by default.
- Do not use synthetic patient fixtures in production.
- Do not provision real patient data until deployment and privacy approvals are complete.



