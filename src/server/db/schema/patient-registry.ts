import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgPolicy,
  pgSchema,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const dhoip = pgSchema("dhoip");

export const patients = dhoip
  .table(
    "patients",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      hospitalId: text("hospital_id").notNull(),
      familyName: text("family_name").notNull(),
      givenName: text("given_name").notNull(),
      middleName: text("middle_name").notNull().default(""),
      preferredName: text("preferred_name").notNull().default(""),
      nameStatus: text("name_status")
        .$type<"complete" | "partial" | "unknown">()
        .notNull()
        .default("complete"),
      sex: text("sex")
        .$type<"female" | "male" | "other" | "unknown">()
        .notNull(),
      dateOfBirth: date("date_of_birth", { mode: "string" }),
      dobPrecision: text("dob_precision")
        .$type<"exact" | "estimated" | "unknown">()
        .notNull(),
      estimatedAgeValue: integer("estimated_age_value"),
      estimatedAgeUnit: text("estimated_age_unit").$type<
        "years" | "months" | "days"
      >(),
      estimatedAgeAsOf: date("estimated_age_as_of", { mode: "string" }),
      primaryPhone: text("primary_phone").notNull(),
      secondaryPhone: text("secondary_phone").notNull().default(""),
      email: text("email").notNull().default(""),
      addressLine1: text("address_line1").notNull(),
      addressLine2: text("address_line2").notNull().default(""),
      city: text("city").notNull(),
      state: text("state").notNull(),
      postalCode: text("postal_code").notNull().default(""),
      country: text("country").notNull().default("Nigeria"),
      nextOfKinFullName: text("next_of_kin_full_name").notNull(),
      nextOfKinRelationship: text("next_of_kin_relationship").notNull(),
      nextOfKinPhone: text("next_of_kin_phone").notNull(),
      identityStatus: text("identity_status")
        .$type<"pending" | "verified">()
        .notNull()
        .default("pending"),
      registeredAt: timestamp("registered_at", {
        withTimezone: true,
        mode: "string",
      }).notNull(),
      registeredBy: text("registered_by").notNull(),
      registrationSource: text("registration_source")
        .$type<"synthetic-preview" | "database">()
        .notNull()
        .default("database"),
      duplicateReviewCandidateCount: integer(
        "duplicate_review_candidate_count",
      ),
      duplicateReviewHasStrongCandidate: boolean(
        "duplicate_review_has_strong_candidate",
      ),
      duplicateReviewOverrideReason: text("duplicate_review_override_reason"),
      createdAt: timestamp("created_at", {
        withTimezone: true,
        mode: "string",
      })
        .notNull()
        .defaultNow(),
      updatedAt: timestamp("updated_at", {
        withTimezone: true,
        mode: "string",
      })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      uniqueIndex("patients_hospital_id_key").on(table.hospitalId),
      index("patients_family_given_idx").on(
        table.familyName,
        table.givenName,
      ),
      index("patients_primary_phone_idx").on(table.primaryPhone),
      index("patients_date_of_birth_idx").on(table.dateOfBirth),
      check(
        "patients_hospital_id_format_check",
        sql`${table.hospitalId} ~ '^D2C-[0-9]{4}-[0-9]{6}$'`,
      ),
      check(
        "patients_sex_check",
        sql`${table.sex} in ('female', 'male', 'other', 'unknown')`,
      ),
      check(
        "patients_identity_status_check",
        sql`${table.identityStatus} in ('pending', 'verified')`,
      ),
      check(
        "patients_dob_precision_check",
        sql`${table.dobPrecision} in ('exact', 'estimated', 'unknown')`,
      ),
      check(
        "patients_name_status_check",
        sql`${table.nameStatus} in ('complete', 'partial', 'unknown')`,
      ),
      check(
        "patients_registration_source_check",
        sql`${table.registrationSource} in ('synthetic-preview', 'database')`,
      ),
      check(
        "patients_estimated_age_unit_check",
        sql`${table.estimatedAgeUnit} is null or ${table.estimatedAgeUnit} in ('years', 'months', 'days')`,
      ),
      check(
        "patients_estimated_age_value_check",
        sql`${table.estimatedAgeValue} is null or ${table.estimatedAgeValue} > 0`,
      ),
      check(
        "patients_dob_or_estimated_age_check",
        sql`(
          (${table.dateOfBirth} is not null
            and ${table.estimatedAgeValue} is null
            and ${table.estimatedAgeUnit} is null
            and ${table.estimatedAgeAsOf} is null)
          or
          (${table.dateOfBirth} is null
            and ${table.estimatedAgeValue} is not null
            and ${table.estimatedAgeUnit} is not null
            and ${table.estimatedAgeAsOf} is not null)
        )`,
      ),
      pgPolicy("patients_select_authenticated", {
        as: "permissive",
        for: "select",
        to: "authenticated",
        using: sql`exists (
          select 1 from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and status = 'active'
        )`,
      }),
      pgPolicy("patients_update_authorized", {
        as: "permissive",
        for: "update",
        to: "authenticated",
        using: sql`exists (
          select 1 from dhoip.employees e
          join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
          join dhoip.role_permissions rp on rp.role_id = er.role_id
          where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and e.status = 'active'
            and rp.permission_key = 'patient.update'
        )`,
        withCheck: sql`exists (
          select 1 from dhoip.employees e
          join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
          join dhoip.role_permissions rp on rp.role_id = er.role_id
          where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and e.status = 'active'
            and rp.permission_key = 'patient.update'
        )`,
      }),
      pgPolicy("patients_insert_authenticated", {
        as: "permissive",
        for: "insert",
        to: "authenticated",
        withCheck: sql`exists (
          select 1 from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and status = 'active'
        )`,
      }),
    ],
  )
  .enableRLS();

export const patientAuditEvents = dhoip
  .table(
    "patient_audit_events",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      patientId: uuid("patient_id")
        .notNull()
        .references(() => patients.id, { onDelete: "restrict" }),
      at: timestamp("at", { withTimezone: true, mode: "string" }).notNull(),
      action: text("action").notNull(),
      actor: text("actor").notNull(),
      detail: text("detail").notNull(),
    },
    (table) => [
      index("patient_audit_events_patient_at_idx").on(
        table.patientId,
        table.at,
      ),
      pgPolicy("patient_audit_events_select_authenticated", {
        as: "permissive",
        for: "select",
        to: "authenticated",
        using: sql`exists (
          select 1 from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and status = 'active'
        )`,
      }),
      pgPolicy("patient_audit_events_insert_authenticated", {
        as: "permissive",
        for: "insert",
        to: "authenticated",
        withCheck: sql`exists (
          select 1 from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and status = 'active'
        )`,
      }),
    ],
  )
  .enableRLS();

export const hospitalIdSequences = dhoip
  .table(
    "hospital_id_sequences",
    {
      year: integer("year").primaryKey(),
      lastValue: integer("last_value").notNull().default(0),
      updatedAt: timestamp("updated_at", {
        withTimezone: true,
        mode: "string",
      })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      check(
        "hospital_id_sequences_year_check",
        sql`${table.year} between 1000 and 9999`,
      ),
      check(
        "hospital_id_sequences_last_value_check",
        sql`${table.lastValue} between 0 and 999999`,
      ),
    ],
  );

export const patientSubmissionIdempotency = dhoip
  .table(
    "patient_submission_idempotency",
    {
      submissionKey: text("submission_key").primaryKey(),
      patientId: uuid("patient_id")
        .notNull()
        .references(() => patients.id, { onDelete: "restrict" }),
      payloadFingerprint: text("payload_fingerprint").notNull(),
      createdAt: timestamp("created_at", {
        withTimezone: true,
        mode: "string",
      })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      index("patient_submission_idempotency_patient_idx").on(table.patientId),
      pgPolicy("patient_submission_idempotency_select_authenticated", {
        as: "permissive",
        for: "select",
        to: "authenticated",
        using: sql`exists (
          select 1 from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and status = 'active'
        )`,
      }),
      pgPolicy("patient_submission_idempotency_insert_authenticated", {
        as: "permissive",
        for: "insert",
        to: "authenticated",
        withCheck: sql`exists (
          select 1 from dhoip.employees
          where clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and status = 'active'
        )`,
      }),
    ],
  )
  .enableRLS();
