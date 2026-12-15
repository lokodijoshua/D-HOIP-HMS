-- D-HOIP patient registry rollback
-- DESTRUCTIVE. Isolated non-production environments only.
-- Requires explicit approval. Back up the database first.
-- This does not drop the dhoip/drizzle schemas or roles.

DROP TABLE IF EXISTS "dhoip"."patient_submission_idempotency";
DROP TABLE IF EXISTS "dhoip"."patient_audit_events";
DROP TABLE IF EXISTS "dhoip"."patients";
DROP TABLE IF EXISTS "dhoip"."hospital_id_sequences";

-- Recovery: restore from the approved backup/PITR point, then rerun the
-- ordered deployment package and verification.
