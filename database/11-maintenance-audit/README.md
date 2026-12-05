# Maintenance audit store (prepared, not applied)

This directory contains the state-changing SQL for the one-time Production
administrator Clerk identity relink. **It has not been applied.** Applying it is
outside the authority of the repository task that created it.

## Purpose

`01-maintenance-audit.sql` creates `dhoip.maintenance_audit_events`, an
append-only record for external maintenance operations that cannot be truthfully
attributed to an employee actor. The existing `dhoip.employee_audit_events`
table requires a real employee `actor_id`, so it must not be used to attribute a
maintenance operator to the target administrator.

## Security properties

- Explicitly reassigned to `dhoip_owner` after creation, with a guard that
  raises unless the table and all three functions are owned by `dhoip_owner`.
- `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`.
- Only an owner policy exists.
- `anon`, `authenticated`, `dhoip_app`, and `service_role` receive no table
  privileges and no execute privilege on the append function.
- `UPDATE`, `DELETE`, and `TRUNCATE` are rejected by trigger.
- A reference-integrity trigger requires every support event to reference the
  matching primary relink event with the same change reference, target, and
  successful result.
- The append function is SECURITY DEFINER, derives `session_user` and the
  effective `current_user` inside the database, and fixes `search_path`. A
  support event cannot point at an unrelated primary event.
- `execution_source` is constrained to `maintenance-script`, `manual-sql`, or
  `application`.
- Holds hashes, references, and evidence only. It must never store raw Clerk
  user identifiers, email addresses, passwords, tokens, or connection strings.
- The only non-owner capabilities are `SELECT` on the table and `EXECUTE` on the
  constrained append function for the platform `postgres` role, so the
  already-authorized direct maintenance connection can write and independently
  verify the audit row atomically. `postgres` receives no `INSERT`, `UPDATE`, or
  `DELETE` table privilege; writes go only through the append function. If the
  operation is executed through an owner-capable `SET ROLE dhoip_owner`
  connection instead, remove both grants before applying.

## Application gate

Do not apply this file directly as `postgres`. It must be applied through the
separately approved owner-capable migration process. The approved process must:

1. Run as an owner-capable role that can create objects owned by `dhoip_owner`.
2. Verify the resulting owner, RLS/FORCE RLS state, policies, grants, and
   append-only triggers.
3. Record the applied file hash in the change record.
4. Confirm that `dhoip_app` and `authenticated` gained no privilege.

## Verification after application (read-only)

```sql
select c.relname,
       pg_get_userbyid(c.relowner) as owner,
       c.relrowsecurity,
       c.relforcerowsecurity
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'dhoip'
  and c.relname = 'maintenance_audit_events';

select polname, polcmd, polroles::regrole[]
from pg_policy
where polrelid = 'dhoip.maintenance_audit_events'::regclass;

select grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'dhoip'
  and table_name = 'maintenance_audit_events'
order by grantee, privilege_type;
```

## Rollback

There is no automatic rollback. Dropping the table or function after audit rows
exist is destructive and requires a separate, explicitly approved corrective
change. Do not drop it as part of the relink transaction.
