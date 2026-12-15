# First Production Administrator Runbook

**Status:** controlled operations procedure; not executed. No public bootstrap route exists.

## 1. Preconditions

- Migrations `0000`-`0005` verified on the target database.
- `system_admin` role exists and is active.
- This bootstrap is a first-admin recovery path only. Do not use it to create the
  second Production administrator; use the signed second-admin receipt
  workflow.
- The target Clerk user exists in the intended Clerk instance and has a verified primary email.
- A controlled `BOOTSTRAP_DATABASE_URL` administrative channel is available.
- No `system_admin` assignment already exists.
- Backup/PITR and release approval are recorded.

## 2. Inputs

Set these only in the controlled operations environment:

| Variable | Meaning |
|---|---|
| `BOOTSTRAP_DATABASE_URL` | Administrative connection for the one-time bootstrap. Never the Next.js runtime URL. |
| `BOOTSTRAP_CLERK_USER_ID` | Existing Clerk user ID (`user_…`). |
| `BOOTSTRAP_EMPLOYEE_NUMBER` | Unique hospital employee number. |
| `CLERK_SECRET_KEY` | Clerk server secret used to verify the user. |

Do not paste values into source, docs, tickets, screenshots, logs, or chat.

## 3. Procedure

1. Confirm the target project, environment and database identity.
2. Confirm the Clerk user and copy only the user ID into the controlled environment.
3. Run from the repository root:

```powershell
npm run bootstrap:admin
```

4. Expected success output: `First administrator provisioned.`
5. If any validation fails, the command exits non-zero; do not retry with altered roles or bypasses.
6. Verify:
   - the employee row is active;
   - the `system_admin` assignment exists;
   - `employee.bootstrap` audit exists;
   - no second `system_admin` exists.
7. Sign in with the same Clerk user and verify `/staff` and `/departments` access.
8. Remove the temporary bootstrap variables from the process/session.
9. Record redacted evidence: timestamp, operator, target environment, employee number, result,
   migration version. Do not record keys, tokens, or Clerk secrets.

## 4. Fail-closed behavior

The script:
- verifies the Clerk user and verified primary email through the Clerk Backend API;
- uses an advisory transaction lock;
- refuses if any `system_admin` assignment already exists;
- refuses a duplicate Clerk identity;
- inserts the employee, role and audit in one transaction;
- does not create a password, public account, or universal superuser.

## 5. Recovery

If bootstrap fails:
- do not create a manual superuser or public route;
- inspect the error and database state read-only;
- confirm whether the transaction committed;
- if partial state exists, use a reviewed administrative correction;
- never delete audit history.

## 6. Blockers

- The exact administrative `BOOTSTRAP_DATABASE_URL` role must be available and authorized.
- The Clerk user must be in the same Clerk instance as the deployed application.
- The managed database role/schema state must be verified first.


