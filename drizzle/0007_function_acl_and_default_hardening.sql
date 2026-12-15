-- DHOIP-REVIEWED-MIGRATION
-- Stage 20: global function default ACL and explicit trigger-function revokes.

ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
--> statement-breakpoint

DO $$
DECLARE
  v_owner text;
BEGIN
  SELECT pg_get_userbyid(p.proowner) INTO v_owner
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'dhoip'
    AND p.proname = 'prevent_final_consultation_change';

  IF v_owner IS DISTINCT FROM 'dhoip_owner' THEN
    RAISE EXCEPTION USING errcode = '55000',
      message = 'prevent_final_consultation_change must be owned by dhoip_owner before ACL remediation.';
  END IF;
END;
$$;
--> statement-breakpoint

ALTER FUNCTION dhoip.prevent_final_consultation_change()
  OWNER TO dhoip_owner;
--> statement-breakpoint

REVOKE ALL ON FUNCTION dhoip.prevent_final_consultation_change()
  FROM PUBLIC, anon, authenticated;
--> statement-breakpoint

ALTER FUNCTION dhoip.prevent_final_consultation_change()
  SET search_path = pg_catalog, dhoip, pg_temp;
--> statement-breakpoint

REVOKE ALL ON FUNCTION dhoip.enforce_system_admin_permission_separation()
  FROM PUBLIC, anon, authenticated;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION dhoip.enforce_system_admin_permission_separation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
DECLARE
  v_role_key text;
BEGIN
  SELECT r.key INTO v_role_key
  FROM dhoip.roles r
  WHERE r.id = NEW.role_id;

  IF NOT FOUND OR v_role_key IS NULL THEN
    RAISE EXCEPTION USING errcode = '42501',
      message = 'Role visibility is required for the separation guard.';
  END IF;

  IF v_role_key = 'system_admin'
     AND NEW.permission_key NOT IN (
       'employee.manage',
       'department.manage',
       'department.create',
       'department.admin.all',
       'role.manage',
       'system.admin'
     ) THEN
    RAISE EXCEPTION USING errcode = '42501',
      message = 'System administrator permissions are limited to administration.';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint

ALTER FUNCTION dhoip.enforce_system_admin_permission_separation()
  OWNER TO dhoip_owner;
--> statement-breakpoint

REVOKE ALL ON FUNCTION dhoip.enforce_system_admin_permission_separation()
  FROM PUBLIC, anon, authenticated;
--> statement-breakpoint

DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  CROSS JOIN LATERAL aclexplode(
    coalesce(p.proacl, acldefault('f', p.proowner))
  ) a
  WHERE n.nspname = 'dhoip'
    AND a.grantee = 0
    AND a.privilege_type = 'EXECUTE';

  IF v_count <> 0 THEN
    RAISE EXCEPTION USING errcode = '55000',
      message = 'Public EXECUTE remains on dhoip functions.';
  END IF;

  SELECT count(*) INTO v_count
  FROM pg_roles r
  CROSS JOIN LATERAL aclexplode(
    coalesce(
      (SELECT d.defaclacl
         FROM pg_default_acl d
        WHERE d.defaclrole = r.oid
          AND d.defaclobjtype = 'f'
          AND d.defaclnamespace = 0),
      acldefault('f', r.oid)
    )
  ) a
  WHERE r.rolname = 'dhoip_owner'
    AND a.grantee = 0
    AND a.privilege_type = 'EXECUTE';

  IF v_count <> 0 THEN
    RAISE EXCEPTION USING errcode = '55000',
      message = 'Global function defaults still grant PUBLIC EXECUTE.';
  END IF;

  SELECT count(*) INTO v_count
  FROM pg_default_acl d
  JOIN pg_roles r ON r.oid = d.defaclrole
  CROSS JOIN LATERAL aclexplode(d.defaclacl) a
  WHERE d.defaclobjtype = 'f'
    AND r.rolname = 'dhoip_owner'
    AND d.defaclnamespace IN ('dhoip'::regnamespace, 'drizzle'::regnamespace)
    AND a.grantee = 0
    AND a.privilege_type = 'EXECUTE';

  IF v_count <> 0 THEN
    RAISE EXCEPTION USING errcode = '55000',
      message = 'Per-schema function defaults grant PUBLIC EXECUTE.';
  END IF;

  SELECT count(*) INTO v_count
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname IN ('dhoip', 'drizzle')
    AND pg_get_userbyid(p.proowner) <> 'dhoip_owner';

  IF v_count <> 0 THEN
    RAISE EXCEPTION USING errcode = '55000',
      message = 'Unexpected function ownership exists in dhoip or drizzle.';
  END IF;
END;
$$;
