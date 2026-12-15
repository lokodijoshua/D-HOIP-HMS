-- DHOIP-REVIEWED-MIGRATION
-- H1: separate system administration from clinical and PHI access.
-- This migration is additive and does not rewrite historical migrations.
CREATE FUNCTION dhoip.enforce_system_admin_permission_separation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, dhoip, pg_temp
AS $$
DECLARE
  v_role_key text;
BEGIN
  SELECT r.key INTO v_role_key FROM dhoip.roles r WHERE r.id = NEW.role_id;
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
ALTER FUNCTION dhoip.enforce_system_admin_permission_separation() OWNER TO dhoip_owner;
--> statement-breakpoint
DROP TRIGGER IF EXISTS role_permissions_system_admin_separation ON dhoip.role_permissions;
CREATE TRIGGER role_permissions_system_admin_separation
BEFORE INSERT OR UPDATE ON dhoip.role_permissions
FOR EACH ROW EXECUTE FUNCTION dhoip.enforce_system_admin_permission_separation();
--> statement-breakpoint


DELETE FROM "dhoip"."role_permissions" rp
USING "dhoip"."roles" r, "dhoip"."permissions" p
WHERE rp.role_id = r.id
  AND rp.permission_key = p.key
  AND r.key = 'system_admin'
  AND p.key NOT IN (
    'employee.manage',
    'department.manage',
    'department.create',
    'department.admin.all',
    'role.manage',
    'system.admin'
  );
--> statement-breakpoint

DROP POLICY IF EXISTS "patients_require_active_department" ON "dhoip"."patients";
CREATE POLICY "patients_require_active_department" ON "dhoip"."patients"
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (
    exists (
      select 1
      from dhoip.employees e
      where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
        and e.status = 'active'
        and exists (
          select 1
          from dhoip.employee_departments ed
          join dhoip.departments d on d.id = ed.department_id
          where ed.employee_id = e.id
            and ed.revoked_at is null
            and d.active
        )
    )
  )
  WITH CHECK (
    exists (
      select 1
      from dhoip.employees e
      where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
        and e.status = 'active'
        and exists (
          select 1
          from dhoip.employee_departments ed
          join dhoip.departments d on d.id = ed.department_id
          where ed.employee_id = e.id
            and ed.revoked_at is null
            and d.active
        )
    )
  );
--> statement-breakpoint

DROP POLICY IF EXISTS "patient_audit_events_require_active_department" ON "dhoip"."patient_audit_events";
CREATE POLICY "patient_audit_events_require_active_department" ON "dhoip"."patient_audit_events"
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (
    exists (
      select 1
      from dhoip.employees e
      where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
        and e.status = 'active'
        and exists (
          select 1
          from dhoip.employee_departments ed
          join dhoip.departments d on d.id = ed.department_id
          where ed.employee_id = e.id
            and ed.revoked_at is null
            and d.active
        )
    )
  )
  WITH CHECK (
    exists (
      select 1
      from dhoip.employees e
      where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
        and e.status = 'active'
        and exists (
          select 1
          from dhoip.employee_departments ed
          join dhoip.departments d on d.id = ed.department_id
          where ed.employee_id = e.id
            and ed.revoked_at is null
            and d.active
        )
    )
  );
--> statement-breakpoint

DROP POLICY IF EXISTS "patient_submission_idempotency_require_active_department" ON "dhoip"."patient_submission_idempotency";
CREATE POLICY "patient_submission_idempotency_require_active_department" ON "dhoip"."patient_submission_idempotency"
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (
    exists (
      select 1
      from dhoip.employees e
      where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
        and e.status = 'active'
        and exists (
          select 1
          from dhoip.employee_departments ed
          join dhoip.departments d on d.id = ed.department_id
          where ed.employee_id = e.id
            and ed.revoked_at is null
            and d.active
        )
    )
  )
  WITH CHECK (
    exists (
      select 1
      from dhoip.employees e
      where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
        and e.status = 'active'
        and exists (
          select 1
          from dhoip.employee_departments ed
          join dhoip.departments d on d.id = ed.department_id
          where ed.employee_id = e.id
            and ed.revoked_at is null
            and d.active
        )
    )
  );
--> statement-breakpoint

DROP POLICY IF EXISTS "encounters_require_active_department" ON "dhoip"."encounters";
CREATE POLICY "encounters_require_active_department" ON "dhoip"."encounters"
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (
    exists (
      select 1
      from dhoip.employees e
      where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
        and e.status = 'active'
        and exists (
          select 1
          from dhoip.employee_departments ed
          join dhoip.departments d on d.id = ed.department_id
          where ed.employee_id = e.id
            and ed.revoked_at is null
            and d.active
        )
        and exists (
          select 1
          from dhoip.employee_roles er
          join dhoip.role_permissions rp on rp.role_id = er.role_id
          where er.employee_id = e.id
            and er.revoked_at is null
            and rp.permission_key in ('encounter.read', 'encounter.read.all')
        )
        and (
          exists (
            select 1
            from dhoip.employee_roles er
            join dhoip.role_permissions rp on rp.role_id = er.role_id
            where er.employee_id = e.id
              and er.revoked_at is null
              and rp.permission_key = 'encounter.read.all'
          )
          or exists (
            select 1
            from dhoip.employee_departments ed
            where ed.employee_id = e.id
              and ed.revoked_at is null
              and ed.department_id = encounters.department_id
          )
        )
    )
  )
  WITH CHECK (
    exists (
      select 1
      from dhoip.employees e
      where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
        and e.status = 'active'
        and exists (
          select 1
          from dhoip.employee_departments ed
          join dhoip.departments d on d.id = ed.department_id
          where ed.employee_id = e.id
            and ed.revoked_at is null
            and d.active
        )
        and exists (
          select 1
          from dhoip.employee_roles er
          join dhoip.role_permissions rp on rp.role_id = er.role_id
          where er.employee_id = e.id
            and er.revoked_at is null
            and rp.permission_key in ('encounter.read', 'encounter.read.all')
        )
        and (
          exists (
            select 1
            from dhoip.employee_roles er
            join dhoip.role_permissions rp on rp.role_id = er.role_id
            where er.employee_id = e.id
              and er.revoked_at is null
              and rp.permission_key = 'encounter.read.all'
          )
          or exists (
            select 1
            from dhoip.employee_departments ed
            where ed.employee_id = e.id
              and ed.revoked_at is null
              and ed.department_id = encounters.department_id
          )
        )
    )
  );
--> statement-breakpoint

DROP POLICY IF EXISTS "consultations_require_active_department" ON "dhoip"."consultations";
CREATE POLICY "consultations_require_active_department" ON "dhoip"."consultations"
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (
    exists (
      select 1
      from dhoip.encounters enc
      join dhoip.employees e on e.id = enc.clinician_id
      where enc.id = consultations.encounter_id
        and e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
        and e.status = 'active'
        and exists (
          select 1
          from dhoip.employee_departments ed
          join dhoip.departments d on d.id = ed.department_id
          where ed.employee_id = e.id
            and ed.revoked_at is null
            and d.active
        )
        and (
          exists (
            select 1
            from dhoip.employee_roles er
            join dhoip.role_permissions rp on rp.role_id = er.role_id
            where er.employee_id = e.id
              and er.revoked_at is null
              and rp.permission_key = 'encounter.read.all'
          )
          or exists (
            select 1
            from dhoip.employee_departments ed
            where ed.employee_id = e.id
              and ed.revoked_at is null
              and ed.department_id = enc.department_id
          )
        )
    )
  )
  WITH CHECK (
    exists (
      select 1
      from dhoip.encounters enc
      join dhoip.employees e on e.id = enc.clinician_id
      where enc.id = consultations.encounter_id
        and e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
        and e.status = 'active'
        and exists (
          select 1
          from dhoip.employee_departments ed
          join dhoip.departments d on d.id = ed.department_id
          where ed.employee_id = e.id
            and ed.revoked_at is null
            and d.active
        )
        and (
          exists (
            select 1
            from dhoip.employee_roles er
            join dhoip.role_permissions rp on rp.role_id = er.role_id
            where er.employee_id = e.id
              and er.revoked_at is null
              and rp.permission_key = 'encounter.read.all'
          )
          or exists (
            select 1
            from dhoip.employee_departments ed
            where ed.employee_id = e.id
              and ed.revoked_at is null
              and ed.department_id = enc.department_id
          )
        )
    )
  );
--> statement-breakpoint

DROP POLICY IF EXISTS "consultation_addenda_require_active_department" ON "dhoip"."consultation_addenda";
CREATE POLICY "consultation_addenda_require_active_department" ON "dhoip"."consultation_addenda"
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (
    exists (
      select 1
      from dhoip.consultations c
      join dhoip.encounters enc on enc.id = c.encounter_id
      join dhoip.employees e on e.id = enc.clinician_id
      where c.id = consultation_addenda.consultation_id
        and e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
        and e.status = 'active'
        and exists (
          select 1
          from dhoip.employee_departments ed
          join dhoip.departments d on d.id = ed.department_id
          where ed.employee_id = e.id
            and ed.revoked_at is null
            and d.active
        )
        and (
          exists (
            select 1
            from dhoip.employee_roles er
            join dhoip.role_permissions rp on rp.role_id = er.role_id
            where er.employee_id = e.id
              and er.revoked_at is null
              and rp.permission_key = 'encounter.read.all'
          )
          or exists (
            select 1
            from dhoip.employee_departments ed
            where ed.employee_id = e.id
              and ed.revoked_at is null
              and ed.department_id = enc.department_id
          )
        )
    )
  )
  WITH CHECK (
    exists (
      select 1
      from dhoip.consultations c
      join dhoip.encounters enc on enc.id = c.encounter_id
      join dhoip.employees e on e.id = enc.clinician_id
      where c.id = consultation_addenda.consultation_id
        and e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
        and e.status = 'active'
        and exists (
          select 1
          from dhoip.employee_departments ed
          join dhoip.departments d on d.id = ed.department_id
          where ed.employee_id = e.id
            and ed.revoked_at is null
            and d.active
        )
        and (
          exists (
            select 1
            from dhoip.employee_roles er
            join dhoip.role_permissions rp on rp.role_id = er.role_id
            where er.employee_id = e.id
              and er.revoked_at is null
              and rp.permission_key = 'encounter.read.all'
          )
          or exists (
            select 1
            from dhoip.employee_departments ed
            where ed.employee_id = e.id
              and ed.revoked_at is null
              and ed.department_id = enc.department_id
          )
        )
    )
  );
--> statement-breakpoint

DROP POLICY IF EXISTS "clinical_audit_events_require_active_department" ON "dhoip"."clinical_audit_events";
CREATE POLICY "clinical_audit_events_require_active_department" ON "dhoip"."clinical_audit_events"
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (
    exists (
      select 1
      from dhoip.encounters enc
      join dhoip.employees e on e.id = enc.clinician_id
      where enc.id = clinical_audit_events.encounter_id
        and e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
        and e.status = 'active'
        and exists (
          select 1
          from dhoip.employee_departments ed
          join dhoip.departments d on d.id = ed.department_id
          where ed.employee_id = e.id
            and ed.revoked_at is null
            and d.active
        )
        and (
          exists (
            select 1
            from dhoip.employee_roles er
            join dhoip.role_permissions rp on rp.role_id = er.role_id
            where er.employee_id = e.id
              and er.revoked_at is null
              and rp.permission_key = 'encounter.read.all'
          )
          or exists (
            select 1
            from dhoip.employee_departments ed
            where ed.employee_id = e.id
              and ed.revoked_at is null
              and ed.department_id = enc.department_id
          )
        )
    )
  )
  WITH CHECK (
    exists (
      select 1
      from dhoip.encounters enc
      join dhoip.employees e on e.id = enc.clinician_id
      where enc.id = clinical_audit_events.encounter_id
        and e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
        and e.status = 'active'
        and exists (
          select 1
          from dhoip.employee_departments ed
          join dhoip.departments d on d.id = ed.department_id
          where ed.employee_id = e.id
            and ed.revoked_at is null
            and d.active
        )
        and (
          exists (
            select 1
            from dhoip.employee_roles er
            join dhoip.role_permissions rp on rp.role_id = er.role_id
            where er.employee_id = e.id
              and er.revoked_at is null
              and rp.permission_key = 'encounter.read.all'
          )
          or exists (
            select 1
            from dhoip.employee_departments ed
            where ed.employee_id = e.id
              and ed.revoked_at is null
              and ed.department_id = enc.department_id
          )
        )
    )
  );
