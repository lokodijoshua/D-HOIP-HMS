-- D-HOIP administrator identity repair: re-bind the existing orphaned
-- system_admin employee record to the intended Production Clerk user.
--
-- Owner-capable session required. Apply migration 0006 first. Do NOT apply 0005
-- before this repair unless you keep SET LOCAL ROLE dhoip_owner (0005's guard
-- permits owner writes). This script updates only clerk_user_id and updated_at;
-- profile fields and all roles/permissions/departments are preserved.
--
-- Usage:
--   psql -v employee_id=... -v orphan_clerk=... -v intended_clerk=... -f 02-repair.sql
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
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
SET LOCAL ROLE dhoip_owner;
select set_config('dhoip.repair.employee_id', :'employee_id', true);
select set_config('dhoip.repair.orphan_clerk', :'orphan_clerk', true);
select set_config('dhoip.repair.intended_clerk', :'intended_clerk', true);
LOCK TABLE dhoip.employee_roles, dhoip.role_permissions, dhoip.roles IN SHARE MODE;

DO $$
DECLARE
  v_employee_id uuid := current_setting('dhoip.repair.employee_id', true)::uuid;
  v_orphan text := current_setting('dhoip.repair.orphan_clerk', true);
  v_intended text := current_setting('dhoip.repair.intended_clerk', true);
  v_status text;
  v_current text;
  v_role_count int;
  v_admin_perms int;
  v_non_admin int;
  v_intended_count int;
  v_orphan_count int;
  v_audit_count int;
  v_updated int;
BEGIN
  IF current_user <> 'dhoip_owner' THEN
    RAISE EXCEPTION 'Repair must run as dhoip_owner (current_user=%).', current_user;
  END IF;
  PERFORM pg_advisory_xact_lock(293270931794);

  IF v_employee_id IS NULL OR v_orphan IS NULL OR v_intended IS NULL THEN
    RAISE EXCEPTION 'Repair parameters are missing.';
  END IF;
  IF v_intended !~ '^user_[A-Za-z0-9_-]{1,128}$'
     OR v_orphan !~ '^user_[A-Za-z0-9_-]{1,128}$' THEN
    RAISE EXCEPTION 'Clerk user identifiers are malformed.';
  END IF;
  IF v_orphan = v_intended THEN
    RAISE EXCEPTION 'Orphan and intended Clerk identifiers must differ.';
  END IF;

  SELECT status, clerk_user_id INTO v_status, v_current
  FROM dhoip.employees WHERE id = v_employee_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Employee % was not found.', v_employee_id;
  END IF;

  SELECT count(*) INTO v_admin_perms
  FROM dhoip.role_permissions rp
  JOIN dhoip.roles r on r.id = rp.role_id
  WHERE r.key = 'system_admin'
    AND rp.permission_key IN (
      'employee.manage','department.manage','department.create',
      'department.admin.all','role.manage','system.admin');
  SELECT count(*) INTO v_non_admin
  FROM dhoip.role_permissions rp
  JOIN dhoip.roles r on r.id = rp.role_id
  WHERE r.key = 'system_admin'
    AND rp.permission_key NOT IN (
      'employee.manage','department.manage','department.create',
      'department.admin.all','role.manage','system.admin');

  SELECT count(*) INTO v_intended_count FROM dhoip.employees WHERE clerk_user_id = v_intended;
  SELECT count(*) INTO v_orphan_count FROM dhoip.employees WHERE clerk_user_id = v_orphan;
  SELECT count(*) INTO v_role_count
  FROM dhoip.employee_roles er
  WHERE er.employee_id = v_employee_id AND er.revoked_at IS NULL;

  -- Idempotency: already rebound and fully consistent.
  IF v_current = v_intended THEN
    IF v_status = 'active' AND v_role_count = 1 AND v_intended_count = 1
       AND v_orphan_count = 0 AND v_admin_perms = 6 AND v_non_admin = 0 THEN
      RAISE NOTICE 'Employee % is already rebound; no change.', v_employee_id;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Employee is rebound but state is inconsistent.';
  END IF;

  IF v_current IS DISTINCT FROM v_orphan THEN
    RAISE EXCEPTION 'Employee current Clerk identifier does not match the expected orphan.';
  END IF;
  IF v_status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Employee is not active.';
  END IF;
  IF v_intended_count <> 0 THEN
    RAISE EXCEPTION 'The intended Clerk user is already mapped to an employee.';
  END IF;
  IF v_orphan_count <> 1 THEN
    RAISE EXCEPTION 'The orphan Clerk user mapping is not unique.';
  END IF;
  IF v_role_count <> 1 THEN
    RAISE EXCEPTION 'Employee must have exactly one active role; found %.', v_role_count;
  END IF;
  PERFORM 1
  FROM dhoip.employee_roles er
  JOIN dhoip.roles r on r.id = er.role_id
  WHERE er.employee_id = v_employee_id AND er.revoked_at IS NULL
    AND r.key = 'system_admin' AND r.active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Employee does not hold the active system_admin role.';
  END IF;
  IF v_admin_perms <> 6 OR v_non_admin <> 0 THEN
    RAISE EXCEPTION 'system_admin is not the separated six-permission allowlist; apply migration 0006 first.';
  END IF;

  SELECT count(*) INTO v_audit_count
  FROM dhoip.employee_audit_events WHERE employee_id = v_employee_id;

  UPDATE dhoip.employees
  SET clerk_user_id = v_intended,
      updated_at = now()
  WHERE id = v_employee_id
    AND clerk_user_id = v_orphan
    AND status = 'active';
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 1 THEN
    RAISE EXCEPTION 'Repair update affected % rows; expected 1.', v_updated;
  END IF;

  INSERT INTO dhoip.employee_audit_events (employee_id, actor_id, action, detail)
  VALUES (
    v_employee_id, v_employee_id, 'employee.identity_rebound',
    format('Administrator identity rebound; actor=%s session=%s old=%s new=%s audit_before=%s.',
      current_user, session_user, v_orphan, v_intended, v_audit_count)
  );

  RAISE NOTICE 'Repair complete for employee %; roles and audit preserved.', v_employee_id;
END
$$;

COMMIT;
