# Production Rollback and Recovery

**Status:** preparation only. No production rollback or restore has been performed.

## 1. Rollback principles

- Application rollback and database recovery are separate decisions.
- Do not delete database data to make an application rollback succeed.
- Do not manually delete Drizzle journal rows.
- Do not use destructive Git or database commands without a reviewed incident plan.
- Preserve audit and clinical history.
- Prefer a reviewed forward-fix migration over an unreviewed down migration.

## 2. Application rollback

1. Stop the failing rollout if it is still progressing.
2. In Vercel, promote the previous known-good deployment for the affected scope.
3. Verify `/sign-in`, access denial, and an active employee dashboard.
4. Confirm the previous deployment points to the intended database/scope.
5. Preserve logs and redacted evidence.
6. Do not run migrations during the rollback.

## 3. Database migration failure

### Before commit

The migration runner/transaction should roll back the schema change. Verify:
- migration journal did not advance;
- no partial objects remain;
- role membership/window state is restored.

### After commit

- Do not edit an applied migration file.
- Do not delete the journal row.
- Assess backward compatibility and fix forward with a reviewed migration.
- If data integrity is affected, stop writes and follow the incident process.

## 4. Backup and restore

Required before production:
- approved backup frequency and retention;
- point-in-time recovery decision;
- restore drill into an isolated database;
- tested credentials and restore operator;
- documented RPO/RTO.

Restore procedure:
1. Obtain incident/restore approval.
2. Stop or isolate writes to the affected environment.
3. Restore to an isolated database first.
4. Verify schema, roles, RLS, row counts and application behavior.
5. Obtain approval before switching the application to the restored database.
6. Record exact timestamps and redacted evidence.

Never restore Production over an unrelated environment, and never overwrite a database without an
approved backup.

## 5. Authorization or identity incident

- Deactivate the affected employee in `/staff` or database through the approved administrative
  procedure.
- Revoke the role/department assignments through the audited workflow.
- Deactivation commits the inactive status, records `session_invalid_before`, and revokes Clerk
  sessions. If revocation fails, keep the employee inactive, use **Retry session revocation**, and
  do not reactivate until revocation succeeds.
- Preserve audit evidence; do not delete clinical or audit records.
- Rotate affected credentials through the approved secret store.

## 6. Data incident

- Stop further writes if integrity is in doubt.
- Preserve database and application logs with PHI redaction.
- Do not copy real patient data into local/test environments.
- Use a reviewed recovery/restore plan.
- Record the incident and approvals.

## 6a. Migration runner pre-commit verification failure

The migration runner performs final ownership, ACL/default, RLS, journal, and
catalog verification inside the pending migration transaction before commit. A
verification failure rolls back the pending DDL and journal rows. A genuinely
uncertain COMMIT acknowledgement or a post-commit observational failure is a
separate reconciliation condition, not proof that a verified migration
transaction failed. Stop, preserve the journal and evidence, and use
the approved operator reconciliation procedure. Do not automatically rerun the
migration and do not edit or delete the migration journal.

## 7. Unresolved recovery prerequisites

- No production backup/PITR evidence.
- No restore drill.
- No incident-response owner/on-call record.
- No managed migration rollback rehearsal.
- Clerk session revocation is implemented locally but not verified against the production instance.

