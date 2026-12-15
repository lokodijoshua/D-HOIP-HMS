# D-HOIP V1.0 - Supabase Backup and Restore Runbook

**Status:** preparation only. No backup or restore has been executed against a managed instance.

## 1. Decisions required before release

| Decision | Required value | Owner |
|---|---|---|
| Recovery point objective (RPO) | Maximum acceptable data loss | Hospital lead / DBA |
| Recovery time objective (RTO) | Maximum acceptable downtime | Hospital lead / engineering lead |
| Backup retention | Must meet hospital and regulatory policy | Hospital lead |
| PITR window | Must cover the approved RPO | DBA |
| Restore approver | Named person authorized to restore production | Hospital lead |
| Incident owner | Named person who declares a data incident | Hospital lead |

A production release is blocked until these are recorded.

## 2. Managed configuration checklist

- Confirm the plan provides automated backups and the required PITR window.
- Confirm backup storage is encrypted and access is limited to the approved administrators.
- Confirm backups cover the `dhoip` schema and the migration journal.
- Record the backup schedule, retention, and restoration UI/API path.
- Do not store database passwords in this document or in the repository.
- Do not run a restore over the production project as a test.

## 3. Restore drill

Use a separate, isolated Supabase project or local PostgreSQL instance. Never overwrite production.

1. Record the source project, backup/PITR timestamp, and application version.
2. Restore into the isolated target using the platform restore mechanism.
3. Verify the target is not reachable by the production application.
4. Run the migration journal check and the RLS/FORCE RLS check from
   `SUPABASE_ROLE_AND_SECURITY_VALIDATION.md`.
5. Run read-only data integrity checks:
   - table counts by the approved clinical tables;
   - foreign-key violations;
   - duplicate active hospital IDs;
   - employees with an inactive status and no session invalidation evidence;
   - audit tables present and append-only behavior unchanged.
6. Start a disposable application instance against the restored database with test-only Clerk keys.
7. Complete sign-in, patient search, encounter finalization, and staff-deactivation smoke tests.
8. Confirm no unexpected production traffic reaches the restored target.
9. Record elapsed restore time and compare it with RTO.

## 4. Acceptance criteria

- Restore completes within the approved RTO.
- The restored database contains the expected schema and journal entries.
- RLS and FORCE RLS are active.
- No cross-project credentials or production secrets are used in the drill.
- A read-only clinician or release engineer confirms the restored records are internally consistent.
- Evidence contains no patient identifiers or secrets.

## 5. Production restore procedure

1. Declare a data incident and obtain the named approver.
2. Stop writes or place the application in maintenance mode.
3. Record the last known good point and the incident timeline.
4. Restore to a new isolated instance first; verify before switching traffic.
5. Update the runtime connection only through the approved secret manager.
6. Run the post-restore verification and application smoke tests.
7. Revoke any sessions or credentials that may have been exposed.
8. Record the restore, data-loss window, and follow-up actions.

## 6. Current evidence

| Check | Result |
|---|---|
| Backup/PITR enabled | Not verified |
| Restore drill | Not performed |
| RPO/RTO recorded | Not recorded |
| Restored RLS verified | Not verified |
| Restored application smoke test | Not performed |

Until these rows have evidence, production is not recoverable in a demonstrated way.
