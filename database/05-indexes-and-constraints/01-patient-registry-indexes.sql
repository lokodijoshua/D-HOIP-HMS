-- D-HOIP patient registry foreign keys and indexes
-- STATE-CHANGING. Run while acting as dhoip_owner after tables exist.

ALTER TABLE "dhoip"."patient_audit_events"
  ADD CONSTRAINT "patient_audit_events_patient_id_patients_id_fk"
  FOREIGN KEY ("patient_id") REFERENCES "dhoip"."patients"("id")
  ON DELETE restrict ON UPDATE no action;

ALTER TABLE "dhoip"."patient_submission_idempotency"
  ADD CONSTRAINT "patient_submission_idempotency_patient_id_patients_id_fk"
  FOREIGN KEY ("patient_id") REFERENCES "dhoip"."patients"("id")
  ON DELETE restrict ON UPDATE no action;

CREATE INDEX "patient_audit_events_patient_at_idx"
  ON "dhoip"."patient_audit_events" USING btree ("patient_id", "at");

CREATE INDEX "patient_submission_idempotency_patient_idx"
  ON "dhoip"."patient_submission_idempotency" USING btree ("patient_id");

CREATE UNIQUE INDEX "patients_hospital_id_key"
  ON "dhoip"."patients" USING btree ("hospital_id");

CREATE INDEX "patients_family_given_idx"
  ON "dhoip"."patients" USING btree ("family_name", "given_name");

CREATE INDEX "patients_primary_phone_idx"
  ON "dhoip"."patients" USING btree ("primary_phone");

CREATE INDEX "patients_date_of_birth_idx"
  ON "dhoip"."patients" USING btree ("date_of_birth");
