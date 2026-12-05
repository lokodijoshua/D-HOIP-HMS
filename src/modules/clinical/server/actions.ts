"use server";

import { revalidatePath } from "next/cache";
import {
  StaffAccessDeniedError,
  StaffPermissionDeniedError,
} from "@/server/auth/staff";
import {
  parseAddendumInput,
  parseFinalizeConsultationInput,
  parseSaveConsultationInput,
  parseStartEncounterInput,
} from "../domain/validation";
import type {
  AddendumResult,
  SaveConsultationResult,
  StartEncounterResult,
} from "../domain/types";
import {
  addConsultationAddendum,
  closeEncounter,
  ConsultationFinalizedError,
  ConsultationValidationError,
  EncounterConflictError,
  finalizeConsultation,
  saveConsultation,
  startEncounter,
} from "./service";

function denied(error: unknown): string | null {
  if (error instanceof StaffAccessDeniedError) {
    return "An active employee account is required.";
  }
  if (error instanceof StaffPermissionDeniedError) {
    return "You do not have permission to perform this clinical action.";
  }
  return null;
}

export async function startEncounterAction(
  input: unknown,
): Promise<StartEncounterResult> {
  const parsed = parseStartEncounterInput(input);
  if (!parsed.ok) {
    return { status: "invalid", errors: parsed.errors };
  }
  try {
    const encounter = await startEncounter(parsed.value);
    revalidatePath(`/doctor/patients/${encounter.patientId}`);
    revalidatePath(`/patients/${encounter.patientId}`);
    return { status: "ok", encounter };
  } catch (error) {
    if (error instanceof EncounterConflictError) {
      return { status: "conflict", message: error.message };
    }
    const message = denied(error);
    if (message) {
      return { status: "denied", message };
    }
    return { status: "error", message: "The encounter could not be started." };
  }
}

export async function saveConsultationAction(
  input: unknown,
): Promise<SaveConsultationResult> {
  const parsed = parseSaveConsultationInput(input);
  if (!parsed.ok) {
    return { status: "invalid", errors: parsed.errors };
  }
  try {
    const consultation = await saveConsultation(parsed.value);
    revalidatePath("/doctor");
    revalidatePath("/patients");
    return { status: "ok", consultation };
  } catch (error) {
    if (error instanceof ConsultationValidationError) {
      return { status: "invalid", errors: error.errors };
    }
    if (error instanceof ConsultationFinalizedError) {
      return { status: "finalized", message: error.message };
    }
    const message = denied(error);
    if (message) {
      return { status: "denied", message };
    }
    return { status: "error", message: "The consultation draft could not be saved." };
  }
}

export async function finalizeConsultationAction(
  input: unknown,
): Promise<SaveConsultationResult> {
  const parsed = parseFinalizeConsultationInput(input);
  if (!parsed.ok) {
    return { status: "invalid", errors: parsed.errors };
  }
  try {
    const consultation = await finalizeConsultation(parsed.value.encounterId);
    revalidatePath("/doctor");
    revalidatePath("/patients");
    return { status: "ok", consultation };
  } catch (error) {
    if (error instanceof ConsultationValidationError) {
      return { status: "invalid", errors: error.errors };
    }
    if (error instanceof ConsultationFinalizedError) {
      return { status: "finalized", message: error.message };
    }
    const message = denied(error);
    if (message) {
      return { status: "denied", message };
    }
    return { status: "error", message: "The consultation could not be finalized." };
  }
}

export async function closeEncounterAction(
  input: unknown,
): Promise<{ status: "ok" } | { status: "invalid"; errors: Record<string, string> } | { status: "denied"; message: string } | { status: "error"; message: string }> {
  const parsed = parseFinalizeConsultationInput(input);
  if (!parsed.ok) {
    return { status: "invalid", errors: parsed.errors };
  }
  try {
    await closeEncounter(parsed.value.encounterId);
    revalidatePath("/doctor");
    revalidatePath("/patients");
    return { status: "ok" };
  } catch (error) {
    if (error instanceof ConsultationValidationError) {
      return { status: "invalid", errors: error.errors };
    }
    const message = denied(error);
    if (message) {
      return { status: "denied", message };
    }
    return { status: "error", message: "The encounter could not be closed." };
  }
}

export async function addConsultationAddendumAction(
  input: unknown,
): Promise<AddendumResult> {
  const parsed = parseAddendumInput(input);
  if (!parsed.ok) {
    return { status: "invalid", errors: parsed.errors };
  }
  try {
    const addendum = await addConsultationAddendum(parsed.value);
    revalidatePath("/doctor");
    return { status: "ok", addendum };
  } catch (error) {
    if (error instanceof ConsultationValidationError) {
      return { status: "invalid", errors: error.errors };
    }
    const message = denied(error);
    if (message) {
      return { status: "denied", message };
    }
    return { status: "error", message: "The addendum could not be saved." };
  }
}
