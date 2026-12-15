# Clerk Development Setup

**Status:** Preparation only. Live Clerk sign-in and employee mapping have not been verified.

Use a dedicated Clerk **development** application. Do not use production Clerk users, hospital
staff identities, or real patient data.

## 1. Create the Clerk application

1. Open the Clerk Dashboard and create an application named `D-HOIP Local Development`.
2. Keep it on the **Development** instance.
3. Configure the approved sign-in method for local testing (email/password or an approved test SSO).
4. Disable public self-registration for this application. D-HOIP staff accounts are provisioned by an
   authorised administrator; there is no public staff sign-up.
5. Add local allowed origins:

```text
http://localhost:3000
http://127.0.0.1:3000
```

6. Add allowed redirect URLs:

```text
http://localhost:3000/
http://localhost:3000/sign-in
http://localhost:3000/access-denied
```

The application routes are `/sign-in/[[...sign-in]]`, `/access-denied`, and the protected
`/(workspace)` routes.

## 2. Environment variables

Place these in an ignored local environment file such as `.env.local`. Never commit values.

```dotenv
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_replace_me
CLERK_SECRET_KEY=sk_test_replace_me
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL=/
NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL=/access-denied
```

`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` is public. `CLERK_SECRET_KEY` is server-only and must never be
exposed to the browser, source control, logs, screenshots, or chat.

## 3. Create test users

Create three Clerk development users through the Clerk Dashboard:

| Purpose | Example email | Expected application result |
|---|---|---|
| Active employee | `dhoip.test.active@example.test` | Signed in and mapped to an active employee |
| Inactive employee | `dhoip.test.inactive@example.test` | Signed in but sent to `/access-denied` |
| Unprovisioned user | `dhoip.test.unprovisioned@example.test` | Signed in but sent to `/access-denied` |

Use a controlled test mailbox. Do not use real hospital staff accounts. Record only the Clerk user
IDs in local, ignored notes.

## 4. Provision a synthetic test employee

Run this as the approved local database administrator / `dhoip_owner` session against the isolated
test database. Replace the Clerk user ID and names with the test values. Do not use real data.

```sql
-- Example only. Replace placeholders.
insert into dhoip.roles (key, name, description, active)
values ('local-registrar', 'Local Test Registrar', 'Synthetic local test role', true)
on conflict (key) do nothing;

insert into dhoip.role_permissions (role_id, permission_key)
select r.id, p.key
from dhoip.roles r
cross join dhoip.permissions p
where r.key = 'local-registrar'
  and p.key in (
    'patient.search',
    'patient.read',
    'patient.register',
    'patient.duplicate.review',
    'patient.duplicate.override'
  )
on conflict do nothing;

insert into dhoip.departments (code, name, description, active)
values ('LOCAL-REG', 'Local Test Registry', 'Synthetic local test department', true)
on conflict (code) do nothing;

insert into dhoip.employees
  (clerk_user_id, employee_number, first_name, last_name, email, status)
values
  ('user_replace_with_clerk_id', 'LOCAL-0001', 'Test', 'Active',
   'dhoip.test.active@example.test', 'active')
on conflict (clerk_user_id) do update set status = 'active';

insert into dhoip.employee_roles (employee_id, role_id)
select e.id, r.id
from dhoip.employees e, dhoip.roles r
where e.clerk_user_id = 'user_replace_with_clerk_id'
  and r.key = 'local-registrar'
on conflict do nothing;

insert into dhoip.employee_departments (employee_id, department_id)
select e.id, d.id
from dhoip.employees e, dhoip.departments d
where e.clerk_user_id = 'user_replace_with_clerk_id'
  and d.code = 'LOCAL-REG'
on conflict do nothing;
```

For the inactive test user, insert or update the employee row with `status = 'inactive'`. Do not
assign roles to the unprovisioned user; there must be no `employees` row for that Clerk subject.

## 5. Verify access behaviour

1. Start the application locally with `npm run dev`.
2. Open `/sign-in` and sign in as the active test user.
3. Confirm the workspace loads and patient search/registration work according to the assigned
   permissions.
4. Sign out through the header user menu.
5. Sign in as the inactive test user and confirm `/access-denied`.
6. Sign in as the unprovisioned test user and confirm `/access-denied`.
7. Set the active employee to `status = 'inactive'` and refresh; confirm access is denied.
8. Deactivate the assigned role and confirm its permissions no longer authorize patient actions.

Do not claim these checks passed until they are actually executed against the test Clerk application
and isolated database.

## 6. Secret handling

- Keep Clerk keys in ignored local environment configuration or the approved secret store.
- Never put Clerk keys in source, SQL, documentation, screenshots, logs, or chat.
- Never commit `.env.local`.
- Never use Supabase service-role credentials for the application runtime.
- Production Clerk configuration requires separate approval and evidence.
