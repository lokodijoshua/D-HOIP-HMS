-- D-HOIP patient registry core tables
-- STATE-CHANGING. Run while acting as dhoip_owner.
-- Schema dhoip must already exist (see 02-schemas-and-extensions).

CREATE TABLE "dhoip"."hospital_id_sequences" (
  "year" integer PRIMARY KEY NOT NULL,
  "last_value" integer DEFAULT 0 NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "hospital_id_sequences_year_check"
    CHECK ("dhoip"."hospital_id_sequences"."year" between 1000 and 9999),
  CONSTRAINT "hospital_id_sequences_last_value_check"
    CHECK ("dhoip"."hospital_id_sequences"."last_value" between 0 and 999999)
);

CREATE TABLE "dhoip"."patient_audit_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "patient_id" uuid NOT NULL,
  "at" timestamp with time zone NOT NULL,
  "action" text NOT NULL,
  "actor" text NOT NULL,
  "detail" text NOT NULL
);

CREATE TABLE "dhoip"."patient_submission_idempotency" (
  "submission_key" text PRIMARY KEY NOT NULL,
  "patient_id" uuid NOT NULL,
  "payload_fingerprint" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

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
  CONSTRAINT "patients_hospital_id_format_check"
    CHECK ("dhoip"."patients"."hospital_id" ~ '^D2C-[0-9]{4}-[0-9]{6}$'),
  CONSTRAINT "patients_sex_check"
    CHECK ("dhoip"."patients"."sex" in ('female', 'male', 'other', 'unknown')),
  CONSTRAINT "patients_identity_status_check"
    CHECK ("dhoip"."patients"."identity_status" in ('pending', 'verified')),
  CONSTRAINT "patients_dob_precision_check"
    CHECK ("dhoip"."patients"."dob_precision" in ('exact', 'estimated', 'unknown')),
  CONSTRAINT "patients_name_status_check"
    CHECK ("dhoip"."patients"."name_status" in ('complete', 'partial', 'unknown')),
  CONSTRAINT "patients_registration_source_check"
    CHECK ("dhoip"."patients"."registration_source" in ('synthetic-preview', 'database')),
  CONSTRAINT "patients_estimated_age_unit_check"
    CHECK ("dhoip"."patients"."estimated_age_unit" is null
      or "dhoip"."patients"."estimated_age_unit" in ('years', 'months', 'days')),
  CONSTRAINT "patients_estimated_age_value_check"
    CHECK ("dhoip"."patients"."estimated_age_value" is null
      or "dhoip"."patients"."estimated_age_value" > 0),
  CONSTRAINT "patients_dob_or_estimated_age_check"
    CHECK ((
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
