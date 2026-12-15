-- D-HOIP patient registry row-level security
-- STATE-CHANGING. Run while acting as dhoip_owner.

ALTER TABLE "dhoip"."patients" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dhoip"."patients" FORCE ROW LEVEL SECURITY;

ALTER TABLE "dhoip"."patient_audit_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dhoip"."patient_audit_events" FORCE ROW LEVEL SECURITY;

ALTER TABLE "dhoip"."patient_submission_idempotency" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dhoip"."patient_submission_idempotency" FORCE ROW LEVEL SECURITY;

ALTER TABLE "dhoip"."departments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dhoip"."departments" FORCE ROW LEVEL SECURITY;

ALTER TABLE "dhoip"."roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dhoip"."roles" FORCE ROW LEVEL SECURITY;

ALTER TABLE "dhoip"."permissions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dhoip"."permissions" FORCE ROW LEVEL SECURITY;

ALTER TABLE "dhoip"."role_permissions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dhoip"."role_permissions" FORCE ROW LEVEL SECURITY;

ALTER TABLE "dhoip"."employees" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dhoip"."employees" FORCE ROW LEVEL SECURITY;

ALTER TABLE "dhoip"."employee_roles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dhoip"."employee_roles" FORCE ROW LEVEL SECURITY;

ALTER TABLE "dhoip"."employee_departments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "dhoip"."employee_departments" FORCE ROW LEVEL SECURITY;
