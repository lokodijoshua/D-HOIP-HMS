-- D-HOIP maintenance-audit DDL verification.
-- READ-ONLY. Run after the approved DDL is applied. No secrets are queried.

select
  c.relname,
  pg_get_userbyid(c.relowner) as owner,
  c.relrowsecurity,
  c.relforcerowsecurity
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'dhoip'
  and c.relname = 'maintenance_audit_events';

select
  policyname,
  permissive,
  roles,
  cmd
from pg_policies
where schemaname = 'dhoip'
  and tablename = 'maintenance_audit_events';

select
  t.tgname
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'dhoip'
  and c.relname = 'maintenance_audit_events'
  and not t.tgisinternal
order by t.tgname;

select
  p.proname,
  pg_get_userbyid(p.proowner) as owner,
  p.prosecdef,
  p.proconfig
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'dhoip'
  and p.proname in (
    'append_maintenance_audit_event',
    'block_maintenance_audit_mutation',
    'validate_maintenance_audit_reference'
  )
order by p.proname;

select
  grantee,
  privilege_type
from information_schema.role_table_grants
where table_schema = 'dhoip'
  and table_name = 'maintenance_audit_events'
order by grantee, privilege_type;

select
  a.privilege_type
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
cross join lateral aclexplode(c.relacl) a
where n.nspname = 'dhoip'
  and c.relname = 'maintenance_audit_events'
  and a.grantee = 0;

select
  r.rolname
from pg_roles r
where r.rolname in ('anon', 'authenticated', 'dhoip_app', 'service_role')
  and has_function_privilege(
    r.oid,
    to_regprocedure(
      'dhoip.append_maintenance_audit_event(text,text,text,text,text,uuid,text,text,text,text,text,text,uuid,text,jsonb)'
    ),
    'EXECUTE'
  );
