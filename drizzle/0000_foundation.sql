CREATE TABLE "dhoip"."hospital_id_sequences" (
	"year" integer PRIMARY KEY NOT NULL,
	"last_value" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hospital_id_sequences_year_check" CHECK ("dhoip"."hospital_id_sequences"."year" between 1000 and 9999),
	CONSTRAINT "hospital_id_sequences_last_value_check" CHECK ("dhoip"."hospital_id_sequences"."last_value" between 0 and 999999)
);
--> statement-breakpoint
CREATE TABLE "dhoip"."patient_audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"action" text NOT NULL,
	"actor" text NOT NULL,
	"detail" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dhoip"."patient_audit_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dhoip"."patient_submission_idempotency" (
	"submission_key" text PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"payload_fingerprint" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dhoip"."patient_submission_idempotency" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dhoip"."patients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hospital_id" text NOT NULL,
	"family_name" text NOT NULL,
	"given_name" text NOT NULL,
	"middle_name" text DEFAULT '' NOT NULL,
	"preferred_name" text DEFAULT '' NOT NULL,
	"name_status" text DEFAULT 'complete' NOT NULL,
	"sex" text NOT NULL,
	"date_of_birth" date,
	"dob_precision" text NOT NULL,
	"estimated_age_value" integer,
	"estimated_age_unit" text,
	"estimated_age_as_of" date,
	"primary_phone" text NOT NULL,
	"secondary_phone" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"address_line1" text NOT NULL,
	"address_line2" text DEFAULT '' NOT NULL,
	"city" text NOT NULL,
	"state" text NOT NULL,
	"postal_code" text DEFAULT '' NOT NULL,
	"country" text DEFAULT 'Nigeria' NOT NULL,
	"next_of_kin_full_name" text NOT NULL,
	"next_of_kin_relationship" text NOT NULL,
	"next_of_kin_phone" text NOT NULL,
	"identity_status" text DEFAULT 'pending' NOT NULL,
	"registered_at" timestamp with time zone NOT NULL,
	"registered_by" text NOT NULL,
	"registration_source" text DEFAULT 'database' NOT NULL,
	"duplicate_review_candidate_count" integer,
	"duplicate_review_has_strong_candidate" boolean,
	"duplicate_review_override_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patients_hospital_id_format_check" CHECK ("dhoip"."patients"."hospital_id" ~ '^D2C-[0-9]{4}-[0-9]{6}$'),
	CONSTRAINT "patients_sex_check" CHECK ("dhoip"."patients"."sex" in ('female', 'male', 'other', 'unknown')),
	CONSTRAINT "patients_identity_status_check" CHECK ("dhoip"."patients"."identity_status" in ('pending', 'verified')),
	CONSTRAINT "patients_dob_precision_check" CHECK ("dhoip"."patients"."dob_precision" in ('exact', 'estimated', 'unknown')),
	CONSTRAINT "patients_name_status_check" CHECK ("dhoip"."patients"."name_status" in ('complete', 'partial', 'unknown')),
	CONSTRAINT "patients_registration_source_check" CHECK ("dhoip"."patients"."registration_source" in ('synthetic-preview', 'database')),
	CONSTRAINT "patients_estimated_age_unit_check" CHECK ("dhoip"."patients"."estimated_age_unit" is null or "dhoip"."patients"."estimated_age_unit" in ('years', 'months', 'days')),
	CONSTRAINT "patients_estimated_age_value_check" CHECK ("dhoip"."patients"."estimated_age_value" is null or "dhoip"."patients"."estimated_age_value" > 0),
	CONSTRAINT "patients_dob_or_estimated_age_check" CHECK ((
          ("dhoip"."patients"."date_of_birth" is not null
            and "dhoip"."patients"."estimated_age_value" is null
            and "dhoip"."patients"."estimated_age_unit" is null
            and "dhoip"."patients"."estimated_age_as_of" is null)
          or
          ("dhoip"."patients"."date_of_birth" is null
            and "dhoip"."patients"."estimated_age_value" is not null
            and "dhoip"."patients"."estimated_age_unit" is not null
            and "dhoip"."patients"."estimated_age_as_of" is not null)
        ))
);
--> statement-breakpoint
ALTER TABLE "dhoip"."patients" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dhoip"."departments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "departments_code_check" CHECK (length(trim("dhoip"."departments"."code")) > 0),
	CONSTRAINT "departments_name_check" CHECK (length(trim("dhoip"."departments"."name")) > 0)
);
--> statement-breakpoint
ALTER TABLE "dhoip"."departments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dhoip"."employee_departments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "dhoip"."employee_departments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dhoip"."employee_roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "dhoip"."employee_roles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dhoip"."employees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clerk_user_id" text NOT NULL,
	"employee_number" text,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employees_status_check" CHECK ("dhoip"."employees"."status" in ('active', 'inactive', 'revoked'))
);
--> statement-breakpoint
ALTER TABLE "dhoip"."employees" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dhoip"."permissions" (
	"key" text PRIMARY KEY NOT NULL,
	"description" text NOT NULL,
	CONSTRAINT "permissions_key_check" CHECK (length(trim("dhoip"."permissions"."key")) > 0)
);
--> statement-breakpoint
ALTER TABLE "dhoip"."permissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dhoip"."role_permissions" (
	"role_id" uuid NOT NULL,
	"permission_key" text NOT NULL,
	CONSTRAINT "role_permissions_pk" PRIMARY KEY("role_id","permission_key")
);
--> statement-breakpoint
ALTER TABLE "dhoip"."role_permissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dhoip"."roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roles_key_check" CHECK (length(trim("dhoip"."roles"."key")) > 0),
	CONSTRAINT "roles_name_check" CHECK (length(trim("dhoip"."roles"."name")) > 0)
);
--> statement-breakpoint
ALTER TABLE "dhoip"."roles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dhoip"."patient_audit_events" ADD CONSTRAINT "patient_audit_events_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "dhoip"."patients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."patient_submission_idempotency" ADD CONSTRAINT "patient_submission_idempotency_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "dhoip"."patients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."employee_departments" ADD CONSTRAINT "employee_departments_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "dhoip"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."employee_departments" ADD CONSTRAINT "employee_departments_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "dhoip"."departments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."employee_roles" ADD CONSTRAINT "employee_roles_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "dhoip"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."employee_roles" ADD CONSTRAINT "employee_roles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "dhoip"."roles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."role_permissions" ADD CONSTRAINT "role_permissions_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "dhoip"."roles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."role_permissions" ADD CONSTRAINT "role_permissions_permission_key_permissions_key_fk" FOREIGN KEY ("permission_key") REFERENCES "dhoip"."permissions"("key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "patient_audit_events_patient_at_idx" ON "dhoip"."patient_audit_events" USING btree ("patient_id","at");--> statement-breakpoint
CREATE INDEX "patient_submission_idempotency_patient_idx" ON "dhoip"."patient_submission_idempotency" USING btree ("patient_id");--> statement-breakpoint
CREATE UNIQUE INDEX "patients_hospital_id_key" ON "dhoip"."patients" USING btree ("hospital_id");--> statement-breakpoint
CREATE INDEX "patients_family_given_idx" ON "dhoip"."patients" USING btree ("family_name","given_name");--> statement-breakpoint
CREATE INDEX "patients_primary_phone_idx" ON "dhoip"."patients" USING btree ("primary_phone");--> statement-breakpoint
CREATE INDEX "patients_date_of_birth_idx" ON "dhoip"."patients" USING btree ("date_of_birth");--> statement-breakpoint
CREATE UNIQUE INDEX "departments_code_key" ON "dhoip"."departments" USING btree ("code");--> statement-breakpoint
CREATE INDEX "departments_name_idx" ON "dhoip"."departments" USING btree ("name");--> statement-breakpoint
CREATE INDEX "employee_departments_employee_idx" ON "dhoip"."employee_departments" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "employee_departments_department_idx" ON "dhoip"."employee_departments" USING btree ("department_id");--> statement-breakpoint
CREATE INDEX "employee_roles_employee_idx" ON "dhoip"."employee_roles" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "employee_roles_role_idx" ON "dhoip"."employee_roles" USING btree ("role_id");--> statement-breakpoint
CREATE UNIQUE INDEX "employees_clerk_user_id_key" ON "dhoip"."employees" USING btree ("clerk_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "employees_employee_number_key" ON "dhoip"."employees" USING btree ("employee_number");--> statement-breakpoint
CREATE INDEX "employees_name_idx" ON "dhoip"."employees" USING btree ("last_name","first_name");--> statement-breakpoint
CREATE INDEX "role_permissions_permission_idx" ON "dhoip"."role_permissions" USING btree ("permission_key");--> statement-breakpoint
CREATE UNIQUE INDEX "roles_key_key" ON "dhoip"."roles" USING btree ("key");--> statement-breakpoint
CREATE INDEX "roles_name_idx" ON "dhoip"."roles" USING btree ("name");--> statement-breakpoint
CREATE POLICY "patient_audit_events_select_authenticated" ON "dhoip"."patient_audit_events" AS PERMISSIVE FOR SELECT TO "authenticated" USING (exists (
          select 1 from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and status = 'active'
        ));--> statement-breakpoint
CREATE POLICY "patient_audit_events_insert_authenticated" ON "dhoip"."patient_audit_events" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (exists (
          select 1 from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and status = 'active'
        ));--> statement-breakpoint
CREATE POLICY "patient_submission_idempotency_select_authenticated" ON "dhoip"."patient_submission_idempotency" AS PERMISSIVE FOR SELECT TO "authenticated" USING (exists (
          select 1 from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and status = 'active'
        ));--> statement-breakpoint
CREATE POLICY "patient_submission_idempotency_insert_authenticated" ON "dhoip"."patient_submission_idempotency" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (exists (
          select 1 from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and status = 'active'
        ));--> statement-breakpoint
CREATE POLICY "patients_select_authenticated" ON "dhoip"."patients" AS PERMISSIVE FOR SELECT TO "authenticated" USING (exists (
          select 1 from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and status = 'active'
        ));--> statement-breakpoint
CREATE POLICY "patients_insert_authenticated" ON "dhoip"."patients" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (exists (
          select 1 from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and status = 'active'
        ));--> statement-breakpoint
CREATE POLICY "departments_owner_provision" ON "dhoip"."departments" AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "departments_select_authenticated" ON "dhoip"."departments" AS PERMISSIVE FOR SELECT TO "authenticated" USING (true);--> statement-breakpoint
CREATE POLICY "employee_departments_owner_provision" ON "dhoip"."employee_departments" AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "employee_departments_select_own" ON "dhoip"."employee_departments" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("dhoip"."employee_departments"."employee_id" = (
          select id from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
        ));--> statement-breakpoint
CREATE POLICY "employee_roles_owner_provision" ON "dhoip"."employee_roles" AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "employee_roles_select_own" ON "dhoip"."employee_roles" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("dhoip"."employee_roles"."employee_id" = (
          select id from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
        ));--> statement-breakpoint
CREATE POLICY "employees_owner_provision" ON "dhoip"."employees" AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "employees_select_own" ON "dhoip"."employees" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("dhoip"."employees"."clerk_user_id" = current_setting('request.jwt.claim.sub', true));--> statement-breakpoint
CREATE POLICY "permissions_owner_provision" ON "dhoip"."permissions" AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "permissions_select_authenticated" ON "dhoip"."permissions" AS PERMISSIVE FOR SELECT TO "authenticated" USING (true);--> statement-breakpoint
CREATE POLICY "role_permissions_owner_provision" ON "dhoip"."role_permissions" AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "role_permissions_select_authenticated" ON "dhoip"."role_permissions" AS PERMISSIVE FOR SELECT TO "authenticated" USING (true);--> statement-breakpoint
CREATE POLICY "roles_owner_provision" ON "dhoip"."roles" AS PERMISSIVE FOR ALL TO "dhoip_owner" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "roles_select_authenticated" ON "dhoip"."roles" AS PERMISSIVE FOR SELECT TO "authenticated" USING (true);