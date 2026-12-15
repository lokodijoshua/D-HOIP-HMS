# D-HOIP V1.0 - Manual Production Action Plan

**Status:** planning only. This document does not authorize a deployment, managed SQL, or production
data entry.

**Current release verdict:** `NOT READY`.

## 1. Purpose

This is the ordered list of actions that cannot be completed from the repository alone. Each step
must be performed by the named owner with evidence retained in the release record. Do not skip a
gate because an earlier local check passed.

## 2. Stop conditions

Stop and return to engineering if any of the following occurs:

- a managed role cannot be created without making it superuser or `CREATEROLE`;
- RLS or `FORCE ROW LEVEL SECURITY` is not active on every clinical table;
- the migration journal is owned by the runtime role;
- the runtime connection can reach the Data API or the `public` schema's application objects;
- a Clerk deactivation leaves an active application session usable;
- a backup restore cannot be completed in an isolated project;
- authenticated UAT exposes patient data in a URL, screenshot, browser console, or application log.

## 3. Ordered actions

| # | Action | Owner | Evidence | Gate |
|---|---|---|---|---|
| 1 | Approve production domain, data controller, retention period, and incident owner | Hospital lead / engineering lead | Signed release record | Before any managed setup |
| 2 | Validate managed PostgreSQL role feasibility using `SUPABASE_ROLE_AND_SECURITY_VALIDATION.md` | DBA / platform engineer | Query output and screenshots, secrets redacted | Roles and RLS gate |
| 3 | Create production Clerk instance, disable public sign-up, configure allowed origins/redirects | Clerk administrator | Instance settings capture | Clerk gate |
| 4 | Configure Vercel Preview environment variables; keep migration/bootstrap secrets out of runtime | Vercel administrator | Environment inventory diff | Preview gate |
| 5 | Configure Supabase backups/PITR and record RPO/RTO | DBA / platform engineer | Dashboard capture and runbook sign-off | Data protection gate |
| 6 | Apply migrations through the approved runner in a controlled preview | DBA / release engineer | Migration journal, row/table counts, verification SQL | Schema gate |
| 7 | Bootstrap the first production System Administrator with the CLI | Release engineer | Command transcript with secrets removed | Access gate |
| 8 | Run the authenticated hospital UAT in `AUTHENTICATED_HOSPITAL_UAT_RUNBOOK.md` | Clinical lead and release engineer | Signed UAT record | UAT gate |
| 9 | Run the release checklist and rollback rehearsal | Release engineer | Checklist and rehearsal record | Release gate |
| 10 | Release to a controlled production window; monitor errors, authentication, and database health | Release engineer | Release log | Production gate |

## 4. Session-revocation smoke after deployment

Use a disposable, non-clinical test employee in the controlled Preview environment.

1. Sign in as the test employee in a separate browser profile.
2. Confirm a protected page loads.
3. As a System Administrator, deactivate the employee.
4. Refresh the employee browser. Access must be denied even if the Clerk session cookie still exists.
5. Confirm the employee record shows `inactive` and a session-revocation timestamp.
6. If the UI reports that Clerk session revocation failed, use **Retry session revocation** and
   repeat the access check.
7. Reactivate the employee. Reactivation must either revoke the remaining sessions first or remain
   blocked with a clear message.
8. Record the result and remove the disposable employee from the production access list.

## 5. Evidence rules

- Do not paste secret keys, database URLs containing passwords, patient identifiers, or clinical
  free text into the release record.
- Redact UUIDs and Clerk user IDs unless the evidence owner approves their retention.
- Capture the date, operator, environment, application version/commit, and result for every gate.
- A local test result is not managed-environment evidence.

## 6. Exit criteria

Production release remains blocked until every gate has an owner and evidence, and the release
engineer records one of the approved verdicts from `V1_0_PRODUCTION_READINESS_REPORT.md`.
