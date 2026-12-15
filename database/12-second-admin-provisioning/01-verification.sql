-- D-HOIP second-administrator provisioning and staff-write verification.
-- READ-ONLY. Run after migration 0005 in the approved owner-capable session.

\set ON_ERROR_STOP on

SET ROLE dhoip_owner;

DO $$
BEGIN
  IF current_user <> 'dhoip_owner' THEN
    RAISE EXCEPTION 'This script requires SET ROLE dhoip_owner.';
  END IF;
END;
$$;

-- 1. Tables, ownership, RLS and FORCE RLS.
select c.relname,
       pg_get_userbyid(c.relowner) as owner,
       c.relrowsecurity,
       c.relforcerowsecurity
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'dhoip'
  and c.relname in (
    'deployment_identity',
    'protected_employees',
    'signing_keys',
    'staff_write_nonces',
    'system_admin_provisioning_receipts',
    'provisioning_audit_events'
  )
order by c.relname;

-- 2. Owner-only policies.
select c.relname, p.polname, p.polcmd, p.polroles::regrole[] as roles
from pg_policy p
join pg_class c on c.oid = p.polrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'dhoip'
  and c.relname in (
    'deployment_identity',
    'protected_employees',
    'signing_keys',
    'staff_write_nonces',
    'system_admin_provisioning_receipts',
    'provisioning_audit_events'
  )
order by c.relname, p.polname;

-- 3. Guard, lifecycle and append-only triggers.
select c.relname, t.tgname, t.tgenabled
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'dhoip'
  and not t.tgisinternal
  and c.relname in (
    'employees',
    'employee_roles',
    'employee_departments',
    'protected_employees',
    'system_admin_provisioning_receipts',
    'provisioning_audit_events'
  )
order by c.relname, t.tgname;

-- 4. Functions: owner, SECURITY DEFINER and pinned search_path.
select p.proname,
       pg_get_userbyid(p.proowner) as owner,
       p.prosecdef as security_definer,
       p.proconfig
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'dhoip'
  and p.proname in (
    'hmac_sha256',
    'pgp_encrypt',
    'pgp_decrypt',
    'verify_signed_payload',
    'employee_has_permission',
    'is_protected_employee',
    'employee_has_active_system_admin',
    'ensure_signing_key',
    'append_provisioning_audit',
    'expire_matching_receipts',
    'enforce_privileged_employee_write',
    'block_provisioning_audit_mutation',
    'enforce_receipt_lifecycle',
    'issue_system_admin_receipt',
    'provision_system_admin',
    'void_system_admin_receipt',
    'provisioning_receipt_status',
    'staff_write'
  )
order by p.proname;

-- 5. Runtime roles must not execute provisioning functions; staff_write is the controlled staff boundary.
select
  has_function_privilege('authenticated', 'dhoip.staff_write(text, text)', 'EXECUTE') as authenticated_staff_write,
  has_function_privilege('authenticated', 'dhoip.provision_system_admin(text)', 'EXECUTE') as authenticated_provision,
  has_function_privilege('authenticated', 'dhoip.issue_system_admin_receipt(text, text)', 'EXECUTE') as authenticated_issue,
  has_function_privilege('authenticated', 'dhoip.void_system_admin_receipt(text, text)', 'EXECUTE') as authenticated_void,
  has_function_privilege('dhoip_provisioner', 'dhoip.provision_system_admin(text)', 'EXECUTE') as provisioner_provision,
  has_function_privilege('dhoip_provisioner', 'dhoip.provisioning_receipt_status(text)', 'EXECUTE') as provisioner_status,
  has_function_privilege('dhoip_provisioning_issuer', 'dhoip.issue_system_admin_receipt(text, text)', 'EXECUTE') as issuer_issue,
  has_function_privilege('dhoip_provisioning_issuer', 'dhoip.void_system_admin_receipt(text, text)', 'EXECUTE') as issuer_void,
  has_function_privilege('dhoip_provisioning_issuer', 'dhoip.provision_system_admin(text)', 'EXECUTE') as issuer_provision_negative,
  has_function_privilege('dhoip_provisioning_issuer', 'dhoip.provisioning_receipt_status(text)', 'EXECUTE') as issuer_status_negative,
  has_function_privilege('dhoip_provisioner', 'dhoip.issue_system_admin_receipt(text, text)', 'EXECUTE') as provisioner_issue_negative,
  has_function_privilege('dhoip_provisioner', 'dhoip.void_system_admin_receipt(text, text)', 'EXECUTE') as provisioner_void_negative,
  has_function_privilege('anon', 'dhoip.provision_system_admin(text)', 'EXECUTE') as anon_provision_negative,
  has_function_privilege('service_role', 'dhoip.provision_system_admin(text)', 'EXECUTE') as service_provision_negative,
  has_function_privilege('dhoip_app', 'dhoip.staff_write(text, text)', 'EXECUTE') as app_staff_negative;

-- 5a. Effective PUBLIC and default function ACLs.
select p.oid::regprocedure::text as function_name,
       pg_get_userbyid(p.proowner) as owner,
       has_function_privilege('public', p.oid, 'EXECUTE') as public_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'dhoip'
order by p.oid::regprocedure::text;

select count(*)::int as public_function_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
where n.nspname = 'dhoip'
  and a.grantee = 0
  and a.privilege_type = 'EXECUTE';

select count(*)::int as public_global_default_execute
from pg_roles r
cross join lateral aclexplode(
  coalesce(
    (
      select d.defaclacl
      from pg_default_acl d
      where d.defaclrole = r.oid
        and d.defaclobjtype = 'f'
        and d.defaclnamespace = 0
    ),
    acldefault('f', r.oid)
  )
) a
where r.rolname = 'dhoip_owner'
  and a.grantee = 0
  and a.privilege_type = 'EXECUTE';

-- 6. Direct runtime staff writes must be revoked; authorized reads remain.
select
  has_table_privilege('authenticated', 'dhoip.employees', 'SELECT') as employees_select,
  has_table_privilege('authenticated', 'dhoip.employees', 'INSERT') as employees_insert,
  has_table_privilege('authenticated', 'dhoip.employees', 'UPDATE') as employees_update,
  has_table_privilege('authenticated', 'dhoip.employee_roles', 'INSERT') as roles_insert,
  has_table_privilege('authenticated', 'dhoip.employee_roles', 'UPDATE') as roles_update,
  has_table_privilege('authenticated', 'dhoip.employee_departments', 'INSERT') as departments_insert,
  has_table_privilege('authenticated', 'dhoip.employee_departments', 'UPDATE') as departments_update,
  has_table_privilege('authenticated', 'dhoip.employee_audit_events', 'INSERT') as audit_insert;

-- 7. Provisioning roles must have no direct table access.
select
  has_table_privilege('dhoip_provisioner', 'dhoip.system_admin_provisioning_receipts', 'SELECT') as provisioner_receipt_select,
  has_table_privilege('dhoip_provisioner', 'dhoip.provisioning_audit_events', 'SELECT') as provisioner_audit_select,
  has_table_privilege('dhoip_provisioning_issuer', 'dhoip.system_admin_provisioning_receipts', 'SELECT') as issuer_receipt_select,
  has_table_privilege('dhoip_provisioning_issuer', 'dhoip.provisioning_audit_events', 'SELECT') as issuer_audit_select;

-- 8. Role attributes and memberships.
select rolname, rolcanlogin, rolinherit, rolbypassrls, rolsuper,
       rolcreatedb, rolcreaterole, rolreplication
from pg_roles
where rolname in ('dhoip_provisioning_issuer', 'dhoip_provisioner')
order by rolname;

select member.rolname as member, granted.rolname as granted_role,
       m.admin_option, m.inherit_option, m.set_option
from pg_auth_members m
join pg_roles member on member.oid = m.member
join pg_roles granted on granted.oid = m.roleid
where member.rolname in ('dhoip_provisioning_issuer', 'dhoip_provisioner')
order by member.rolname, granted.rolname;

select member.rolname as member, granted.rolname as granted_role,
       grantor.rolname as grantor, m.admin_option, m.inherit_option, m.set_option
from pg_auth_members m
join pg_roles member on member.oid = m.member
join pg_roles granted on granted.oid = m.roleid
join pg_roles grantor on grantor.oid = m.grantor
where granted.rolname in ('dhoip_provisioning_issuer', 'dhoip_provisioner')
order by granted.rolname, member.rolname, grantor.rolname;

select
  pg_has_role('dhoip_provisioning_issuer', 'dhoip_owner', 'SET') as issuer_owner_set,
  pg_has_role('dhoip_provisioning_issuer', 'dhoip_owner', 'USAGE') as issuer_owner_use,
  pg_has_role('dhoip_provisioner', 'dhoip_owner', 'SET') as provisioner_owner_set,
  pg_has_role('dhoip_provisioner', 'dhoip_owner', 'USAGE') as provisioner_owner_use;

-- 8a. Fail closed on the authoritative provisioning membership policy.
DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count
  FROM pg_roles
  WHERE rolname IN ('dhoip_provisioning_issuer', 'dhoip_provisioner')
    AND (
      NOT rolcanlogin
      OR rolinherit
      OR rolbypassrls
      OR rolsuper
      OR rolcreatedb
      OR rolcreaterole
      OR rolreplication
    );
  IF v_count <> 0 THEN
    RAISE EXCEPTION USING errcode = '55000',
      message = 'Provisioning roles have unexpected attributes.';
  END IF;

  SELECT count(*) INTO v_count
  FROM pg_auth_members m
  JOIN pg_roles member ON member.oid = m.member
  WHERE member.rolname IN ('dhoip_provisioning_issuer', 'dhoip_provisioner');
  IF v_count <> 0 THEN
    RAISE EXCEPTION USING errcode = '55000',
      message = 'Provisioning roles must have no outgoing memberships.';
  END IF;

  SELECT count(*) INTO v_count
  FROM pg_auth_members m
  JOIN pg_roles member ON member.oid = m.member
  JOIN pg_roles granted ON granted.oid = m.roleid
  JOIN pg_roles grantor ON grantor.oid = m.grantor
  WHERE granted.rolname IN ('dhoip_provisioning_issuer', 'dhoip_provisioner')
    AND NOT (
      member.rolname = 'postgres'
      AND grantor.rolname = 'supabase_admin'
      AND m.admin_option
      AND NOT m.inherit_option
      AND NOT m.set_option
    );
  IF v_count <> 0 THEN
    RAISE EXCEPTION USING errcode = '55000',
      message = 'Provisioning roles have an unexpected incoming membership.';
  END IF;

  SELECT count(*) INTO v_count
  FROM (
    SELECT granted.rolname
    FROM pg_auth_members m
    JOIN pg_roles member ON member.oid = m.member
    JOIN pg_roles granted ON granted.oid = m.roleid
    JOIN pg_roles grantor ON grantor.oid = m.grantor
    WHERE granted.rolname IN ('dhoip_provisioning_issuer', 'dhoip_provisioner')
      AND member.rolname = 'postgres'
      AND grantor.rolname = 'supabase_admin'
      AND m.admin_option
      AND NOT m.inherit_option
      AND NOT m.set_option
    GROUP BY granted.rolname
    HAVING count(*) > 1
  ) duplicates;
  IF v_count <> 0 THEN
    RAISE EXCEPTION USING errcode = '55000',
      message = 'Provisioning roles have duplicate bootstrap memberships.';
  END IF;

  IF pg_has_role('dhoip_provisioning_issuer', 'dhoip_owner', 'SET')
     OR pg_has_role('dhoip_provisioning_issuer', 'dhoip_owner', 'USAGE')
     OR pg_has_role('dhoip_provisioner', 'dhoip_owner', 'SET')
     OR pg_has_role('dhoip_provisioner', 'dhoip_owner', 'USAGE') THEN
    RAISE EXCEPTION USING errcode = '55000',
      message = 'Provisioning roles must not reach dhoip_owner.';
  END IF;
END;
$$;

-- 9. Signing keys and receipt states (no secrets or PII).
select key_id, purpose, active, created_at, retired_at
from dhoip.signing_keys
order by purpose, created_at;

select
  count(*) filter (where consumed_at is null and expired_at is null and voided_at is null) as active,
  count(*) filter (where consumed_at is not null) as consumed,
  count(*) filter (where expired_at is not null) as expired,
  count(*) filter (where voided_at is not null) as voided,
  count(*) filter (where redacted_at is not null) as redacted
from dhoip.system_admin_provisioning_receipts;

RESET ROLE;
