CREATE TABLE "dhoip"."employee_audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" text NOT NULL,
	"detail" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dhoip"."employee_audit_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dhoip"."employee_audit_events" ADD CONSTRAINT "employee_audit_events_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "dhoip"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."employee_audit_events" ADD CONSTRAINT "employee_audit_events_actor_id_employees_id_fk" FOREIGN KEY ("actor_id") REFERENCES "dhoip"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "employee_audit_events_employee_at_idx" ON "dhoip"."employee_audit_events" USING btree ("employee_id","at");--> statement-breakpoint
CREATE POLICY "employee_audit_events_select_admin" ON "dhoip"."employee_audit_events" AS PERMISSIVE FOR SELECT TO "authenticated" USING (current_setting('request.dhoip.manage_employees', true) = 'true');--> statement-breakpoint
CREATE POLICY "employee_audit_events_insert_admin" ON "dhoip"."employee_audit_events" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (current_setting('request.dhoip.manage_employees', true) = 'true'
          and employee_audit_events.actor_id::text = current_setting('request.dhoip.employee_id', true));--> statement-breakpoint
ALTER POLICY "employee_departments_select_own" ON "dhoip"."employee_departments" TO authenticated USING ("dhoip"."employee_departments"."employee_id"::text = current_setting('request.dhoip.employee_id', true));
--> statement-breakpoint
ALTER TABLE "dhoip"."employee_audit_events" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "dhoip"."employees" FROM PUBLIC, anon;
REVOKE ALL ON TABLE "dhoip"."employee_roles" FROM PUBLIC, anon;
REVOKE ALL ON TABLE "dhoip"."employee_departments" FROM PUBLIC, anon;
REVOKE ALL ON TABLE "dhoip"."employee_audit_events" FROM PUBLIC, anon, authenticated;
GRANT INSERT, UPDATE ON TABLE "dhoip"."employees" TO authenticated;
GRANT INSERT, UPDATE ON TABLE "dhoip"."employee_roles" TO authenticated;
GRANT INSERT, UPDATE ON TABLE "dhoip"."employee_departments" TO authenticated;
GRANT SELECT, INSERT ON TABLE "dhoip"."employee_audit_events" TO authenticated;
--> statement-breakpoint
CREATE UNIQUE INDEX "employee_roles_active_unique" ON "dhoip"."employee_roles" USING btree ("employee_id","role_id") WHERE "dhoip"."employee_roles"."revoked_at" is null;
CREATE UNIQUE INDEX "employee_departments_active_unique" ON "dhoip"."employee_departments" USING btree ("employee_id","department_id") WHERE "dhoip"."employee_departments"."revoked_at" is null;
--> statement-breakpoint
CREATE POLICY "employees_select_admin" ON "dhoip"."employees" AS PERMISSIVE FOR SELECT TO authenticated USING (current_setting('request.dhoip.manage_employees', true) = 'true');
CREATE POLICY "employees_insert_admin" ON "dhoip"."employees" AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (current_setting('request.dhoip.manage_employees', true) = 'true');
CREATE POLICY "employees_update_admin" ON "dhoip"."employees" AS PERMISSIVE FOR UPDATE TO authenticated USING (current_setting('request.dhoip.manage_employees', true) = 'true') WITH CHECK (current_setting('request.dhoip.manage_employees', true) = 'true');
--> statement-breakpoint
CREATE POLICY "employee_roles_select_admin" ON "dhoip"."employee_roles" AS PERMISSIVE FOR SELECT TO authenticated USING (current_setting('request.dhoip.manage_roles', true) = 'true' OR current_setting('request.dhoip.manage_employees', true) = 'true');
CREATE POLICY "employee_roles_insert_admin" ON "dhoip"."employee_roles" AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (current_setting('request.dhoip.manage_roles', true) = 'true');
CREATE POLICY "employee_roles_update_admin" ON "dhoip"."employee_roles" AS PERMISSIVE FOR UPDATE TO authenticated USING (current_setting('request.dhoip.manage_roles', true) = 'true') WITH CHECK (current_setting('request.dhoip.manage_roles', true) = 'true');
--> statement-breakpoint
CREATE POLICY "employee_departments_select_admin" ON "dhoip"."employee_departments" AS PERMISSIVE FOR SELECT TO authenticated USING (current_setting('request.dhoip.manage_employees', true) = 'true');
CREATE POLICY "employee_departments_insert_admin" ON "dhoip"."employee_departments" AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (current_setting('request.dhoip.manage_employees', true) = 'true');
CREATE POLICY "employee_departments_update_admin" ON "dhoip"."employee_departments" AS PERMISSIVE FOR UPDATE TO authenticated USING (current_setting('request.dhoip.manage_employees', true) = 'true') WITH CHECK (current_setting('request.dhoip.manage_employees', true) = 'true');


--> statement-breakpoint
CREATE POLICY "employee_audit_events_owner_provision" ON "dhoip"."employee_audit_events" AS PERMISSIVE FOR ALL TO dhoip_owner USING (true) WITH CHECK (true);
