"use server";

import { revalidatePath } from "next/cache";
import { StaffAccessDeniedError, StaffPermissionDeniedError } from "@/server/auth/staff";
import {
  parseDepartmentId,
  parseDepartmentInput,
} from "../domain/validation";
import type { DepartmentActionResult } from "../domain/types";
import {
  createDepartment,
  setDepartmentActive,
  updateDepartment,
} from "./service";

function failure(error: unknown): DepartmentActionResult {
  if (error instanceof StaffAccessDeniedError) {
    return { status: "denied", message: "An active employee account is required." };
  }
  if (error instanceof StaffPermissionDeniedError) {
    return {
      status: "denied",
      message: "You do not have permission to perform this department action.",
    };
  }
  const code =
    error !== null && typeof error === "object"
      ? (error as { code?: string }).code ??
        ((error as { cause?: { code?: string } }).cause?.code)
      : undefined;
  if (code === "23505") {
    return {
      status: "invalid",
      errors: { code: "That department code is already in use." },
    };
  }
  return { status: "error", message: "The department action could not be completed." };
}

export async function createDepartmentAction(input: unknown): Promise<DepartmentActionResult> {
  const parsed = parseDepartmentInput(input);
  if (!parsed.ok) {
    return { status: "invalid", errors: parsed.errors };
  }
  try {
    const department = await createDepartment(parsed.value);
    revalidatePath("/departments");
    return { status: "ok", department };
  } catch (error) {
    return failure(error);
  }
}

export async function updateDepartmentAction(
  departmentId: unknown,
  input: unknown,
): Promise<DepartmentActionResult> {
  const id = parseDepartmentId(departmentId);
  if (!id) {
    return { status: "invalid", errors: { department: "Select a valid department." } };
  }
  const parsed = parseDepartmentInput(input);
  if (!parsed.ok) {
    return { status: "invalid", errors: parsed.errors };
  }
  try {
    const department = await updateDepartment(id, parsed.value);
    revalidatePath("/departments");
    revalidatePath(`/departments/${id}`);
    return { status: "ok", department };
  } catch (error) {
    return failure(error);
  }
}

export async function setDepartmentActiveAction(
  departmentId: unknown,
  active: unknown,
): Promise<DepartmentActionResult> {
  const id = parseDepartmentId(departmentId);
  if (!id) {
    return { status: "invalid", errors: { department: "Select a valid department." } };
  }
  if (typeof active !== "boolean") {
    return { status: "invalid", errors: { active: "Choose an active state." } };
  }
  try {
    const department = await setDepartmentActive(id, active);
    revalidatePath("/departments");
    revalidatePath(`/departments/${id}`);
    return { status: "ok", department };
  } catch (error) {
    return failure(error);
  }
}
