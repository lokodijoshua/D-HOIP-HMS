-- D-HOIP patient registry policies and runtime grants
-- STATE-CHANGING. Run while acting as dhoip_owner after RLS is enabled.

CREATE POLICY "patient_audit_events_select_authenticated"
  ON "dhoip"."patient_audit_events"
  AS PERMISSIVE FOR SELECT TO "authenticated" USING (exists (
          select 1 from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and status = 'active'
        ));

CREATE POLICY "patient_audit_events_insert_authenticated"
  ON "dhoip"."patient_audit_events"
  AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (exists (
          select 1 from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and status = 'active'
        ));

CREATE POLICY "patient_submission_idempotency_select_authenticated"
  ON "dhoip"."patient_submission_idempotency"
  AS PERMISSIVE FOR SELECT TO "authenticated" USING (exists (
          select 1 from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and status = 'active'
        ));

CREATE POLICY "patient_submission_idempotency_insert_authenticated"
  ON "dhoip"."patient_submission_idempotency"
  AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (exists (
          select 1 from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and status = 'active'
        ));

CREATE POLICY "patients_select_authenticated"
  ON "dhoip"."patients"
  AS PERMISSIVE FOR SELECT TO "authenticated" USING (exists (
          select 1 from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and status = 'active'
        ));

CREATE POLICY "patients_insert_authenticated"
  ON "dhoip"."patients"
  AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (exists (
          select 1 from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and status = 'active'
        ));

CREATE POLICY "departments_select_authenticated"
  ON "dhoip"."departments"
  AS PERMISSIVE FOR SELECT TO "authenticated" USING (true);

CREATE POLICY "roles_select_authenticated"
  ON "dhoip"."roles"
  AS PERMISSIVE FOR SELECT TO "authenticated" USING (true);

CREATE POLICY "permissions_select_authenticated"
  ON "dhoip"."permissions"
  AS PERMISSIVE FOR SELECT TO "authenticated" USING (true);

CREATE POLICY "role_permissions_select_authenticated"
  ON "dhoip"."role_permissions"
  AS PERMISSIVE FOR SELECT TO "authenticated" USING (true);

CREATE POLICY "employees_select_own"
  ON "dhoip"."employees"
  AS PERMISSIVE FOR SELECT TO "authenticated"
  USING ("dhoip"."employees"."clerk_user_id" = current_setting('request.jwt.claim.sub', true));

CREATE POLICY "employee_roles_select_own"
  ON "dhoip"."employee_roles"
  AS PERMISSIVE FOR SELECT TO "authenticated"
  USING ("dhoip"."employee_roles"."employee_id" = (
    select id from dhoip.employees
    where clerk_user_id = current_setting('request.jwt.claim.sub', true)
  ));

CREATE POLICY "employee_departments_select_own"
  ON "dhoip"."employee_departments"
  AS PERMISSIVE FOR SELECT TO "authenticated"
  USING ("dhoip"."employee_departments"."employee_id" = (
    select id from dhoip.employees
    where clerk_user_id = current_setting('request.jwt.claim.sub', true)
  ));

CREATE POLICY "departments_owner_provision"
  ON "dhoip"."departments"
  AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);

CREATE POLICY "roles_owner_provision"
  ON "dhoip"."roles"
  AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);

CREATE POLICY "permissions_owner_provision"
  ON "dhoip"."permissions"
  AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);

CREATE POLICY "role_permissions_owner_provision"
  ON "dhoip"."role_permissions"
  AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);

CREATE POLICY "employees_owner_provision"
  ON "dhoip"."employees"
  AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);

CREATE POLICY "employee_roles_owner_provision"
  ON "dhoip"."employee_roles"
  AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);

CREATE POLICY "employee_departments_owner_provision"
  ON "dhoip"."employee_departments"
  AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);

REVOKE ALL ON TABLE "dhoip"."patients" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE "dhoip"."patient_audit_events" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE "dhoip"."hospital_id_sequences" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE "dhoip"."patient_submission_idempotency" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE "dhoip"."departments" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE "dhoip"."roles" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE "dhoip"."permissions" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE "dhoip"."role_permissions" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE "dhoip"."employees" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE "dhoip"."employee_roles" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE "dhoip"."employee_departments" FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA "dhoip" TO authenticated;
GRANT SELECT, INSERT ON TABLE "dhoip"."patients" TO authenticated;
GRANT SELECT, INSERT ON TABLE "dhoip"."patient_audit_events" TO authenticated;
GRANT SELECT, INSERT ON TABLE "dhoip"."patient_submission_idempotency" TO authenticated;
GRANT SELECT ON TABLE "dhoip"."departments" TO authenticated;
GRANT SELECT ON TABLE "dhoip"."roles" TO authenticated;
GRANT SELECT ON TABLE "dhoip"."permissions" TO authenticated;
GRANT SELECT ON TABLE "dhoip"."role_permissions" TO authenticated;
GRANT SELECT ON TABLE "dhoip"."employees" TO authenticated;
GRANT SELECT ON TABLE "dhoip"."employee_roles" TO authenticated;
GRANT SELECT ON TABLE "dhoip"."employee_departments" TO authenticated;

