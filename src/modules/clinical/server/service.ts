import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import {
  hasPermission,
  requireActiveDepartment,
  requirePermission,
  StaffPermissionDeniedError,
  withCurrentEmployee,
} from "@/server/auth/staff";
import { PERMISSIONS } from "@/server/auth/permissions";
import type { Database } from "@/server/db/client";
import {
  clinicalAuditEvents,
  consultationAddenda,
  consultations,
  encounters,
  type Consultation,
  type Encounter,
  type VitalSigns,
} from "@/server/db/schema/clinical";
import { departments, employees } from "@/server/db/schema/staff";
import { patients } from "@/server/db/schema/patient-registry";
import type { DbTransaction } from "@/server/db/transaction";
import { DrizzlePatientRepository } from "@/modules/patient-registry/server/drizzle-repository";
import type {
  ClinicalWorkspace,
  ConsultationAddendumRecord,
  ConsultationFieldErrors,
  ConsultationRecord,
  EncounterSummary,
  SaveConsultationInput,
  StartEncounterInput,
} from "../domain/types";
import { validateForFinalization } from "../domain/validation";

export class ConsultationFinalizedError extends Error {
  constructor() {
    super("This consultation is finalized and cannot be edited.");
    this.name = "ConsultationFinalizedError";
  }
}

export class ConsultationValidationError extends Error {
  constructor(readonly errors: ConsultationFieldErrors) {
    super("The consultation is not ready to finalize.");
    this.name = "ConsultationValidationError";
  }
}

export class EncounterConflictError extends Error {
  constructor() {
    super("You already have an open encounter for this patient.");
    this.name = "EncounterConflictError";
  }
}

type EncounterQueryRow = {
  encounter: Encounter;
  clinicianFirstName: string | null;
  clinicianLastName: string | null;
  departmentName: string | null;
};

function mapEncounter(row: EncounterQueryRow): EncounterSummary {
  const clinicianName =
    [row.clinicianFirstName, row.clinicianLastName].filter(Boolean).join(" ") ||
    "Clinician";
  return {
    id: row.encounter.id,
    patientId: row.encounter.patientId,
    encounterType: row.encounter.encounterType,
    status: row.encounter.status,
    startedAt: row.encounter.startedAt,
    closedAt: row.encounter.closedAt,
    clinicianId: row.encounter.clinicianId,
    clinicianName,
    departmentId: row.encounter.departmentId,
    departmentName: row.departmentName ?? "Department",
  };
}

function mapConsultation(row: Consultation): ConsultationRecord {
  return {
    id: row.id,
    encounterId: row.encounterId,
    clinicianId: row.clinicianId,
    status: row.status,
    presentingComplaint: row.presentingComplaint,
    historyOfPresentingIllness: row.historyOfPresentingIllness,
    medicalHistory: row.medicalHistory,
    surgicalHistory: row.surgicalHistory,
    allergies: row.allergies,
    vitalSigns: (row.vitalSigns ?? {}) as VitalSigns,
    examination: row.examination,
    assessment: row.assessment,
    diagnosis: row.diagnosis,
    treatmentPlan: row.treatmentPlan,
    followUpInstructions: row.followUpInstructions,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    finalizedAt: row.finalizedAt,
    finalizedBy: row.finalizedBy,
  };
}

function mapAddendum(row: typeof consultationAddenda.$inferSelect): ConsultationAddendumRecord {
  return {
    id: row.id,
    consultationId: row.consultationId,
    authorId: row.authorId,
    reason: row.reason,
    content: row.content,
    createdAt: row.createdAt,
  };
}

function hasWorkspacePermission(employee: Parameters<typeof hasPermission>[0]): boolean {
  return (
    hasPermission(employee, PERMISSIONS.encounterRead) ||
    hasPermission(employee, PERMISSIONS.encounterCreate) ||
    hasPermission(employee, PERMISSIONS.encounterReadAll)
  );
}

function requireWorkspacePermission(employee: Parameters<typeof hasPermission>[0]): void {
  if (!hasWorkspacePermission(employee)) {
    requirePermission(employee, PERMISSIONS.encounterRead);
  }
}

function requireClinicalDepartment(employee: Parameters<typeof hasPermission>[0]): void {
  requireActiveDepartment(employee);
}

async function encounterRows(
  tx: DbTransaction,
  where: ReturnType<typeof eq>,
): Promise<EncounterQueryRow[]> {
  const rows = await tx
    .select({
      encounter: encounters,
      clinicianFirstName: employees.firstName,
      clinicianLastName: employees.lastName,
      departmentName: departments.name,
    })
    .from(encounters)
    .leftJoin(employees, eq(employees.id, encounters.clinicianId))
    .leftJoin(departments, eq(departments.id, encounters.departmentId))
    .where(where)
    .orderBy(desc(encounters.startedAt));
  return rows;
}

async function appendAudit(
  tx: DbTransaction,
  employeeId: string,
  action: string,
  encounterId: string,
  consultationId: string | null,
  detail: string,
): Promise<void> {
  await tx.insert(clinicalAuditEvents).values({
    actorId: employeeId,
    action,
    encounterId,
    consultationId,
    detail,
  });
}

export async function getClinicalWorkspace(
  patientId: string,
): Promise<ClinicalWorkspace | null> {
  return withCurrentEmployee(async (tx, employee) => {
    requireWorkspacePermission(employee);
    requireClinicalDepartment(employee);
    const patientRepository = new DrizzlePatientRepository(
      tx as unknown as Database,
      {
        subject: employee.clerkUserId,
        label: employee.displayName,
        employeeId: employee.id,
        departmentIds: employee.departmentIds,
      },
      true,
    );
    const patient = await patientRepository.getProfile(patientId);
    if (!patient) {
      return null;
    }

    const rows = await encounterRows(tx, eq(encounters.patientId, patientId));
    const summaries = rows.map(mapEncounter);
    const departmentRows = await tx
      .select({ id: departments.id, code: departments.code, name: departments.name })
      .from(departments)
      .where(
        and(
          eq(departments.active, true),
          inArray(departments.id, employee.activeDepartmentIds),
        ),
      )
      .orderBy(asc(departments.name));
    const activeEncounter =
      summaries.find(
        (encounter) =>
          encounter.status === "open" && encounter.clinicianId === employee.id,
      ) ?? null;

    const consultationRows = await tx
      .select({ consultation: consultations })
      .from(consultations)
      .innerJoin(encounters, eq(encounters.id, consultations.encounterId))
      .where(eq(encounters.patientId, patientId))
      .orderBy(desc(consultations.updatedAt));
    const previousConsultations = consultationRows.map((row) => mapConsultation(row.consultation));

    const addendaRows = await tx
      .select({ addendum: consultationAddenda })
      .from(consultationAddenda)
      .innerJoin(consultations, eq(consultations.id, consultationAddenda.consultationId))
      .innerJoin(encounters, eq(encounters.id, consultations.encounterId))
      .where(eq(encounters.patientId, patientId))
      .orderBy(asc(consultationAddenda.createdAt));
    const allAddenda = addendaRows.map((row) => mapAddendum(row.addendum));

    let consultation: ConsultationRecord | null = null;
    if (activeEncounter) {
      const [consultationRow] = await tx
        .select()
        .from(consultations)
        .where(eq(consultations.encounterId, activeEncounter.id))
        .limit(1);
      if (consultationRow) {
        consultation = mapConsultation(consultationRow);

      }
    }

    return {
      patient,
      encounters: summaries,
      departments: departmentRows,
      activeEncounter,
      consultation,
      consultations: previousConsultations,
      addenda: allAddenda,
      canCreateEncounter: hasPermission(employee, PERMISSIONS.encounterCreate),
      canFinalize: hasPermission(employee, PERMISSIONS.encounterFinalize),
      canAmend: hasPermission(employee, PERMISSIONS.consultationAmend),
    };
  });
}

export async function listPatientEncounters(
  patientId: string,
): Promise<EncounterSummary[]> {
  return withCurrentEmployee(async (tx, employee) => {
    if (
      !hasPermission(employee, PERMISSIONS.encounterRead) &&
      !hasPermission(employee, PERMISSIONS.encounterReadAll)
    ) {
      throw new StaffPermissionDeniedError("encounter.read");
    }
    requireClinicalDepartment(employee);
    const rows = await encounterRows(tx, eq(encounters.patientId, patientId));
    return rows.map(mapEncounter);
  });
}

export async function startEncounter(
  input: StartEncounterInput,
): Promise<EncounterSummary> {
  return withCurrentEmployee(async (tx, employee) => {
    requirePermission(employee, PERMISSIONS.encounterCreate);
    requireClinicalDepartment(employee);
    const [patient] = await tx
      .select({ id: patients.id })
      .from(patients)
      .where(eq(patients.id, input.patientId))
      .limit(1);
    if (!patient) {
      throw new StaffPermissionDeniedError("patient.read");
    }
    const [department] = await tx
      .select({ id: departments.id, name: departments.name, active: departments.active })
      .from(departments)
      .where(eq(departments.id, input.departmentId))
      .limit(1);
    if (!department || !department.active) {
      throw new Error("Select an active department.");
    }
    if (!employee.activeDepartmentIds.includes(input.departmentId)) {
      throw new StaffPermissionDeniedError("encounter.department");
    }

    try {
      const [row] = await tx
        .insert(encounters)
        .values({
          patientId: input.patientId,
          clinicianId: employee.id,
          departmentId: input.departmentId,
          encounterType: input.encounterType as Encounter["encounterType"],
          status: "open",
        })
        .returning();
      if (!row) {
        throw new Error("Encounter creation did not return a row.");
      }
      await appendAudit(
        tx,
        employee.id,
        "encounter.started",
        row.id,
        null,
        `${row.encounterType} encounter started in ${department.name}.`,
      );
      return {
        id: row.id,
        patientId: row.patientId,
        encounterType: row.encounterType,
        status: row.status,
        startedAt: row.startedAt,
        closedAt: row.closedAt,
        clinicianId: row.clinicianId,
        clinicianName: employee.displayName,
        departmentId: row.departmentId,
        departmentName: department.name,
      };
    } catch (error) {
      if (
        error !== null &&
        typeof error === "object" &&
        "code" in error &&
        (error as { code?: string }).code === "23505"
      ) {
        throw new EncounterConflictError();
      }
      throw error;
    }
  });
}

export async function saveConsultation(
  input: SaveConsultationInput,
): Promise<ConsultationRecord> {
  return withCurrentEmployee(async (tx, employee) => {
    requirePermission(employee, PERMISSIONS.encounterCreate);
    requireClinicalDepartment(employee);
    const [encounter] = await tx
      .select()
      .from(encounters)
      .where(eq(encounters.id, input.encounterId))
      .limit(1);
    if (!encounter || encounter.clinicianId !== employee.id) {
      throw new StaffPermissionDeniedError("encounter.create");
    }
    if (encounter.status !== "open") {
      throw new ConsultationFinalizedError();
    }

    const [existing] = await tx
      .select()
      .from(consultations)
      .where(eq(consultations.encounterId, input.encounterId))
      .limit(1);
    if (existing?.status === "final") {
      throw new ConsultationFinalizedError();
    }

    const values = {
      presentingComplaint: input.presentingComplaint,
      historyOfPresentingIllness: input.historyOfPresentingIllness,
      medicalHistory: input.medicalHistory,
      surgicalHistory: input.surgicalHistory,
      allergies: input.allergies,
      vitalSigns: input.vitalSigns,
      examination: input.examination,
      assessment: input.assessment,
      diagnosis: input.diagnosis,
      treatmentPlan: input.treatmentPlan,
      followUpInstructions: input.followUpInstructions,
      updatedAt: new Date().toISOString(),
    };

    let row: Consultation | undefined;
    if (existing) {
      [row] = await tx
        .update(consultations)
        .set({ ...values, version: sql`${consultations.version} + 1` })
        .where(and(eq(consultations.id, existing.id), eq(consultations.status, "draft")))
        .returning();
    } else {
      [row] = await tx
        .insert(consultations)
        .values({
          encounterId: input.encounterId,
          clinicianId: employee.id,
          status: "draft",
          ...values,
        })
        .returning();
    }
    if (!row) {
      throw new ConsultationFinalizedError();
    }
    await appendAudit(
      tx,
      employee.id,
      existing ? "consultation.draft.updated" : "consultation.draft.started",
      input.encounterId,
      row.id,
      "Consultation draft saved.",
    );
    return mapConsultation(row);
  });
}

export async function finalizeConsultation(
  encounterId: string,
): Promise<ConsultationRecord> {
  return withCurrentEmployee(async (tx, employee) => {
    requirePermission(employee, PERMISSIONS.encounterFinalize);
    requireClinicalDepartment(employee);
    const [encounter] = await tx
      .select()
      .from(encounters)
      .where(eq(encounters.id, encounterId))
      .limit(1);
    if (!encounter || encounter.clinicianId !== employee.id) {
      throw new StaffPermissionDeniedError("encounter.finalize");
    }
    if (encounter.status !== "open") {
      throw new ConsultationFinalizedError();
    }
    const [consultation] = await tx
      .select()
      .from(consultations)
      .where(eq(consultations.encounterId, encounterId))
      .limit(1);
    if (!consultation) {
      throw new ConsultationValidationError({
        encounterId: "Save a consultation draft before finalizing.",
      });
    }
    if (consultation.status === "final") {
      throw new ConsultationFinalizedError();
    }

    const errors = validateForFinalization({
      encounterId,
      presentingComplaint: consultation.presentingComplaint,
      historyOfPresentingIllness: consultation.historyOfPresentingIllness,
      medicalHistory: consultation.medicalHistory,
      surgicalHistory: consultation.surgicalHistory,
      allergies: consultation.allergies,
      vitalSigns: (consultation.vitalSigns ?? {}) as VitalSigns,
      examination: consultation.examination,
      assessment: consultation.assessment,
      diagnosis: consultation.diagnosis,
      treatmentPlan: consultation.treatmentPlan,
      followUpInstructions: consultation.followUpInstructions,
    });
    if (Object.keys(errors).length > 0) {
      throw new ConsultationValidationError(errors);
    }

    const finalizedAt = new Date().toISOString();
    const [row] = await tx
      .update(consultations)
      .set({
        status: "final",
        finalizedAt,
        finalizedBy: employee.id,
        updatedAt: finalizedAt,
      })
      .where(
        and(
          eq(consultations.id, consultation.id),
          eq(consultations.status, "draft"),
        ),
      )
      .returning();
    if (!row) {
      throw new ConsultationFinalizedError();
    }

    await appendAudit(
      tx,
      employee.id,
      "consultation.finalized",
      encounterId,
      row.id,
      "Consultation finalized.",
    );
    return mapConsultation(row);
  });
}

export async function closeEncounter(encounterId: string): Promise<void> {
  return withCurrentEmployee(async (tx, employee) => {
    requirePermission(employee, PERMISSIONS.encounterFinalize);
    requireClinicalDepartment(employee);
    const [encounter] = await tx
      .select()
      .from(encounters)
      .where(eq(encounters.id, encounterId))
      .limit(1);
    if (!encounter || encounter.clinicianId !== employee.id) {
      throw new StaffPermissionDeniedError("encounter.finalize");
    }
    const [consultation] = await tx
      .select()
      .from(consultations)
      .where(eq(consultations.encounterId, encounterId))
      .limit(1);
    if (!consultation || consultation.status !== "final") {
      throw new ConsultationValidationError({
        encounterId: "Finalize the consultation before closing the encounter.",
      });
    }
    const now = new Date().toISOString();
    await tx
      .update(encounters)
      .set({ status: "closed", closedAt: now, closedBy: employee.id, updatedAt: now })
      .where(and(eq(encounters.id, encounterId), eq(encounters.status, "open")));
    await appendAudit(
      tx,
      employee.id,
      "encounter.closed",
      encounterId,
      consultation.id,
      "Encounter closed after consultation finalization.",
    );
  });
}

export async function addConsultationAddendum(input: {
  consultationId: string;
  reason: string;
  content: string;
}): Promise<ConsultationAddendumRecord> {
  return withCurrentEmployee(async (tx, employee) => {
    requirePermission(employee, PERMISSIONS.consultationAmend);
    requireClinicalDepartment(employee);
    const [consultation] = await tx
      .select()
      .from(consultations)
      .where(eq(consultations.id, input.consultationId))
      .limit(1);
    if (!consultation) {
      throw new StaffPermissionDeniedError("consultation.amend");
    }
    if (consultation.status !== "final") {
      throw new ConsultationValidationError({
        consultationId: "Only a finalized consultation can receive an addendum.",
      });
    }
    const [row] = await tx
      .insert(consultationAddenda)
      .values({
        consultationId: consultation.id,
        authorId: employee.id,
        reason: input.reason,
        content: input.content,
      })
      .returning();
    if (!row) {
      throw new Error("Addendum creation did not return a row.");
    }
    await appendAudit(
      tx,
      employee.id,
      "consultation.addendum.added",
      consultation.encounterId,
      consultation.id,
      "Consultation addendum added.",
    );
    return mapAddendum(row);
  });
}
