# D-HOIP V1.0 - Production Incident Response

**Status:** preparation only. Incident roles are not yet assigned.

## 1. Severity

| Severity | Definition | Initial action |
|---|---|---|
| SEV-1 | Confirmed or suspected patient-data exposure, destructive data loss, or complete outage | Page incident owner immediately; stop writes; preserve evidence |
| SEV-2 | Major clinical workflow unavailable, authentication outage, or cross-scope access | Page release engineer and hospital lead; consider maintenance mode |
| SEV-3 | Limited workflow failure or degraded performance with a safe workaround | Assign an owner; monitor; document |
| SEV-4 | Cosmetic or non-clinical issue | Normal backlog |

## 2. Roles

- **Incident owner:** declares severity, approves containment and restoration, owns communications.
- **Technical lead:** investigates application, Clerk, database, and Vercel.
- **Clinical lead:** confirms clinical safety impact and workaround.
- **Privacy/security lead:** assesses personal-data exposure and notification obligations.
- **Scribe:** records timestamps, decisions, evidence references, and actions.

Do not assign a person to more than one critical role without a documented reason.

## 3. First 15 minutes

1. Record the time, reporter, environment, user impact, and current application version.
2. Preserve logs and database evidence before restarting or redeploying.
3. If patient-data exposure is suspected, stop writes and restrict access.
4. If a credential or token may be exposed, rotate it through the approved secret manager.
5. If an employee account is compromised, deactivate the employee, then confirm session revocation;
   if Clerk revocation fails, keep the account inactive and retry before reactivation.
   An active `system_admin` cannot be deactivated through the app by another admin; use the
   separately approved owner-capable administrator-containment procedure and record the approval.
   Do not use the first-admin bootstrap or Clerk relink as an emergency substitute.
6. Notify the incident owner and clinical lead.
7. Open a timeline with only safe facts; do not paste patient data into chat or tickets.

## 4. Common incident playbooks

### Authentication or session failure

- Confirm Clerk status and the production instance/key configuration.
- Confirm the employee mapping is active and the database status is `active`.
- Deactivate compromised accounts; require revocation success before reactivation.
- Do not disable RLS or the employee-status check to restore access.

### Database or RLS failure

- Stop migrations and writes.
- Verify the runtime role is not a superuser and does not bypass RLS.
- Check the migration journal owner and current schema.
- If RLS is disabled or policies are missing, remove the application from service rather than
  running with weakened controls.
- Restore only after the incident owner approves and a verified backup exists.

### Data loss or corruption

- Stop writes.
- Identify the last known good point.
- Restore into an isolated target and verify before switching traffic.
- Record the data-loss window and notify the clinical lead.

### Deployment regression

- Roll back to the previous application build.
- Do not reverse a database migration by editing the journal.
- Use a reviewed forward fix for schema changes.

## 5. Communication

- Use approved channels; never include patient identifiers, clinical free text, secrets, or database
  URLs in incident messages.
- Give clinical users a clear workaround and expected next update.
- Keep regulators and affected parties informed through the hospital's approved process.

## 6. Recovery criteria

- Root cause identified or contained.
- Access controls and RLS verified.
- Session revocation verified.
- Data integrity and backup status confirmed.
- Clinical lead accepts the workflow recovery.
- Monitoring shows stable operation.
- Follow-up actions and owners recorded.

## 7. Post-incident review

Complete within five business days: timeline, impact, root cause, detection gap, containment,
what went well, corrective actions, owners, and due dates. Do not include patient data in the review.
