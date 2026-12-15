-- D-HOIP staff identity, department, role and permission structures
-- STATE-CHANGING. Run while acting as dhoip_owner after patient tables exist.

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

CREATE TABLE "dhoip"."permissions" (
  "key" text PRIMARY KEY NOT NULL,
  "description" text NOT NULL,
  CONSTRAINT "permissions_key_check" CHECK (length(trim("dhoip"."permissions"."key")) > 0)
);

CREATE TABLE "dhoip"."role_permissions" (
  "role_id" uuid NOT NULL,
  "permission_key" text NOT NULL,
  CONSTRAINT "role_permissions_pk" PRIMARY KEY("role_id","permission_key")
);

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
  CONSTRAINT "employees_status_check"
    CHECK ("dhoip"."employees"."status" in ('active', 'inactive', 'revoked'))
);

CREATE TABLE "dhoip"."employee_roles" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "employee_id" uuid NOT NULL,
  "role_id" uuid NOT NULL,
  "assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
  "revoked_at" timestamp with time zone
);

CREATE TABLE "dhoip"."employee_departments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "employee_id" uuid NOT NULL,
  "department_id" uuid NOT NULL,
  "assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
  "revoked_at" timestamp with time zone
);

ALTER TABLE "dhoip"."employee_departments"
  ADD CONSTRAINT "employee_departments_employee_id_employees_id_fk"
  FOREIGN KEY ("employee_id") REFERENCES "dhoip"."employees"("id")
  ON DELETE restrict ON UPDATE no action;

ALTER TABLE "dhoip"."employee_departments"
  ADD CONSTRAINT "employee_departments_department_id_departments_id_fk"
  FOREIGN KEY ("department_id") REFERENCES "dhoip"."departments"("id")
  ON DELETE restrict ON UPDATE no action;

ALTER TABLE "dhoip"."employee_roles"
  ADD CONSTRAINT "employee_roles_employee_id_employees_id_fk"
  FOREIGN KEY ("employee_id") REFERENCES "dhoip"."employees"("id")
  ON DELETE restrict ON UPDATE no action;

ALTER TABLE "dhoip"."employee_roles"
  ADD CONSTRAINT "employee_roles_role_id_roles_id_fk"
  FOREIGN KEY ("role_id") REFERENCES "dhoip"."roles"("id")
  ON DELETE restrict ON UPDATE no action;

ALTER TABLE "dhoip"."role_permissions"
  ADD CONSTRAINT "role_permissions_role_id_roles_id_fk"
  FOREIGN KEY ("role_id") REFERENCES "dhoip"."roles"("id")
  ON DELETE restrict ON UPDATE no action;

ALTER TABLE "dhoip"."role_permissions"
  ADD CONSTRAINT "role_permissions_permission_key_permissions_key_fk"
  FOREIGN KEY ("permission_key") REFERENCES "dhoip"."permissions"("key")
  ON DELETE restrict ON UPDATE no action;

CREATE UNIQUE INDEX "departments_code_key" ON "dhoip"."departments" USING btree ("code");
CREATE INDEX "departments_name_idx" ON "dhoip"."departments" USING btree ("name");
CREATE INDEX "employee_departments_employee_idx" ON "dhoip"."employee_departments" USING btree ("employee_id");
CREATE INDEX "employee_departments_department_idx" ON "dhoip"."employee_departments" USING btree ("department_id");
CREATE INDEX "employee_roles_employee_idx" ON "dhoip"."employee_roles" USING btree ("employee_id");
CREATE INDEX "employee_roles_role_idx" ON "dhoip"."employee_roles" USING btree ("role_id");
CREATE UNIQUE INDEX "employees_clerk_user_id_key" ON "dhoip"."employees" USING btree ("clerk_user_id");
CREATE UNIQUE INDEX "employees_employee_number_key" ON "dhoip"."employees" USING btree ("employee_number");
CREATE INDEX "employees_name_idx" ON "dhoip"."employees" USING btree ("last_name", "first_name");
CREATE INDEX "role_permissions_permission_idx" ON "dhoip"."role_permissions" USING btree ("permission_key");
CREATE UNIQUE INDEX "roles_key_key" ON "dhoip"."roles" USING btree ("key");
CREATE INDEX "roles_name_idx" ON "dhoip"."roles" USING btree ("name");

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
