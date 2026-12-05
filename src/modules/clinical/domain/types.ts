import type { PatientProfile } from "@/modules/patient-registry/domain/types";
import type { VitalSigns } from "@/server/db/schema/clinical";

export type EncounterSummary = {
  id: string;
  patientId: string;
  encounterType: string;
  status: "open" | "closed";
  startedAt: string;
  closedAt: string | null;
  clinicianId: string;
  clinicianName: string;
  departmentId: string;
  departmentName: string;
};

export type ConsultationRecord = {
  id: string;
  encounterId: string;
  clinicianId: string;
  status: "draft" | "final";
  presentingComplaint: string;
  historyOfPresentingIllness: string;
  medicalHistory: string;
  surgicalHistory: string;
  allergies: string;
  vitalSigns: VitalSigns;
  examination: string;
  assessment: string;
  diagnosis: string;
  treatmentPlan: string;
  followUpInstructions: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  finalizedAt: string | null;
  finalizedBy: string | null;
};

export type ConsultationAddendumRecord = {
  id: string;
  consultationId: string;
  authorId: string;
  reason: string;
  content: string;
  createdAt: string;
};

export type ClinicalDepartment = {
  id: string;
  code: string;
  name: string;
};

export type ClinicalWorkspace = {
  patient: PatientProfile;
  encounters: EncounterSummary[];
  departments: ClinicalDepartment[];
  activeEncounter: EncounterSummary | null;
  consultations: ConsultationRecord[];
  consultation: ConsultationRecord | null;
  addenda: ConsultationAddendumRecord[];
  canCreateEncounter: boolean;
  canFinalize: boolean;
  canAmend: boolean;
};

export type ConsultationFieldErrors = Record<string, string>;

export type StartEncounterInput = {
  patientId: string;
  departmentId: string;
  encounterType: string;
};

export type SaveConsultationInput = {
  encounterId: string;
  presentingComplaint: string;
  historyOfPresentingIllness: string;
  medicalHistory: string;
  surgicalHistory: string;
  allergies: string;
  vitalSigns: VitalSigns;
  examination: string;
  assessment: string;
  diagnosis: string;
  treatmentPlan: string;
  followUpInstructions: string;
};

export type StartEncounterResult =
  | { status: "ok"; encounter: EncounterSummary }
  | { status: "invalid"; errors: ConsultationFieldErrors }
  | { status: "denied"; message: string }
  | { status: "conflict"; message: string }
  | { status: "error"; message: string };

export type SaveConsultationResult =
  | { status: "ok"; consultation: ConsultationRecord }
  | { status: "invalid"; errors: ConsultationFieldErrors }
  | { status: "denied"; message: string }
  | { status: "finalized"; message: string }
  | { status: "error"; message: string };

export type AddendumResult =
  | { status: "ok"; addendum: ConsultationAddendumRecord }
  | { status: "invalid"; errors: ConsultationFieldErrors }
  | { status: "denied"; message: string }
  | { status: "error"; message: string };
