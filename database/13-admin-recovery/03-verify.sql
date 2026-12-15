-- D-HOIP administrator identity repair: READ-ONLY post-repair verification.
-- Usage: psql -v employee_id=... -v orphan_clerk=... -v intended_clerk=... -f 03-verify.sql
\set ON_ERROR_STOP on
\if :{?employee_id}
\else
  DO $$ BEGIN RAISE EXCEPTION 'Missing -v employee_id'; END $$;
\endif
\if :{?orphan_clerk}
\else
  DO $$ BEGIN RAISE EXCEPTION 'Missing -v orphan_clerk'; END $$;
\endif
\if :{?intended_clerk}
\else
  DO $$ BEGIN RAISE EXCEPTION 'Missing -v intended_clerk'; END $$;
\endif

BEGIN;
SET TRANSACTION READ ONLY;
SET LOCAL ROLE dhoip_owner;

select
  e.id as employee_id,
  e.clerk_user_id,
  e.status,
  e.clerk_user_id = :'intended_clerk' as current_matches_intended,
  (select coalesce(string_agg(r.key, ',' order by r.key), '')
     from dhoip.employee_roles er
     join dhoip.roles r on r.id = er.role_id
     where er.employee_id = e.id and er.revoked_at is null)
    as active_roles,
  (select count(*) from dhoip.role_permissions rp
     join dhoip.roles r on r.id = rp.role_id
     where r.key = 'system_admin') as system_admin_permissions,
  (select count(*) from dhoip.role_permissions rp
     join dhoip.roles r on r.id = rp.role_id
     where r.key = 'system_admin'
       and rp.permission_key not in (
         'employee.manage','department.manage','department.create',
         'department.admin.all','role.manage','system.admin'))
    as system_admin_clinical_permissions,
  (select count(*) from dhoip.employees x where x.clerk_user_id = :'orphan_clerk')
    as orphan_mapped,
  (select count(*) from dhoip.employees x where x.clerk_user_id = :'intended_clerk')
    as intended_mapped,
  (select count(*) from dhoip.employee_audit_events a where a.employee_id = e.id)
    as audit_events,
  (select count(*) from dhoip.employee_audit_events a
     where a.employee_id = e.id and a.action = 'employee.identity_rebound')
    as rebound_events
from dhoip.employees e
where e.id = :'employee_id';

COMMIT;
