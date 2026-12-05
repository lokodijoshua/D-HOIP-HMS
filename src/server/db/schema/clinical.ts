import { sql } from "drizzle-orm";
import { patients as dhoipPatients } from "./patient-registry";
import {
  departments as dhoipDepartments,
  employees as dhoipEmployees,
} from "./staff";
import {
  check,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgSchema,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const dhoip = pgSchema("dhoip");

export const ENCOUNTER_TYPES = [
  "outpatient",
  "follow_up",
  "emergency",
  "inpatient",
] as const;
export type EncounterType = (typeof ENCOUNTER_TYPES)[number];

export const ENCOUNTER_STATUSES = ["open", "closed"] as const;
export type EncounterStatus = (typeof ENCOUNTER_STATUSES)[number];

export const CONSULTATION_STATUSES = ["draft", "final"] as const;
export type ConsultationStatus = (typeof CONSULTATION_STATUSES)[number];

export type VitalSigns = {
  temperatureC?: string;
  systolic?: string;
  diastolic?: string;
  pulse?: string;
  respiratoryRate?: string;
  oxygenSaturation?: string;
  weightKg?: string;
};

const activeEmployeePermission = (permission: string) => sql`exists (
  select 1
  from dhoip.employees e
  join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
  join dhoip.roles r on r.id = er.role_id and r.active
  join dhoip.role_permissions rp on rp.role_id = r.id
  where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
    and e.status = 'active'
    and rp.permission_key = ${permission}
)`;

export const encounters = dhoip
  .table(
    "encounters",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      patientId: uuid("patient_id")
        .notNull()
        .references(() => dhoipPatients.id, { onDelete: "restrict" }),
      clinicianId: uuid("clinician_id")
        .notNull()
        .references(() => dhoipEmployees.id, { onDelete: "restrict" }),
      departmentId: uuid("department_id")
        .notNull()
        .references(() => dhoipDepartments.id, { onDelete: "restrict" }),
      encounterType: text("encounter_type")
        .$type<EncounterType>()
        .notNull()
        .default("outpatient"),
      status: text("status")
        .$type<EncounterStatus>()
        .notNull()
        .default("open"),
      startedAt: timestamp("started_at", {
        withTimezone: true,
        mode: "string",
      })
        .notNull()
        .defaultNow(),
      closedAt: timestamp("closed_at", {
        withTimezone: true,
        mode: "string",
      }),
      closedBy: uuid("closed_by").references(() => dhoipEmployees.id, {
        onDelete: "restrict",
      }),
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
      index("encounters_patient_started_idx").on(
        table.patientId,
        table.startedAt,
      ),
      index("encounters_clinician_status_idx").on(
        table.clinicianId,
        table.status,
      ),
      index("encounters_department_started_idx").on(
        table.departmentId,
        table.startedAt,
      ),
      uniqueIndex("encounters_one_open_per_clinician_patient")
        .on(table.patientId, table.clinicianId)
        .where(sql`${table.status} = 'open'`),
      check(
        "encounters_type_check",
        sql`${table.encounterType} in ('outpatient', 'follow_up', 'emergency', 'inpatient')`,
      ),
      check(
        "encounters_status_check",
        sql`${table.status} in ('open', 'closed')`,
      ),
      check(
        "encounters_closed_check",
        sql`(${table.status} = 'open' and ${table.closedAt} is null and ${table.closedBy} is null)
          or (${table.status} = 'closed' and ${table.closedAt} is not null and ${table.closedBy} is not null)`,
      ),
      pgPolicy("encounters_select_authorized", {
        as: "permissive",
        for: "select",
        to: "authenticated",
        using: sql`exists (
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
        )`,
      }),
      pgPolicy("encounters_insert_own", {
        as: "permissive",
        for: "insert",
        to: "authenticated",
        withCheck: sql`exists (
          select 1
          from dhoip.employees e
          join dhoip.employee_roles er on er.employee_id = e.id and er.revoked_at is null
          join dhoip.role_permissions rp on rp.role_id = er.role_id
          where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and e.status = 'active'
            and rp.permission_key = 'encounter.create'
            and encounters.clinician_id = e.id
        )`,
      }),
      pgPolicy("encounters_update_own", {
        as: "permissive",
        for: "update",
        to: "authenticated",
        using: sql`exists (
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
        )`,
        withCheck: sql`exists (
          select 1
          from dhoip.employees e
          where e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and e.status = 'active'
            and encounters.clinician_id = e.id
        )`,
      }),
    ],
  )
  .enableRLS();

export const consultations = dhoip
  .table(
    "consultations",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      encounterId: uuid("encounter_id")
        .notNull()
        .unique()
        .references(() => encounters.id, { onDelete: "restrict" }),
      clinicianId: uuid("clinician_id")
        .notNull()
        .references(() => dhoipEmployees.id, { onDelete: "restrict" }),
      status: text("status")
        .$type<ConsultationStatus>()
        .notNull()
        .default("draft"),
      presentingComplaint: text("presenting_complaint").notNull().default(""),
      historyOfPresentingIllness: text("history_of_presenting_illness")
        .notNull()
        .default(""),
      medicalHistory: text("medical_history").notNull().default(""),
      surgicalHistory: text("surgical_history").notNull().default(""),
      allergies: text("allergies").notNull().default(""),
      vitalSigns: jsonb("vital_signs")
        .$type<VitalSigns>()
        .notNull()
        .default(sql`'{}'::jsonb`),
      examination: text("examination").notNull().default(""),
      assessment: text("assessment").notNull().default(""),
      diagnosis: text("diagnosis").notNull().default(""),
      treatmentPlan: text("treatment_plan").notNull().default(""),
      followUpInstructions: text("follow_up_instructions")
        .notNull()
        .default(""),
      version: integer("version").notNull().default(1),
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
      finalizedAt: timestamp("finalized_at", {
        withTimezone: true,
        mode: "string",
      }),
      finalizedBy: uuid("finalized_by").references(() => dhoipEmployees.id, {
        onDelete: "restrict",
      }),
    },
    (table) => [
      index("consultations_clinician_status_idx").on(
        table.clinicianId,
        table.status,
      ),
      check(
        "consultations_status_check",
        sql`${table.status} in ('draft', 'final')`,
      ),
      check(
        "consultations_final_check",
        sql`(${table.status} = 'draft' and ${table.finalizedAt} is null and ${table.finalizedBy} is null)
          or (${table.status} = 'final' and ${table.finalizedAt} is not null and ${table.finalizedBy} is not null)`,
      ),
      pgPolicy("consultations_select_own", {
        as: "permissive",
        for: "select",
        to: "authenticated",
        using: sql`exists (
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
        )`,
      }),
      pgPolicy("consultations_insert_draft", {
        as: "permissive",
        for: "insert",
        to: "authenticated",
        withCheck: sql`${table.status} = 'draft' and exists (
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
        )`,
      }),
      pgPolicy("consultations_update_draft", {
        as: "permissive",
        for: "update",
        to: "authenticated",
        using: sql`${table.status} = 'draft' and exists (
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
        )`,
        withCheck: sql`${table.status} in ('draft', 'final')`,
      }),
    ],
  )
  .enableRLS();

export const consultationAddenda = dhoip
  .table(
    "consultation_addenda",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      consultationId: uuid("consultation_id")
        .notNull()
        .references(() => consultations.id, { onDelete: "restrict" }),
      authorId: uuid("author_id")
        .notNull()
        .references(() => dhoipEmployees.id, { onDelete: "restrict" }),
      reason: text("reason").notNull(),
      content: text("content").notNull(),
      createdAt: timestamp("created_at", {
        withTimezone: true,
        mode: "string",
      })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      index("consultation_addenda_consultation_idx").on(
        table.consultationId,
        table.createdAt,
      ),
      check(
        "consultation_addenda_reason_check",
        sql`length(trim(${table.reason})) >= 3`,
      ),
      check(
        "consultation_addenda_content_check",
        sql`length(trim(${table.content})) >= 3`,
      ),
      pgPolicy("consultation_addenda_select_own", {
        as: "permissive",
        for: "select",
        to: "authenticated",
        using: sql`exists (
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
        )`,
      }),
      pgPolicy("consultation_addenda_insert_own", {
        as: "permissive",
        for: "insert",
        to: "authenticated",
        withCheck: sql`exists (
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
        )`,
      }),
    ],
  )
  .enableRLS();

export const clinicalAuditEvents = dhoip
  .table(
    "clinical_audit_events",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      actorId: uuid("actor_id")
        .notNull()
        .references(() => dhoipEmployees.id, { onDelete: "restrict" }),
      action: text("action").notNull(),
      encounterId: uuid("encounter_id")
        .notNull()
        .references(() => encounters.id, { onDelete: "restrict" }),
      consultationId: uuid("consultation_id").references(() => consultations.id, {
        onDelete: "restrict",
      }),
      detail: text("detail").notNull(),
      at: timestamp("at", { withTimezone: true, mode: "string" })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      index("clinical_audit_events_encounter_at_idx").on(
        table.encounterId,
        table.at,
      ),
      pgPolicy("clinical_audit_events_select_own", {
        as: "permissive",
        for: "select",
        to: "authenticated",
        using: sql`exists (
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
        )`,
      }),
      pgPolicy("clinical_audit_events_insert_own", {
        as: "permissive",
        for: "insert",
        to: "authenticated",
        withCheck: sql`exists (
          select 1
          from dhoip.encounters enc
          join dhoip.employees e on e.id = enc.clinician_id
          where enc.id = clinical_audit_events.encounter_id
            and e.clerk_user_id = current_setting('request.jwt.claim.sub', true)
            and e.status = 'active'
            and enc.clinician_id = e.id
            and clinical_audit_events.actor_id = e.id
        )`,
      }),
    ],
  )
  .enableRLS();

export const departmentAuditEvents = dhoip
  .table(
    "department_audit_events",
    {
      id: uuid("id").primaryKey().defaultRandom(),
      departmentId: uuid("department_id")
        .notNull()
        .references(() => dhoipDepartments.id, { onDelete: "restrict" }),
      actorId: uuid("actor_id")
        .notNull()
        .references(() => dhoipEmployees.id, { onDelete: "restrict" }),
      action: text("action").notNull(),
      detail: text("detail").notNull(),
      at: timestamp("at", { withTimezone: true, mode: "string" })
        .notNull()
        .defaultNow(),
    },
    (table) => [
      index("department_audit_events_department_at_idx").on(
        table.departmentId,
        table.at,
      ),
      pgPolicy("department_audit_events_select_managed", {
        as: "permissive",
        for: "select",
        to: "authenticated",
        using: sql`current_setting('request.dhoip.manage_departments', true) = 'true'
          and department_audit_events.department_id::text = any(
            string_to_array(current_setting('request.dhoip.department_ids', true), ',')
          )`,
      }),
      pgPolicy("department_audit_events_insert_managed", {
        as: "permissive",
        for: "insert",
        to: "authenticated",
        withCheck: sql`current_setting('request.dhoip.manage_departments', true) = 'true'
          and department_audit_events.department_id::text = any(
            string_to_array(current_setting('request.dhoip.department_ids', true), ',')
          )`,
      }),
    ],
  )
  .enableRLS();



export type Encounter = typeof encounters.$inferSelect;
export type Consultation = typeof consultations.$inferSelect;
export type ConsultationAddendum = typeof consultationAddenda.$inferSelect;
export type ClinicalAuditEvent = typeof clinicalAuditEvents.$inferSelect;
export type DepartmentAuditEvent = typeof departmentAuditEvents.$inferSelect;
