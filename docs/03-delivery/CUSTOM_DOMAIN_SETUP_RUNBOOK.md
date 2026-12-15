# Custom Domain Setup Runbook

**Status:** preparation only. No DNS, Vercel domain, Clerk domain, or certificate was changed.

## 1. Ownership and approvals

Required human approvals:
- Domain ownership confirmation.
- Vercel project owner.
- Clerk instance owner/administrator.
- Hospital privacy/security owner.
- DNS/network administrator.

Do not change DNS records without the approved change window and rollback record.

## 2. Target names

Use placeholders until approved; do not guess production URLs:

```text
Preview host: https://<preview-host>
Production host: https://<production-host>
```

## 3. Vercel domain

1. Open Vercel Dashboard → the approved project → Settings → Domains.
2. Add the approved Preview/Production hostname.
3. Use the DNS records Vercel displays; do not copy records from another environment.
4. Verify domain ownership and certificate issuance.
5. Set Production and Preview domain scopes explicitly.
6. Confirm the deployment uses the expected environment variables per scope.

## 4. Clerk origins and redirects

In Clerk Dashboard → application → Domains/Redirects:
- add the approved HTTPS hostname;
- allow the application origin;
- allow `/`, `/sign-in`, and `/access-denied` redirect URLs;
- ensure dev origins are not used for Production.

The application sign-in path is `/sign-in`; the workspace routes are `/`, `/patients`, `/doctor`,
`/departments`, and `/staff`.

## 5. Supabase/PostgreSQL

The database endpoint does not need a public custom domain exposed to browsers. The Next.js runtime
uses `DATABASE_URL` server-side. Do not expose a database hostname or credentials through a public
domain or `NEXT_PUBLIC_` variable.

## 6. Verification

1. Resolve DNS from an approved external shell and record the status only.
2. Confirm HTTPS certificate is valid.
3. Confirm `/sign-in` loads on the new domain and Clerk accepts the origin.
4. Confirm an authenticated employee reaches the app and an unlinked user reaches `/access-denied`.
5. Confirm Preview and Production domains point to the intended environments and databases.
6. Record rollback DNS values before the change.

## 7. Rollback

- Remove the new Vercel domain or restore the prior DNS records.
- Restore Clerk allowed origins/redirects to the previously approved values.
- Do not delete database data as part of domain rollback.
