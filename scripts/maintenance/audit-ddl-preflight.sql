-- D-HOIP maintenance-audit DDL preflight.
-- READ-ONLY. Run in the Supabase Dashboard SQL Editor or an approved
-- owner-capable session. This file rolls back and changes nothing.
--
-- Interpretation:
-- - can_create_dhoip = true means the session can create the table directly.
-- - SET ROLE dhoip_owner requires a membership row with set_option = true.
-- - If both are false and is_superuser = off, do not apply the DDL from this
--   session. Use an approved owner-capable maintenance connection instead.

begin transaction read only;

select
  current_user,
  session_user,
  current_setting('is_superuser') as is_superuser;

select
  rolname,
  rolsuper,
  rolbypassrls,
  rolcanlogin
from pg_roles
where rolname = current_user;

select
  granted.rolname as granted_role,
  membership.admin_option,
  membership.inherit_option,
  membership.set_option
from pg_auth_members membership
join pg_roles granted on granted.oid = membership.roleid
join pg_roles member on member.oid = membership.member
where member.rolname = current_user;

select
  has_schema_privilege(current_user, 'dhoip', 'CREATE') as can_create_dhoip,
  has_schema_privilege(current_user, 'dhoip', 'USAGE') as can_use_dhoip;

select
  pg_get_userbyid(namespace.nspowner) as dhoip_schema_owner
from pg_namespace namespace
where namespace.nspname = 'dhoip';

select
  to_regclass('dhoip.maintenance_audit_events') as maintenance_table;

rollback;
