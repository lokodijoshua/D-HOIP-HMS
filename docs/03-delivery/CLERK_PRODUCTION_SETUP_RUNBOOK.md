# Clerk Production Setup Runbook

**Status:** preparation only. No Clerk production instance or setting was changed.

## 1. Is the application ready for Clerk production configuration?

Application-side:
- `@clerk/nextjs` 7.10.6 is installed.
- `ClerkProvider` wraps the app when `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` are
  present (`src/app/layout.tsx`).
- `/sign-in/[[...sign-in]]` renders `<SignIn routing="path" path="/sign-in" />`.
- `src/proxy.ts` uses Clerk middleware and protects `/`, `/patients`, `/doctor`, `/departments`, and
  `/staff` paths.
- The workspace layout independently verifies an active D-HOIP employee.
- The staff-provisioning path verifies Clerk users with the Clerk Backend API and requires a
  verified primary email.
- No Clerk webhook route or Clerk webhook handler exists.

External configuration is not evidenced and is required before Preview or Production.

## 2. Create or select the Clerk application/instance

In the Clerk Dashboard:

1. Select the intended Clerk application.
2. For Preview, use a dedicated non-production instance or an explicitly approved development
   instance.
3. For Production, create/configure a separate Production instance.
4. Copy only the publishable key and secret key into the approved Vercel environment scope.
5. Do not paste keys into source, documentation, shell history, screenshots, or chat.

The application uses only:

- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `CLERK_SECRET_KEY`

It does not currently consume Clerk sign-in/sign-up URL environment variables; routing is explicit.

## 3. Authentication policy

- Disable public self-registration/sign-up. D-HOIP has no public staff registration and only
  provisioned employees should obtain access.
- Restrict allowed sign-in methods to the hospital-approved methods.
- Require individual accounts; no shared accounts.
- Configure MFA/step-up only under the approved hospital policy.
- Configure session lifetime and sign-out behavior according to the approved policy; the app does
  not currently set a custom session timeout.
- Ensure employee deactivation takes effect in D-HOIP on the next request. The application also
  revokes the employee Clerk sessions after committing the inactive status. A Clerk failure leaves
  the employee inactive and surfaces an administrator warning; reactivation is blocked until
  revocation succeeds or is safely retried.

## 4. Domains, origins and redirects

For the Preview hostname (example placeholder — use the real approved hostname):

```text
https://<preview-host>
```

Configure:
- allowed origin(s) for the Preview and Production hostname(s);
- redirect URL(s) for `/`, `/sign-in`, and `/access-denied` on each approved hostname;
- Clerk sign-in path `/sign-in`;
- HTTPS-only production URLs.

For local trial only, the existing development origins may include `http://localhost:3000` and
`http://127.0.0.1:3000`; do not use these as production origins.

Do not modify DNS/domain settings as part of this runbook.

## 5. Webhooks

No Clerk webhook route exists in the repository. Therefore:

- do not claim a live Clerk webhook is configured;
- employee provisioning/deactivation is application/database-driven;
- if webhook-based lifecycle synchronization is later required, implement a reviewed endpoint with
  signature verification, replay protection and audit before enabling it in Clerk.

## 6. Employee identity mapping

The authoritative mapping is `dhoip.employees.clerk_user_id` → Clerk user ID.

- An authenticated Clerk user receives no hospital access until an active employee row is linked.
- The application does not trust a client-supplied employee ID.
- Staff provisioning verifies the Clerk user server-side and requires a verified primary email.
- Duplicate Clerk IDs and employee numbers are rejected by unique constraints and service checks.
- Inactive/revoked employees are denied on subsequent requests.
- Deactivation records `session_invalid_before`, then revokes Clerk sessions and records
  `sessions_revoked_at`.
- A failed Clerk revocation is visible in `/staff`; the employee stays inactive and reactivation is
  blocked until revocation succeeds.
- Clerk user ID shown in `/staff` must match the signed-in Clerk user ID.

## 7. First administrator

Use the controlled CLI in `FIRST_PRODUCTION_ADMIN_RUNBOOK.md`. There is no public bootstrap route.
The Clerk user must already exist and have a verified primary email.

## 8. Verification after configuration

1. Confirm Preview/Production keys are scoped to the correct environment; no development key in
   Production.
2. Confirm public sign-up is disabled in the Clerk Dashboard.
3. Confirm allowed origins and redirects use the approved HTTPS hostname.
4. Sign in with an active employee and verify the dashboard.
5. Sign in with an unlinked/inactive Clerk user and verify `/access-denied`.
6. Verify an unauthorized direct URL is denied server-side.
7. Record redacted evidence; never record keys or Clerk user tokens.

## 9. Remaining external approvals

- Clerk production instance owner/administrator.
- Hospital authentication policy approval (sign-up disabled, sign-in methods, MFA/session policy).
- Domain/DNS approval.
- Privacy/DPIA and processor approval.

