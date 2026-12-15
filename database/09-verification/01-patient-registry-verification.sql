-- D-HOIP patient registry verification
-- READ-ONLY. Run after deployment and record the results.

select c.relname,
       pg_get_userbyid(c.relowner) as owner,
       c.relrowsecurity,
       c.relforcerowsecurity
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'dhoip'
  and c.relname in (
    'patients',
    'patient_audit_events',
    'patient_submission_idempotency'
  )
order by c.relname;
-- Expected: all three patient tables owned by dhoip_owner,
-- relrowsecurity = true, relforcerowsecurity = true.

select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'dhoip'
order by tablename, policyname;
-- Expected: only authenticated-role policies for the patient registry tables.

select table_name, privilege_type, grantee
from information_schema.role_table_grants
where table_schema = 'dhoip'
  and table_name in (
    'patients',
    'patient_audit_events',
    'patient_submission_idempotency'
  )
order by table_name, grantee, privilege_type;
-- Expected: authenticated has only the privileges granted by the deployment
-- package; anon and PUBLIC have none.

select conname, contype
from pg_constraint
where conrelid in (
  'dhoip.patients'::regclass,
  'dhoip.patient_audit_events'::regclass,
  'dhoip.patient_submission_idempotency'::regclass,
  'dhoip.hospital_id_sequences'::regclass
)
order by conrelid::regclass::text, conname;
-- Expected: primary keys, foreign keys and check constraints are present.

select p.proname, pg_get_userbyid(p.proowner) as owner,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'dhoip'
  and p.proname = 'allocate_hospital_id';
-- Expected: owned by dhoip_owner; authenticated_can_execute = true.

-- FORCE RLS applies to the owner as well, so an owner count is expected to be
-- zero unless an owner policy is added. Count through the authenticated runtime
-- path when row-level verification is required.
select count(*) as owner_visible_patient_count from dhoip.patients;
-- Never record real patient data in this verification output.


select c.relname, pg_get_userbyid(c.relowner) as owner,
       c.relrowsecurity, c.relforcerowsecurity
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'dhoip'
  and c.relname in (
    'departments',
    'roles',
    'permissions',
    'role_permissions',
    'employees',
    'employee_roles',
    'employee_departments'
  )
order by c.relname;
-- Expected: all staff identity tables owned by dhoip_owner with FORCE RLS.

select schemaname, tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'dhoip'
order by tablename, policyname;
-- Expected: staff-configuration read policies and own-row employee policies.

select count(*) as employee_count from dhoip.employees;
-- Expected: zero on a fresh deployment. Provision staff through the approved
-- administrative process before using the application.

select count(*) as permission_catalog_count from dhoip.permissions;
-- Expected: 11 catalog permission rows after the foundation deployment.
