import { isUuid } from "@/modules/patient-registry/domain/normalization";
import {
  ENCOUNTER_TYPES,
  type EncounterType,
  type VitalSigns,
} from "@/server/db/schema/clinical";
import type {
  ConsultationFieldErrors,
  SaveConsultationInput,
  StartEncounterInput,
} from "./types";

const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;
const VITAL_KEYS = [
  "temperatureC",
  "systolic",
  "diastolic",
  "pulse",
  "respiratoryRate",
  "oxygenSaturation",
  "weightKg",
] as const;

type RecordValue = Record<string, unknown>;

function asRecord(value: unknown): RecordValue {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as RecordValue)
    : {};
}

function read(
  record: RecordValue,
  key: string,
  errors: ConsultationFieldErrors,
  options: { max: number; required?: boolean },
): string {
  const raw = record[key];
  const value = typeof raw === "string" ? raw.trim() : "";
  if (options.required && !value) {
    errors[key] = "This field is required.";
    return "";
  }
  if (value.length > options.max) {
    errors[key] = `Use ${options.max} characters or fewer.`;
    return "";
  }
  if (CONTROL_CHARACTER_PATTERN.test(value)) {
    errors[key] = "Remove unsupported characters.";
    return "";
  }
  return value;
}

function parseVitals(value: unknown, errors: ConsultationFieldErrors): VitalSigns {
  const record = asRecord(value);
  const vitals: VitalSigns = {};
  for (const key of VITAL_KEYS) {
    const raw = record[key];
    const text = typeof raw === "string" ? raw.trim() : "";
    if (text.length > 40) {
      errors[`vitalSigns.${key}`] = "Use 40 characters or fewer.";
    } else if (CONTROL_CHARACTER_PATTERN.test(text)) {
      errors[`vitalSigns.${key}`] = "Remove unsupported characters.";
    } else if (text) {
      vitals[key] = text;
    }
  }
  return vitals;
}

export function parseStartEncounterInput(
  value: unknown,
): { ok: true; value: StartEncounterInput } | { ok: false; errors: ConsultationFieldErrors } {
  const record = asRecord(value);
  const errors: ConsultationFieldErrors = {};
  const patientId = typeof record.patientId === "string" ? record.patientId.trim() : "";
  const departmentId =
    typeof record.departmentId === "string" ? record.departmentId.trim() : "";
  const encounterType =
    typeof record.encounterType === "string" ? record.encounterType.trim() : "";
  if (!isUuid(patientId)) {
    errors.patientId = "Select a valid patient.";
  }
  if (!isUuid(departmentId)) {
    errors.departmentId = "Select a valid department.";
  }
  if (!ENCOUNTER_TYPES.includes(encounterType as EncounterType)) {
    errors.encounterType = "Select a valid encounter type.";
  }
  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, value: { patientId, departmentId, encounterType } };
}

export function parseSaveConsultationInput(
  value: unknown,
): { ok: true; value: SaveConsultationInput } | { ok: false; errors: ConsultationFieldErrors } {
  const record = asRecord(value);
  const errors: ConsultationFieldErrors = {};
  const encounterId = typeof record.encounterId === "string" ? record.encounterId.trim() : "";
  if (!isUuid(encounterId)) {
    errors.encounterId = "Select a valid encounter.";
  }

  const input: SaveConsultationInput = {
    encounterId,
    presentingComplaint: read(record, "presentingComplaint", errors, { max: 5000 }),
    historyOfPresentingIllness: read(record, "historyOfPresentingIllness", errors, { max: 5000 }),
    medicalHistory: read(record, "medicalHistory", errors, { max: 5000 }),
    surgicalHistory: read(record, "surgicalHistory", errors, { max: 5000 }),
    allergies: read(record, "allergies", errors, { max: 2000 }),
    vitalSigns: parseVitals(record.vitalSigns, errors),
    examination: read(record, "examination", errors, { max: 5000 }),
    assessment: read(record, "assessment", errors, { max: 5000 }),
    diagnosis: read(record, "diagnosis", errors, { max: 5000 }),
    treatmentPlan: read(record, "treatmentPlan", errors, { max: 5000 }),
    followUpInstructions: read(record, "followUpInstructions", errors, { max: 3000 }),
  };

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, value: input };
}

export function parseFinalizeConsultationInput(
  value: unknown,
): { ok: true; value: { encounterId: string } } | { ok: false; errors: ConsultationFieldErrors } {
  const record = asRecord(value);
  const encounterId = typeof record.encounterId === "string" ? record.encounterId.trim() : "";
  if (!isUuid(encounterId)) {
    return { ok: false, errors: { encounterId: "Select a valid encounter." } };
  }
  return { ok: true, value: { encounterId } };
}

export function parseAddendumInput(
  value: unknown,
): { ok: true; value: { consultationId: string; reason: string; content: string } } | {
  ok: false;
  errors: ConsultationFieldErrors;
} {
  const record = asRecord(value);
  const errors: ConsultationFieldErrors = {};
  const consultationId =
    typeof record.consultationId === "string" ? record.consultationId.trim() : "";
  if (!isUuid(consultationId)) {
    errors.consultationId = "Select a valid consultation.";
  }
  const reason = read(record, "reason", errors, { max: 500, required: true });
  const content = read(record, "content", errors, { max: 5000, required: true });
  if (reason && reason.length < 3) {
    errors.reason = "Use at least three characters.";
  }
  if (content && content.length < 3) {
    errors.content = "Use at least three characters.";
  }
  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, value: { consultationId, reason, content } };
}

export function validateForFinalization(
  consultation: SaveConsultationInput,
): ConsultationFieldErrors {
  const errors: ConsultationFieldErrors = {};
  if (!consultation.presentingComplaint) {
    errors.presentingComplaint = "Record the presenting complaint before finalizing.";
  }
  if (!consultation.assessment) {
    errors.assessment = "Record the clinical assessment before finalizing.";
  }
  if (!consultation.diagnosis) {
    errors.diagnosis = "Record the diagnosis before finalizing.";
  }
  if (!consultation.treatmentPlan) {
    errors.treatmentPlan = "Record the treatment plan before finalizing.";
  }
  return errors;
}
