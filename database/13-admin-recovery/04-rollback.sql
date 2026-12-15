-- D-HOIP administrator identity repair: EMERGENCY rollback.
-- Re-binds the employee row from the intended Clerk identity back to the orphaned
-- identity. This re-breaks administrator access; use only under explicit approval.
-- Profile fields, roles, permissions, and departments are preserved.
--
-- Usage:
--   psql -v employee_id=... -v orphan_clerk=... -v intended_clerk=... -f 04-rollback.sql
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
select set_config('dhoip.rb.employee_id', :'employee_id', true);
select set_config('dhoip.rb.orphan_clerk', :'orphan_clerk', true);
select set_config('dhoip.rb.intended_clerk', :'intended_clerk', true);
LOCK TABLE dhoip.employee_roles, dhoip.role_permissions, dhoip.roles IN SHARE MODE;

DO $$
DECLARE
  v_employee_id uuid := current_setting('dhoip.rb.employee_id', true)::uuid;
  v_orphan text := current_setting('dhoip.rb.orphan_clerk', true);
  v_intended text := current_setting('dhoip.rb.intended_clerk', true);
  v_current text;
  v_orphan_count int;
  v_intended_count int;
  v_audit_count int;
  v_updated int;
BEGIN
  IF current_user <> 'dhoip_owner' THEN
    RAISE EXCEPTION 'Rollback must run as dhoip_owner (current_user=%).', current_user;
  END IF;
  PERFORM pg_advisory_xact_lock(293270931794);

  IF v_employee_id IS NULL OR v_orphan IS NULL OR v_intended IS NULL THEN
    RAISE EXCEPTION 'Rollback parameters are missing.';
  END IF;

  SELECT clerk_user_id INTO v_current
  FROM dhoip.employees WHERE id = v_employee_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Employee % was not found.', v_employee_id;
  END IF;
  IF v_current = v_orphan THEN
    RAISE NOTICE 'Employee % is already rolled back; no change.', v_employee_id;
    RETURN;
  END IF;
  IF v_current IS DISTINCT FROM v_intended THEN
    RAISE EXCEPTION 'Employee is not bound to the intended Clerk identifier.';
  END IF;

  SELECT count(*) INTO v_orphan_count FROM dhoip.employees WHERE clerk_user_id = v_orphan;
  IF v_orphan_count <> 0 THEN
    RAISE EXCEPTION 'The orphan Clerk identifier is already mapped.';
  END IF;
  SELECT count(*) INTO v_intended_count FROM dhoip.employees WHERE clerk_user_id = v_intended;
  IF v_intended_count <> 1 THEN
    RAISE EXCEPTION 'The intended Clerk identifier mapping is not unique.';
  END IF;

  SELECT count(*) INTO v_audit_count
  FROM dhoip.employee_audit_events WHERE employee_id = v_employee_id;

  UPDATE dhoip.employees
  SET clerk_user_id = v_orphan,
      updated_at = now()
  WHERE id = v_employee_id
    AND clerk_user_id = v_intended;
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 1 THEN
    RAISE EXCEPTION 'Rollback update affected % rows; expected 1.', v_updated;
  END IF;

  INSERT INTO dhoip.employee_audit_events (employee_id, actor_id, action, detail)
  VALUES (v_employee_id, v_employee_id, 'employee.identity_rebound_rolled_back',
    format('Administrator identity rebind rolled back under approval; actor=%s session=%s old=%s new=%s audit_before=%s.',
      current_user, session_user, v_intended, v_orphan, v_audit_count));
END
$$;

COMMIT;
