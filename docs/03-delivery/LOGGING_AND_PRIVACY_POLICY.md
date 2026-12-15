# D-HOIP V1.0 - Logging and Privacy Policy

**Status:** application-level policy; managed retention and access controls are not configured.

## 1. Principles

- Collect the minimum data needed to operate and secure the service.
- Do not put patient names, clinical free text, diagnoses, phone numbers, addresses, or Clerk session
  tokens in application logs, error messages, URLs, or analytics.
- Treat database URLs, secret keys, bootstrap identifiers, and session cookies as secrets.
- Clinical audit records belong in the append-only audit tables, not in application console logs.

## 2. Application behavior

- The workspace and global error boundaries display a generic message and a short Next.js digest.
- Error boundaries log only the digest; they do not log the exception message, SQL, request body, or
  provider response.
- Server actions return controlled domain messages for known failures and a generic message for
  unexpected failures.
- Patient and encounter identifiers may appear in route paths because they are required for
  navigation. They must not be joined with clinical free text in a URL.
- The existing Stage B diagnostic is limited to local test evidence and must not be enabled in
  production.

## 3. Infrastructure responsibilities

The platform operator must configure:

- access-controlled log storage with a defined retention period;
- redaction or exclusion of authorization headers, cookies, query strings, and request bodies;
- alerts for authentication failures, RLS failures, migration failures, and repeated authorization
  denials;
- separate access for production logs;
- deletion/export procedures consistent with hospital policy;
- no third-party analytics or error-reporting service without an approved data-processing agreement.

## 4. Prohibited log content

Do not log:

- `DATABASE_URL`, `MIGRATION_DATABASE_URL`, `BOOTSTRAP_DATABASE_URL`, or any password;
- `CLERK_SECRET_KEY`, session tokens, cookies, or authorization headers;
- patient names, hospital IDs, dates of birth, phone numbers, addresses, or next-of-kin details;
- presenting complaints, history, examination findings, diagnoses, treatment plans, or addenda;
- full request/response bodies from clinical routes.

## 5. Incident evidence

When preserving logs for an incident, restrict access to the incident owner and privacy lead. Remove
patient data before sharing. Record who accessed the evidence and why.

## 6. Verification checklist

| Check | Result |
|---|---|
| No patient data in application console statements | Source review passed for current application code |
| Error boundaries do not expose exception text | Implemented |
| URLs contain only necessary identifiers | Partially verified; authenticated UAT required |
| Platform log redaction configured | Not verified |
| Retention and access policy approved | Not approved |
| Analytics/error-reporting data agreement | Not reviewed |

This policy does not replace the hospital's legal or regulatory privacy obligations.
