CREATE TABLE "dhoip"."clinical_audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" text NOT NULL,
	"encounter_id" uuid NOT NULL,
	"consultation_id" uuid,
	"detail" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dhoip"."clinical_audit_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dhoip"."consultation_addenda" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"consultation_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consultation_addenda_reason_check" CHECK (length(trim("dhoip"."consultation_addenda"."reason")) >= 3),
	CONSTRAINT "consultation_addenda_content_check" CHECK (length(trim("dhoip"."consultation_addenda"."content")) >= 3)
);
--> statement-breakpoint
ALTER TABLE "dhoip"."consultation_addenda" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dhoip"."consultations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"encounter_id" uuid NOT NULL,
	"clinician_id" uuid NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"presenting_complaint" text DEFAULT '' NOT NULL,
	"history_of_presenting_illness" text DEFAULT '' NOT NULL,
	"medical_history" text DEFAULT '' NOT NULL,
	"surgical_history" text DEFAULT '' NOT NULL,
	"allergies" text DEFAULT '' NOT NULL,
	"vital_signs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"examination" text DEFAULT '' NOT NULL,
	"assessment" text DEFAULT '' NOT NULL,
	"diagnosis" text DEFAULT '' NOT NULL,
	"treatment_plan" text DEFAULT '' NOT NULL,
	"follow_up_instructions" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finalized_at" timestamp with time zone,
	"finalized_by" uuid,
	CONSTRAINT "consultations_encounter_id_unique" UNIQUE("encounter_id"),
	CONSTRAINT "consultations_status_check" CHECK ("dhoip"."consultations"."status" in ('draft', 'final')),
	CONSTRAINT "consultations_final_check" CHECK (("dhoip"."consultations"."status" = 'draft' and "dhoip"."consultations"."finalized_at" is null and "dhoip"."consultations"."finalized_by" is null)
          or ("dhoip"."consultations"."status" = 'final' and "dhoip"."consultations"."finalized_at" is not null and "dhoip"."consultations"."finalized_by" is not null))
);
--> statement-breakpoint
ALTER TABLE "dhoip"."consultations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dhoip"."department_audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"department_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" text NOT NULL,
	"detail" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dhoip"."department_audit_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "dhoip"."encounters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"clinician_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"encounter_type" text DEFAULT 'outpatient' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "encounters_type_check" CHECK ("dhoip"."encounters"."encounter_type" in ('outpatient', 'follow_up', 'emergency', 'inpatient')),
	CONSTRAINT "encounters_status_check" CHECK ("dhoip"."encounters"."status" in ('open', 'closed')),
	CONSTRAINT "encounters_closed_check" CHECK (("dhoip"."encounters"."status" = 'open' and "dhoip"."encounters"."closed_at" is null and "dhoip"."encounters"."closed_by" is null)
          or ("dhoip"."encounters"."status" = 'closed' and "dhoip"."encounters"."closed_at" is not null and "dhoip"."encounters"."closed_by" is not null))
);
--> statement-breakpoint
ALTER TABLE "dhoip"."encounters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dhoip"."clinical_audit_events" ADD CONSTRAINT "clinical_audit_events_actor_id_employees_id_fk" FOREIGN KEY ("actor_id") REFERENCES "dhoip"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."clinical_audit_events" ADD CONSTRAINT "clinical_audit_events_encounter_id_encounters_id_fk" FOREIGN KEY ("encounter_id") REFERENCES "dhoip"."encounters"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."clinical_audit_events" ADD CONSTRAINT "clinical_audit_events_consultation_id_consultations_id_fk" FOREIGN KEY ("consultation_id") REFERENCES "dhoip"."consultations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."consultation_addenda" ADD CONSTRAINT "consultation_addenda_consultation_id_consultations_id_fk" FOREIGN KEY ("consultation_id") REFERENCES "dhoip"."consultations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."consultation_addenda" ADD CONSTRAINT "consultation_addenda_author_id_employees_id_fk" FOREIGN KEY ("author_id") REFERENCES "dhoip"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."consultations" ADD CONSTRAINT "consultations_encounter_id_encounters_id_fk" FOREIGN KEY ("encounter_id") REFERENCES "dhoip"."encounters"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."consultations" ADD CONSTRAINT "consultations_clinician_id_employees_id_fk" FOREIGN KEY ("clinician_id") REFERENCES "dhoip"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."consultations" ADD CONSTRAINT "consultations_finalized_by_employees_id_fk" FOREIGN KEY ("finalized_by") REFERENCES "dhoip"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."department_audit_events" ADD CONSTRAINT "department_audit_events_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "dhoip"."departments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."department_audit_events" ADD CONSTRAINT "department_audit_events_actor_id_employees_id_fk" FOREIGN KEY ("actor_id") REFERENCES "dhoip"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."encounters" ADD CONSTRAINT "encounters_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "dhoip"."patients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."encounters" ADD CONSTRAINT "encounters_clinician_id_employees_id_fk" FOREIGN KEY ("clinician_id") REFERENCES "dhoip"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."encounters" ADD CONSTRAINT "encounters_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "dhoip"."departments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dhoip"."encounters" ADD CONSTRAINT "encounters_closed_by_employees_id_fk" FOREIGN KEY ("closed_by") REFERENCES "dhoip"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clinical_audit_events_encounter_at_idx" ON "dhoip"."clinical_audit_events" USING btree ("encounter_id","at");--> statement-breakpoint
CREATE INDEX "consultation_addenda_consultation_idx" ON "dhoip"."consultation_addenda" USING btree ("consultation_id","created_at");--> statement-breakpoint
CREATE INDEX "consultations_clinician_status_idx" ON "dhoip"."consultations" USING btree ("clinician_id","status");--> statement-breakpoint
CREATE INDEX "department_audit_events_department_at_idx" ON "dhoip"."department_audit_events" USING btree ("department_id","at");--> statement-breakpoint
CREATE INDEX "encounters_patient_started_idx" ON "dhoip"."encounters" USING btree ("patient_id","started_at");--> statement-breakpoint
CREATE INDEX "encounters_clinician_status_idx" ON "dhoip"."encounters" USING btree ("clinician_id","status");--> statement-breakpoint
CREATE INDEX "encounters_department_started_idx" ON "dhoip"."encounters" USING btree ("department_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "encounters_one_open_per_clinician_patient" ON "dhoip"."encounters" USING btree ("patient_id","clinician_id") WHERE "dhoip"."encounters"."status" = 'open';--> statement-breakpoint
CREATE POLICY "departments_insert_authorized" ON "dhoip"."departments" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (current_setting('request.dhoip.create_departments', true) = 'true');--> statement-breakpoint
CREATE POLICY "departments_update_managed" ON "dhoip"."departments" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (current_setting('request.dhoip.manage_all_departments', true) = 'true'
          or (current_setting('request.dhoip.manage_departments', true) = 'true'
            and departments.id::text = any(
              string_to_array(current_setting('request.dhoip.department_ids', true), ',')
            ))) WITH CHECK (current_setting('request.dhoip.manage_all_departments', true) = 'true'
          or (current_setting('request.dhoip.manage_departments', true) = 'true'
            and departments.id::text = any(
              string_to_array(current_setting('request.dhoip.department_ids', true), ',')
            )));--> statement-breakpoint
CREATE POLICY "employee_departments_select_managed" ON "dhoip"."employee_departments" AS PERMISSIVE FOR SELECT TO "authenticated" USING (current_setting('request.dhoip.manage_departments', true) = 'true'
          and (
            current_setting('request.dhoip.manage_all_departments', true) = 'true'
            or "dhoip"."employee_departments"."department_id"::text = any(
              string_to_array(current_setting('request.dhoip.department_ids', true), ',')
            )
          ));--> statement-breakpoint
CREATE POLICY "employees_select_managed_department" ON "dhoip"."employees" AS PERMISSIVE FOR SELECT TO "authenticated" USING (current_setting('request.dhoip.manage_departments', true) = 'true'
          and exists (
            select 1 from dhoip.employee_departments ed
            where ed.employee_id = employees.id
              and ed.revoked_at is null
              and (
                current_setting('request.dhoip.manage_all_departments', true) = 'true'
                or ed.department_id::text = any(
                  string_to_array(current_setting('request.dhoip.department_ids', true), ',')
                )
              )
          ));--> statement-breakpoint
CREATE POLICY "clinical_audit_events_select_own" ON "dhoip"."clinical_audit_events" AS PERMISSIVE FOR SELECT TO "authenticated" USING (exists (
          select 1
          from dhoip.encounters enc
          join dhoip.employees e on e.id = enc.clinician_id
          where enc.id = clinical_audit_events.encounter_id
            and e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and e.status = 'active'
            and (enc.clinician_id = e.id or exists (
              select 1
              from dhoip.employee_roles er
              join dhoip.role_permissions rp on rp.role_id = er.role_id
              where er.employee_id = e.id
                and er.revoked_at is null
                and rp.permission_key = 'encounter.read.all'
            ))
        ));--> statement-breakpoint
CREATE POLICY "clinical_audit_events_insert_own" ON "dhoip"."clinical_audit_events" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (exists (
          select 1
          from dhoip.encounters enc
          join dhoip.employees e on e.id = enc.clinician_id
          where enc.id = clinical_audit_events.encounter_id
            and e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and e.status = 'active'
            and enc.clinician_id = e.id
            and clinical_audit_events.actor_id = e.id
        ));--> statement-breakpoint
CREATE POLICY "consultation_addenda_select_own" ON "dhoip"."consultation_addenda" AS PERMISSIVE FOR SELECT TO "authenticated" USING (exists (
          select 1
          from dhoip.consultations c
          join dhoip.encounters enc on enc.id = c.encounter_id
          join dhoip.employees e on e.id = enc.clinician_id
          where c.id = consultation_addenda.consultation_id
            and e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and e.status = 'active'
            and (enc.clinician_id = e.id or exists (
              select 1
              from dhoip.employee_roles er
              join dhoip.role_permissions rp on rp.role_id = er.role_id
              where er.employee_id = e.id
                and er.revoked_at is null
                and rp.permission_key = 'encounter.read.all'
            ))
        ));--> statement-breakpoint
CREATE POLICY "consultation_addenda_insert_own" ON "dhoip"."consultation_addenda" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (exists (
          select 1
          from dhoip.consultations c
          join dhoip.encounters enc on enc.id = c.encounter_id
          join dhoip.employees e on e.id = enc.clinician_id
          join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
          join dhoip.role_permissions rp on rp.role_id = er.role_id
          where c.id = consultation_addenda.consultation_id
            and c.status = 'final'
            and enc.clinician_id = e.id
            and e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and e.status = 'active'
            and rp.permission_key in ('consultation.amend', 'encounter.finalize')
            and consultation_addenda.author_id = e.id
        ));--> statement-breakpoint
CREATE POLICY "consultations_select_own" ON "dhoip"."consultations" AS PERMISSIVE FOR SELECT TO "authenticated" USING (exists (
          select 1
          from dhoip.encounters enc
          join dhoip.employees e on e.id = enc.clinician_id
          where enc.id = consultations.encounter_id
            and e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and e.status = 'active'
            and (
              enc.clinician_id = e.id
              or exists (
                select 1
                from dhoip.employee_roles er
                join dhoip.role_permissions rp on rp.role_id = er.role_id
                where er.employee_id = e.id
                  and er.revoked_at is null
                  and rp.permission_key = 'encounter.read.all'
              )
            )
        ));--> statement-breakpoint
CREATE POLICY "consultations_insert_draft" ON "dhoip"."consultations" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("dhoip"."consultations"."status" = 'draft' and exists (
          select 1
          from dhoip.encounters enc
          join dhoip.employees e on e.id = enc.clinician_id
          join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
          join dhoip.role_permissions rp on rp.role_id = er.role_id
          where enc.id = consultations.encounter_id
            and enc.status = 'open'
            and e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and e.status = 'active'
            and rp.permission_key = 'encounter.create'
            and consultations.clinician_id = e.id
        ));--> statement-breakpoint
CREATE POLICY "consultations_update_draft" ON "dhoip"."consultations" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("dhoip"."consultations"."status" = 'draft' and exists (
          select 1
          from dhoip.encounters enc
          join dhoip.employees e on e.id = enc.clinician_id
          join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
          join dhoip.role_permissions rp on rp.role_id = er.role_id
          where enc.id = consultations.encounter_id
            and enc.status = 'open'
            and e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and e.status = 'active'
            and rp.permission_key in ('encounter.create', 'encounter.finalize')
            and consultations.clinician_id = e.id
        )) WITH CHECK ("dhoip"."consultations"."status" in ('draft', 'final'));--> statement-breakpoint
CREATE POLICY "department_audit_events_select_managed" ON "dhoip"."department_audit_events" AS PERMISSIVE FOR SELECT TO "authenticated" USING (current_setting('request.dhoip.manage_departments', true) = 'true'
          and (current_setting('request.dhoip.manage_all_departments', true) = 'true'
            or department_audit_events.department_id::text = any(
              string_to_array(current_setting('request.dhoip.department_ids', true), ',')
            )));--> statement-breakpoint
CREATE POLICY "department_audit_events_insert_managed" ON "dhoip"."department_audit_events" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (current_setting('request.dhoip.manage_departments', true) = 'true'
          and (current_setting('request.dhoip.manage_all_departments', true) = 'true'
            or department_audit_events.department_id::text = any(
              string_to_array(current_setting('request.dhoip.department_ids', true), ',')
            )));--> statement-breakpoint
CREATE POLICY "encounters_select_authorized" ON "dhoip"."encounters" AS PERMISSIVE FOR SELECT TO "authenticated" USING (exists (
          select 1
          from dhoip.employees e
          where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and e.status = 'active'
            and (
              exists (
                select 1
                from dhoip.employee_roles er
                join dhoip.role_permissions rp on rp.role_id = er.role_id
                where er.employee_id = e.id
                  and er.revoked_at is null
                  and rp.permission_key in ('patient.read', 'encounter.read.all')
              )
              or (
                encounters.clinician_id = e.id
                and exists (
                  select 1
                  from dhoip.employee_roles er
                  join dhoip.role_permissions rp on rp.role_id = er.role_id
                  where er.employee_id = e.id
                    and er.revoked_at is null
                    and rp.permission_key = 'encounter.read'
                )
              )
            )
        ));--> statement-breakpoint
CREATE POLICY "encounters_insert_own" ON "dhoip"."encounters" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (exists (
          select 1
          from dhoip.employees e
          join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
          join dhoip.role_permissions rp on rp.role_id = er.role_id
          where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and e.status = 'active'
            and rp.permission_key = 'encounter.create'
            and encounters.clinician_id = e.id
        ));--> statement-breakpoint
CREATE POLICY "encounters_update_own" ON "dhoip"."encounters" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (exists (
          select 1
          from dhoip.employees e
          where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and e.status = 'active'
            and (
              encounters.clinician_id = e.id
              or exists (
                select 1
                from dhoip.employee_roles er
                join dhoip.role_permissions rp on rp.role_id = er.role_id
                where er.employee_id = e.id
                  and er.revoked_at is null
                  and rp.permission_key = 'encounter.read.all'
              )
            )
            and exists (
              select 1
              from dhoip.employee_roles er
              join dhoip.role_permissions rp on rp.role_id = er.role_id
              where er.employee_id = e.id
                and er.revoked_at is null
                and rp.permission_key in ('encounter.create', 'encounter.finalize')
            )
        )) WITH CHECK (exists (
          select 1
          from dhoip.employees e
          where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and e.status = 'active'
            and encounters.clinician_id = e.id
        ));
--> statement-breakpoint
-- Clinical and department security hardening.
ALTER TABLE "dhoip"."encounters" FORCE ROW LEVEL SECURITY;
ALTER TABLE "dhoip"."consultations" FORCE ROW LEVEL SECURITY;
ALTER TABLE "dhoip"."consultation_addenda" FORCE ROW LEVEL SECURITY;
ALTER TABLE "dhoip"."clinical_audit_events" FORCE ROW LEVEL SECURITY;
ALTER TABLE "dhoip"."department_audit_events" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "dhoip"."encounters" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE "dhoip"."consultations" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE "dhoip"."consultation_addenda" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE "dhoip"."clinical_audit_events" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE "dhoip"."department_audit_events" FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON TABLE "dhoip"."encounters" TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE "dhoip"."consultations" TO authenticated;
GRANT SELECT, INSERT ON TABLE "dhoip"."consultation_addenda" TO authenticated;
GRANT SELECT, INSERT ON TABLE "dhoip"."clinical_audit_events" TO authenticated;
GRANT SELECT, INSERT ON TABLE "dhoip"."department_audit_events" TO authenticated;
--> statement-breakpoint
-- Patient access is permission-backed, not merely "any active employee".
DROP POLICY IF EXISTS "patients_select_authenticated" ON "dhoip"."patients";
DROP POLICY IF EXISTS "patients_insert_authenticated" ON "dhoip"."patients";
DROP POLICY IF EXISTS "patient_audit_events_select_authenticated" ON "dhoip"."patient_audit_events";
DROP POLICY IF EXISTS "patient_audit_events_insert_authenticated" ON "dhoip"."patient_audit_events";
DROP POLICY IF EXISTS "patient_submission_idempotency_select_authenticated" ON "dhoip"."patient_submission_idempotency";
DROP POLICY IF EXISTS "patient_submission_idempotency_insert_authenticated" ON "dhoip"."patient_submission_idempotency";
--> statement-breakpoint
CREATE POLICY "patients_select_authorized" ON "dhoip"."patients" AS PERMISSIVE FOR SELECT TO authenticated USING (
  exists (
    select 1
    from dhoip.employees e
    join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
    join dhoip.roles r on r.id = er.role_id and r.active
    join dhoip.role_permissions rp on rp.role_id = r.id
    where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
      and e.status = 'active'
      and rp.permission_key in ('patient.search', 'patient.read')
  )
);
CREATE POLICY "patients_insert_registrar" ON "dhoip"."patients" AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (
  exists (
    select 1
    from dhoip.employees e
    join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
    join dhoip.roles r on r.id = er.role_id and r.active
    join dhoip.role_permissions rp on rp.role_id = r.id
    where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
      and e.status = 'active'
      and rp.permission_key = 'patient.register'
  )
);
CREATE POLICY "patient_audit_events_select_authorized" ON "dhoip"."patient_audit_events" AS PERMISSIVE FOR SELECT TO authenticated USING (
  exists (
    select 1
    from dhoip.employees e
    join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
    join dhoip.roles r on r.id = er.role_id and r.active
    join dhoip.role_permissions rp on rp.role_id = r.id
    where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
      and e.status = 'active'
      and rp.permission_key = 'patient.read'
  )
);
CREATE POLICY "patient_audit_events_insert_registrar" ON "dhoip"."patient_audit_events" AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (
  exists (
    select 1
    from dhoip.employees e
    join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
    join dhoip.roles r on r.id = er.role_id and r.active
    join dhoip.role_permissions rp on rp.role_id = r.id
    where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
      and e.status = 'active'
      and rp.permission_key = 'patient.register'
  )
);
CREATE POLICY "patient_submission_idempotency_select_registrar" ON "dhoip"."patient_submission_idempotency" AS PERMISSIVE FOR SELECT TO authenticated USING (
  exists (
    select 1
    from dhoip.employees e
    join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
    join dhoip.roles r on r.id = er.role_id and r.active
    join dhoip.role_permissions rp on rp.role_id = r.id
    where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
      and e.status = 'active'
      and rp.permission_key = 'patient.register'
  )
);
CREATE POLICY "patient_submission_idempotency_insert_registrar" ON "dhoip"."patient_submission_idempotency" AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (
  exists (
    select 1
    from dhoip.employees e
    join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
    join dhoip.roles r on r.id = er.role_id and r.active
    join dhoip.role_permissions rp on rp.role_id = r.id
    where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
      and e.status = 'active'
      and rp.permission_key = 'patient.register'
  )
);
--> statement-breakpoint
CREATE POLICY "department_audit_events_insert_creator" ON "dhoip"."department_audit_events" AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (
  current_setting('request.dhoip.create_departments', true) = 'true'
  and department_audit_events.actor_id = nullif(current_setting('request.dhoip.employee_id', true), '')::uuid
);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "dhoip"."prevent_final_consultation_change"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = 'final' THEN
    RAISE EXCEPTION 'Finalized clinical records are immutable; create an addendum.';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "consultations_prevent_final_change" ON "dhoip"."consultations";
CREATE TRIGGER "consultations_prevent_final_change"
BEFORE UPDATE OR DELETE ON "dhoip"."consultations"
FOR EACH ROW EXECUTE FUNCTION "dhoip"."prevent_final_consultation_change"();
--> statement-breakpoint
INSERT INTO "dhoip"."permissions" ("key", "description") VALUES
  ('patient.search', 'Search patient records'),
  ('patient.read', 'Read patient records'),
  ('patient.register', 'Register patients'),
  ('patient.duplicate.review', 'Review duplicate candidates'),
  ('patient.duplicate.override', 'Override a strong duplicate candidate'),
  ('encounter.read', 'Read encounters'),
  ('encounter.create', 'Create encounters'),
  ('employee.manage', 'Manage employee accounts'),
  ('department.manage', 'Manage departments'),
  ('role.manage', 'Manage roles and permissions'),
  ('system.admin', 'Administer technical system configuration'),
  ('encounter.read.all', 'Read all encounters for oversight'),
  ('encounter.finalize', 'Finalize an encounter consultation'),
  ('consultation.amend', 'Add an addendum to a finalized consultation'),
  ('department.create', 'Create a department'),
  ('department.admin.all', 'Manage every department')
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "dhoip"."roles" ("key", "name", "description", "active") VALUES
  ('registry', 'Registry Officer', 'Patient registration and registry operations', true),
  ('doctor', 'Doctor', 'Clinical consultation and encounter documentation', true),
  ('department_admin', 'Department Administrator', 'Department-scoped administration', true),
  ('system_admin', 'System Administrator', 'Hospital-wide configuration and access administration', true)
ON CONFLICT ("key") DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, active = true;
--> statement-breakpoint
INSERT INTO "dhoip"."role_permissions" ("role_id", "permission_key")
SELECT r.id, p.key
FROM "dhoip"."roles" r
JOIN "dhoip"."permissions" p ON p.key IN (
  'patient.search', 'patient.read', 'patient.register',
  'patient.duplicate.review', 'patient.duplicate.override'
)
WHERE r.key = 'registry'
ON CONFLICT ("role_id", "permission_key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "dhoip"."role_permissions" ("role_id", "permission_key")
SELECT r.id, p.key
FROM "dhoip"."roles" r
JOIN "dhoip"."permissions" p ON p.key IN (
  'patient.search', 'patient.read', 'encounter.read', 'encounter.create',
  'encounter.finalize', 'consultation.amend'
)
WHERE r.key = 'doctor'
ON CONFLICT ("role_id", "permission_key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "dhoip"."role_permissions" ("role_id", "permission_key")
SELECT r.id, p.key
FROM "dhoip"."roles" r
JOIN "dhoip"."permissions" p ON p.key IN ('department.manage')
WHERE r.key = 'department_admin'
ON CONFLICT ("role_id", "permission_key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "dhoip"."role_permissions" ("role_id", "permission_key")
SELECT r.id, p.key
FROM "dhoip"."roles" r
CROSS JOIN "dhoip"."permissions" p
WHERE r.key = 'system_admin'
ON CONFLICT ("role_id", "permission_key") DO NOTHING;



--> statement-breakpoint
DROP POLICY IF EXISTS "employee_departments_select_own" ON "dhoip"."employee_departments";
CREATE POLICY "employee_departments_select_own" ON "dhoip"."employee_departments" AS PERMISSIVE FOR SELECT TO authenticated USING (
  "dhoip"."employee_departments"."employee_id"::text = current_setting('request.dhoip.employee_id', true)
);

--> statement-breakpoint
GRANT INSERT, UPDATE ON TABLE "dhoip"."departments" TO authenticated;

--> statement-breakpoint
INSERT INTO "dhoip"."permissions" ("key", "description") VALUES
  ('patient.update', 'Update patient demographic/contact details')
ON CONFLICT ("key") DO NOTHING;
INSERT INTO "dhoip"."role_permissions" ("role_id", "permission_key")
SELECT r.id, 'patient.update' FROM "dhoip"."roles" r WHERE r.key = 'registry'
ON CONFLICT ("role_id", "permission_key") DO NOTHING;
GRANT UPDATE ON TABLE "dhoip"."patients" TO authenticated;
CREATE POLICY "patients_update_authorized" ON "dhoip"."patients" AS PERMISSIVE FOR UPDATE TO authenticated USING (
  exists (
    select 1 from dhoip.employees e
    join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
    join dhoip.role_permissions rp on rp.role_id = er.role_id
    where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
      and e.status = 'active'
      and rp.permission_key = 'patient.update'
  )
) WITH CHECK (
  exists (
    select 1 from dhoip.employees e
    join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
    join dhoip.role_permissions rp on rp.role_id = er.role_id
    where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
      and e.status = 'active'
      and rp.permission_key = 'patient.update'
  )
);

--> statement-breakpoint
INSERT INTO "dhoip"."role_permissions" ("role_id", "permission_key")
SELECT r.id, 'patient.update' FROM "dhoip"."roles" r WHERE r.key = 'system_admin'
ON CONFLICT ("role_id", "permission_key") DO NOTHING;
