-- D-HOIP administrator identity repair: READ-ONLY preflight.
-- Requires an owner-capable session (PostgreSQL superuser or a role that can SET ROLE dhoip_owner).
-- Run after migration 0006. Supply values with psql -v (never commit identifiers or PII):
--   psql -v employee_id=... -v orphan_clerk=... -v intended_clerk=... -f 01-preflight.sql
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
  e.clerk_user_id as current_clerk_user_id,
  e.status,
  e.clerk_user_id = :'orphan_clerk' as current_matches_orphan,
  (select count(*) from dhoip.employees x where x.clerk_user_id = :'intended_clerk') = 0
    as intended_unmapped,
  (select count(*) from dhoip.employees x where x.clerk_user_id = :'orphan_clerk') = 1
    as orphan_unique,
  (select count(*) from dhoip.employee_roles er
     where er.employee_id = e.id and er.revoked_at is null) = 1
    as single_active_role,
  (select count(*) from dhoip.employee_roles er
     join dhoip.roles r on r.id = er.role_id
     where er.employee_id = e.id and er.revoked_at is null
       and r.key = 'system_admin' and r.active) = 1
    as active_system_admin,
  (select count(*) from dhoip.role_permissions rp
     join dhoip.roles r on r.id = rp.role_id
     where r.key = 'system_admin') = 6
    as system_admin_has_six_permissions,
  (select count(*) from dhoip.role_permissions rp
     join dhoip.roles r on r.id = rp.role_id
     where r.key = 'system_admin'
       and rp.permission_key not in (
         'employee.manage','department.manage','department.create',
         'department.admin.all','role.manage','system.admin')) = 0
    as system_admin_has_no_clinical_permissions,
  (select count(*) from dhoip.employee_audit_events a where a.employee_id = e.id)
    as audit_events,
  (select coalesce(string_agg(d.code, ',' order by d.code), '')
     from dhoip.employee_departments ed
     join dhoip.departments d on d.id = ed.department_id
     where ed.employee_id = e.id and ed.revoked_at is null)
    as active_department_codes
from dhoip.employees e
where e.id = :'employee_id';

COMMIT;
