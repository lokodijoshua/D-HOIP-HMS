-- D-HOIP second-administrator provisioning roles.
--
-- STATE-CHANGING. Run only as the approved CREATEROLE administrator.
-- This script is fail-closed: it creates the two roles when absent and
-- rejects a pre-existing role with any unexpected attribute. It never
-- recreates dhoip_app, dhoip_owner, dhoip_migrator, authenticated or anon.
-- Passwords are set by the approved secret process, never in this file.

\set ON_ERROR_STOP on

DO $$
DECLARE
  v_role_name text;
  v_role record;
BEGIN
  FOREACH v_role_name IN ARRAY ARRAY[
    'dhoip_provisioning_issuer',
    'dhoip_provisioner'
  ]
  LOOP
    SELECT rolcanlogin, rolinherit, rolbypassrls, rolsuper,
           rolcreatedb, rolcreaterole, rolreplication
      INTO v_role
    FROM pg_roles
    WHERE rolname = v_role_name;

    IF NOT FOUND THEN
      EXECUTE format(
        'CREATE ROLE %I LOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION',
        v_role_name
      );
    ELSIF NOT v_role.rolcanlogin
       OR v_role.rolinherit
       OR v_role.rolbypassrls
       OR v_role.rolsuper
       OR v_role.rolcreatedb
       OR v_role.rolcreaterole
       OR v_role.rolreplication THEN
      RAISE EXCEPTION USING errcode = '55000',
        message = format(
          '%s exists with unexpected role attributes; refusing to proceed.',
          v_role_name
        );
    END IF;
  END LOOP;
END;
$$;

-- Verify the roles and their attributes before applying 0005.
select rolname, rolcanlogin, rolinherit, rolbypassrls, rolsuper,
       rolcreatedb, rolcreaterole, rolreplication
from pg_roles
where rolname in ('dhoip_provisioning_issuer', 'dhoip_provisioner')
order by rolname;

-- The only permitted incoming membership is the exact platform creator row:
-- roleid=provisioning role, member=postgres, grantor=supabase_admin,
-- ADMIN=true, INHERIT=false, SET=false. A superuser-created role has no row.
DO $$
DECLARE
  v_count integer;
BEGIN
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
  FROM pg_auth_members m
  JOIN pg_roles member ON member.oid = m.member
  WHERE member.rolname IN ('dhoip_provisioning_issuer', 'dhoip_provisioner');
  IF v_count <> 0 THEN
    RAISE EXCEPTION USING errcode = '55000',
      message = 'Provisioning roles must have no outgoing memberships.';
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
END;
$$;
