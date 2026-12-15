-- D-HOIP patient registry preflight
-- READ-ONLY. Run before any state-changing deployment step.

select version(), current_setting('server_version_num') as server_version_num;

select current_user::text as current_user, session_user::text as session_user;

select rolname, rolcanlogin, rolinherit, rolbypassrls, rolsuper,
       rolcreatedb, rolcreaterole
from pg_roles
where rolname in ('dhoip_app', 'dhoip_owner', 'dhoip_migrator', 'authenticated', 'anon')
order by rolname;

select to_regnamespace('dhoip') as dhoip_schema,
       to_regnamespace('drizzle') as drizzle_schema;

select n.nspname, pg_get_userbyid(n.nspowner) as owner
from pg_namespace n
where n.nspname in ('dhoip', 'drizzle')
order by n.nspname;

select to_regclass('dhoip.patients') as patients,
       to_regclass('dhoip.patient_audit_events') as patient_audit_events,
       to_regclass('dhoip.patient_submission_idempotency') as patient_submission_idempotency,
       to_regclass('dhoip.hospital_id_sequences') as hospital_id_sequences;

select c.relname, c.relrowsecurity, c.relforcerowsecurity
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'dhoip'
  and c.relname in (
    'patients',
    'patient_audit_events',
    'patient_submission_idempotency',
    'hospital_id_sequences'
  )
order by c.relname;
