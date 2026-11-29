"use server";

import type {
  RegisterPatientActionResult,
  RegisterPatientOptions,
  SearchPatientsActionResult,
} from "../domain/types";
import { isUuid } from "../domain/normalization";
import {
  parsePatientContactUpdateInput,
  parseSearchPatientsInput,
} from "../domain/validation";
import { PERMISSIONS } from "@/server/auth/permissions";
import { requirePermission } from "@/server/auth/staff";
import { revalidatePath } from "next/cache";
import { getPatientRegistryAccess } from "./access";


function parseRegisterOptions(value: unknown): RegisterPatientOptions {
  const record =
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};

  const overrideReason =
    typeof record.overrideReason === "string"
      ? record.overrideReason.trim().slice(0, 500)
      : "";
  const submissionKey =
    typeof record.submissionKey === "string"
      ? record.submissionKey.trim().slice(0, 100)
      : "";
  const assertedHospitalId =
    typeof record.assertedHospitalId === "string"
      ? record.assertedHospitalId.trim().slice(0, 20)
      : "";

  return {
    duplicateReviewAcknowledged: record.duplicateReviewAcknowledged === true,
    overrideReason,
    submissionKey,
    assertedHospitalId,
  };
}

export async function searchPatientsAction(
  input: unknown,
): Promise<SearchPatientsActionResult> {
  const parsed = parseSearchPatientsInput(input);
  if (!parsed.ok) {
    return { status: "invalid", errors: parsed.errors };
  }

  const { service } = await getPatientRegistryAccess(
    PERMISSIONS.patientSearch,
  );
  const result = await service.search(parsed.value);
  return { status: "ok", ...result };
}

export async function updatePatientAction(
  patientId: unknown,
  input: unknown,
): Promise<
  | { status: "ok"; patient: { id: string; hospitalId: string } }
  | { status: "invalid"; errors: Record<string, string> }
  | { status: "denied"; message: string }
  | { status: "not_found" }
> {
  const id = typeof patientId === "string" ? patientId.trim() : "";
  if (!isUuid(id)) {
    return { status: "invalid", errors: { patient: "Select a valid patient." } };
  }
  const parsed = parsePatientContactUpdateInput(input);
  if (!parsed.ok) {
    return { status: "invalid", errors: parsed.errors };
  }
  let access;
  try {
    access = await getPatientRegistryAccess(PERMISSIONS.patientUpdate);
  } catch {
    return {
      status: "denied",
      message: "You do not have permission to update patient details.",
    };
  }
  const patient = await access.service.updateContact(id, parsed.value);
  if (!patient) {
    return { status: "not_found" };
  }
  revalidatePath(`/patients/${id}`);
  return {
    status: "ok",
    patient: { id: patient.id, hospitalId: patient.hospitalId },
  };
}

export async function verifyPatientIdentityAction(
  patientId: unknown,
): Promise<
  | { status: "ok" }
  | { status: "invalid"; errors: Record<string, string> }
  | { status: "denied"; message: string }
  | { status: "not_found" }
> {
  const id = typeof patientId === "string" ? patientId.trim() : "";
  if (!isUuid(id)) {
    return { status: "invalid", errors: { patient: "Select a valid patient." } };
  }
  let access;
  try {
    access = await getPatientRegistryAccess(PERMISSIONS.patientUpdate);
  } catch {
    return {
      status: "denied",
      message: "You do not have permission to verify patient registration.",
    };
  }
  const patient = await access.service.verifyIdentity(id);
  if (!patient) {
    return { status: "not_found" };
  }
  revalidatePath(`/patients/${id}`);
  return { status: "ok" };
}

export async function registerPatientAction(
  input: unknown,
  options: unknown,
): Promise<RegisterPatientActionResult> {
  const parsedOptions = parseRegisterOptions(options);
  if (!parsedOptions.submissionKey) {
    return {
      status: "invalid",
      errors: {
        submissionKey:
          "A submission key is required to protect against duplicate registration.",
      },
    };
  }

  const access = await getPatientRegistryAccess(PERMISSIONS.patientRegister);

  if (
    parsedOptions.duplicateReviewAcknowledged &&
    parsedOptions.overrideReason?.trim()
  ) {
    requirePermission(access.employee, PERMISSIONS.patientDuplicateOverride);
  }

  const result = await access.service.register(input, parsedOptions);

  if (result.status === "duplicate_review") {
    requirePermission(access.employee, PERMISSIONS.patientDuplicateReview);
  }

  if (result.status === "registered") {
    return {
      status: "registered",
      patient: {
        id: result.patient.id,
        hospitalId: result.patient.hospitalId,
        familyName: result.patient.identity.familyName,
        givenName: result.patient.identity.givenName,
        identityStatus: result.patient.identityStatus,
      },
    };
  }

  return result;
}
