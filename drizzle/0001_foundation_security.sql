-- Patient registry and staff identity security hardening.
-- Run as the owner role (dhoip_owner) after the bootstrap roles and schema exist.

ALTER TABLE "dhoip"."patients" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dhoip"."patient_audit_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dhoip"."patient_submission_idempotency" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dhoip"."departments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dhoip"."roles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dhoip"."permissions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dhoip"."role_permissions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dhoip"."employees" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dhoip"."employee_roles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dhoip"."employee_departments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

REVOKE ALL ON TABLE "dhoip"."patients" FROM PUBLIC, anon, authenticated;--> statement-breakpoint
REVOKE ALL ON TABLE "dhoip"."patient_audit_events" FROM PUBLIC, anon, authenticated;--> statement-breakpoint
REVOKE ALL ON TABLE "dhoip"."hospital_id_sequences" FROM PUBLIC, anon, authenticated;--> statement-breakpoint
REVOKE ALL ON TABLE "dhoip"."patient_submission_idempotency" FROM PUBLIC, anon, authenticated;--> statement-breakpoint
REVOKE ALL ON TABLE "dhoip"."departments" FROM PUBLIC, anon, authenticated;--> statement-breakpoint
REVOKE ALL ON TABLE "dhoip"."roles" FROM PUBLIC, anon, authenticated;--> statement-breakpoint
REVOKE ALL ON TABLE "dhoip"."permissions" FROM PUBLIC, anon, authenticated;--> statement-breakpoint
REVOKE ALL ON TABLE "dhoip"."role_permissions" FROM PUBLIC, anon, authenticated;--> statement-breakpoint
REVOKE ALL ON TABLE "dhoip"."employees" FROM PUBLIC, anon, authenticated;--> statement-breakpoint
REVOKE ALL ON TABLE "dhoip"."employee_roles" FROM PUBLIC, anon, authenticated;--> statement-breakpoint
REVOKE ALL ON TABLE "dhoip"."employee_departments" FROM PUBLIC, anon, authenticated;--> statement-breakpoint

CREATE OR REPLACE FUNCTION "dhoip"."allocate_hospital_id"(alloc_year integer)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = dhoip, pg_temp
AS $$
DECLARE
  next_value integer;
BEGIN
  IF alloc_year < 1000 OR alloc_year > 9999 THEN
    RAISE EXCEPTION 'Hospital ID year is outside the supported range.';
  END IF;

  INSERT INTO dhoip.hospital_id_sequences (year, last_value)
  VALUES (alloc_year, 0)
  ON CONFLICT (year) DO NOTHING;

  SELECT last_value + 1
  INTO next_value
  FROM dhoip.hospital_id_sequences
  WHERE year = alloc_year
  FOR UPDATE;

  IF next_value > 999999 THEN
    RAISE EXCEPTION 'Hospital ID sequence is exhausted for the year.';
  END IF;

  UPDATE dhoip.hospital_id_sequences
  SET last_value = next_value, updated_at = now()
  WHERE year = alloc_year;

  RETURN format('D2C-%s-%s', alloc_year, lpad(next_value::text, 6, '0'));
END;
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION "dhoip"."allocate_hospital_id"(integer) FROM PUBLIC, anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "dhoip"."allocate_hospital_id"(integer) TO authenticated;--> statement-breakpoint

ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner IN SCHEMA dhoip
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner IN SCHEMA dhoip
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner IN SCHEMA dhoip
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner IN SCHEMA drizzle
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner IN SCHEMA drizzle
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE dhoip_owner IN SCHEMA drizzle
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;--> statement-breakpoint

GRANT USAGE ON SCHEMA "dhoip" TO authenticated;--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "dhoip"."patients" TO authenticated;--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "dhoip"."patient_audit_events" TO authenticated;--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "dhoip"."patient_submission_idempotency" TO authenticated;--> statement-breakpoint
GRANT SELECT ON TABLE "dhoip"."departments" TO authenticated;--> statement-breakpoint
GRANT SELECT ON TABLE "dhoip"."roles" TO authenticated;--> statement-breakpoint
GRANT SELECT ON TABLE "dhoip"."permissions" TO authenticated;--> statement-breakpoint
GRANT SELECT ON TABLE "dhoip"."role_permissions" TO authenticated;--> statement-breakpoint
GRANT SELECT ON TABLE "dhoip"."employees" TO authenticated;--> statement-breakpoint
GRANT SELECT ON TABLE "dhoip"."employee_roles" TO authenticated;--> statement-breakpoint
GRANT SELECT ON TABLE "dhoip"."employee_departments" TO authenticated;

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
  ('system.admin', 'Administer technical system configuration')
ON CONFLICT ("key") DO NOTHING;
