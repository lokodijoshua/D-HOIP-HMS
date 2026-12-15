-- D-HOIP staff identity rollback
-- DESTRUCTIVE. Isolated non-production environments only.
-- Requires explicit approval. Back up the database first.
-- This does not drop the dhoip/drizzle schemas or roles.

DROP TABLE IF EXISTS "dhoip"."employee_departments";
DROP TABLE IF EXISTS "dhoip"."employee_roles";
DROP TABLE IF EXISTS "dhoip"."role_permissions";
DROP TABLE IF EXISTS "dhoip"."employees";
DROP TABLE IF EXISTS "dhoip"."permissions";
DROP TABLE IF EXISTS "dhoip"."roles";
DROP TABLE IF EXISTS "dhoip"."departments";

-- Recovery: restore from the approved backup/PITR point, then rerun the
-- ordered deployment package and verification.
