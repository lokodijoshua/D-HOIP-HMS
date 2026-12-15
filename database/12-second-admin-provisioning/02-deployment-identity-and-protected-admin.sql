-- D-HOIP second-administrator provisioning: deployment identity and Admin A protection.
--
-- STATE-CHANGING. Run only in the approved owner-capable session, before issuing
-- the first receipt. Replace the placeholders in the approved change record.
-- Do not store secrets, Clerk user IDs, email addresses, or connection strings
-- in this file or its execution log.

\set ON_ERROR_STOP on

SET ROLE dhoip_owner;

DO $$
BEGIN
  IF current_user <> 'dhoip_owner' THEN
    RAISE EXCEPTION 'This script requires SET ROLE dhoip_owner.';
  END IF;
END;
$$;

DO $$
DECLARE
  v_instance text := '<SUPABASE_PROJECT_REF>';
  v_clerk text := '<CLERK_FRONTEND_API_HOST>';
  v_admin_number text := '<ADMIN_A_EMPLOYEE_NUMBER>';
  v_admin_count integer;
  v_admin_id uuid;
  v_protected_count integer;
  v_identity dhoip.deployment_identity%ROWTYPE;
BEGIN
  IF v_instance LIKE '<%' OR v_clerk LIKE '<%' OR v_admin_number LIKE '<%' THEN
    RAISE EXCEPTION 'Replace the placeholders before running this file.';
  END IF;
  IF v_instance !~ '^[A-Za-z0-9][A-Za-z0-9._-]{2,128}$' THEN
    RAISE EXCEPTION 'Invalid deployment instance value.';
  END IF;
  IF v_clerk !~ '^[A-Za-z0-9][A-Za-z0-9.-]{2,253}$' THEN
    RAISE EXCEPTION 'Invalid Clerk frontend API host.';
  END IF;
  IF length(btrim(v_admin_number)) = 0 THEN
    RAISE EXCEPTION 'The approved Admin A employee number is required.';
  END IF;

  INSERT INTO dhoip.deployment_identity
    (singleton, instance_id, clerk_instance, environment)
  VALUES
    (true, v_instance, v_clerk, 'production')
  ON CONFLICT (singleton) DO NOTHING;

  SELECT * INTO v_identity
  FROM dhoip.deployment_identity d
  WHERE d.singleton = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deployment identity was not recorded.';
  END IF;
  IF v_identity.instance_id IS DISTINCT FROM v_instance
     OR v_identity.clerk_instance IS DISTINCT FROM v_clerk
     OR v_identity.environment IS DISTINCT FROM 'production' THEN
    RAISE EXCEPTION
      'Deployment identity already exists with different values; use a separately approved audited rotation.';
  END IF;

  SELECT count(*) INTO v_admin_count
  FROM dhoip.employees e
  WHERE e.employee_number = v_admin_number
    AND e.status = 'active'
    AND EXISTS (
      SELECT 1
      FROM dhoip.employee_roles er
      JOIN dhoip.roles r ON r.id = er.role_id
      WHERE er.employee_id = e.id
        AND er.revoked_at IS NULL
        AND r.key = 'system_admin'
        AND r.active = true
    );
  IF v_admin_count <> 1 THEN
    RAISE EXCEPTION
      'Expected exactly one active Admin A with an active system_admin role for the approved employee number; found %.',
      v_admin_count;
  END IF;

  SELECT e.id INTO v_admin_id
  FROM dhoip.employees e
  WHERE e.employee_number = v_admin_number
    AND e.status = 'active';

  INSERT INTO dhoip.protected_employees (employee_id, reason)
  VALUES (v_admin_id, 'Existing Vercel system administrator (Admin A)')
  ON CONFLICT (employee_id) DO NOTHING;

  SELECT count(*) INTO v_protected_count
  FROM dhoip.protected_employees
  WHERE employee_id = v_admin_id;
  IF v_protected_count <> 1 THEN
    RAISE EXCEPTION 'Admin A protection row was not recorded.';
  END IF;
END;
$$;

-- Read-only evidence. Contains no Clerk user ID or email.
select p.employee_id, e.employee_number, p.reason, p.created_at
from dhoip.protected_employees p
join dhoip.employees e on e.id = p.employee_id
order by p.created_at;

RESET ROLE;
