"use server";

import { revalidatePath } from "next/cache";
import {
  StaffAccessDeniedError,
  StaffPermissionDeniedError,
} from "@/server/auth/staff";
import { ClerkVerificationError } from "@/server/auth/clerk-admin";
import {
  parseDepartmentId,
  parseEmployeeId,
  parseProvisionEmployeeInput,
  parseRoleKey,
  parseStatus,
  parseUpdateEmployeeInput,
} from "../domain/validation";
import type { StaffActionResult } from "../domain/types";
import {
  LastAdministratorError,
  StaffAdminConflictError,
  StaffAdminNotFoundError,
  StaffAdminValidationError,
  SessionRevocationRequiredError,
  assignDepartment,
  assignRole,
  provisionEmployee,
  revokeDepartment,
  revokeRole,
  retrySessionRevocation,
  setEmployeeStatus,
  updateEmployee,
} from "./service";

function failure(error: unknown): StaffActionResult {
  if (error instanceof StaffAccessDeniedError) {
    return { status: "denied", message: "An active employee account is required." };
  }
  if (error instanceof StaffPermissionDeniedError) {
    return { status: "denied", message: "You do not have permission to perform this staff action." };
  }
  if (error instanceof ClerkVerificationError) {
    return { status: "invalid", errors: { clerkUserId: error.message } };
  }
  if (error instanceof StaffAdminConflictError) {
    return { status: "conflict", message: error.message };
  }
  if (error instanceof StaffAdminValidationError) {
    return { status: "invalid", errors: { [error.field]: error.message } };
  }
  if (error instanceof StaffAdminNotFoundError) {
    return { status: "invalid", errors: { employee: error.message } };
  }
  if (error instanceof LastAdministratorError) {
    return { status: "conflict", message: error.message };
  }
  if (error instanceof SessionRevocationRequiredError) {
    return {
      status: "conflict",
      message:
        "Employee remains inactive because Clerk sessions could not be revoked. Use Retry session revocation before reactivating.",
    };
  }
  const code =
    error !== null && typeof error === "object"
      ? (error as { code?: string }).code ??
        (error as { cause?: { code?: string } }).cause?.code
      : undefined;
  if (code === "23505") {
    return { status: "conflict", message: "A unique identifier is already in use." };
  }
  return { status: "error", message: "The staff action could not be completed." };
}

export async function provisionEmployeeAction(input: unknown): Promise<StaffActionResult> {
  const parsed = parseProvisionEmployeeInput(input);
  if (!parsed.ok) {
    return { status: "invalid", errors: parsed.errors };
  }
  try {
    await provisionEmployee(parsed.value);
    revalidatePath("/staff");
    return { status: "ok", message: "Employee provisioned and linked." };
  } catch (error) {
    return failure(error);
  }
}

export async function updateEmployeeAction(
  employeeId: unknown,
  input: unknown,
): Promise<StaffActionResult> {
  const id = parseEmployeeId(employeeId);
  if (!id) {
    return { status: "invalid", errors: { employee: "Select a valid employee." } };
  }
  const parsed = parseUpdateEmployeeInput(input);
  if (!parsed.ok) {
    return { status: "invalid", errors: parsed.errors };
  }
  try {
    await updateEmployee(id, parsed.value);
    revalidatePath("/staff");
    return { status: "ok", message: "Employee details updated." };
  } catch (error) {
    return failure(error);
  }
}

export async function setEmployeeStatusAction(
  employeeId: unknown,
  status: unknown,
): Promise<StaffActionResult> {
  const id = parseEmployeeId(employeeId);
  const nextStatus = parseStatus(status);
  if (!id || !nextStatus) {
    return { status: "invalid", errors: { status: "Choose a valid employee status." } };
  }
  try {
    const result = await setEmployeeStatus(id, nextStatus);
    revalidatePath("/staff");
    const message =
      nextStatus === "inactive"
        ? result.sessionRevoked
          ? "Employee deactivated; Clerk sessions were revoked."
          : "Employee deactivated; Clerk sessions were not revoked."
        : result.sessionRevoked
          ? "Employee reactivated; Clerk sessions were revoked before activation."
          : "Employee status unchanged.";
    return {
      status: "ok",
      message,
      ...(result.warning ? { warning: result.warning } : {}),
    };
  } catch (error) {
    return failure(error);
  }
}

export async function assignRoleAction(
  employeeId: unknown,
  roleKey: unknown,
): Promise<StaffActionResult> {
  const id = parseEmployeeId(employeeId);
  const key = parseRoleKey(roleKey);
  if (!id || !key) {
    return { status: "invalid", errors: { roleKey: "Choose a valid role." } };
  }
  try {
    await assignRole(id, key);
    revalidatePath("/staff");
    return { status: "ok", message: "Role assigned." };
  } catch (error) {
    return failure(error);
  }
}

export async function revokeRoleAction(
  employeeId: unknown,
  roleKey: unknown,
): Promise<StaffActionResult> {
  const id = parseEmployeeId(employeeId);
  const key = parseRoleKey(roleKey);
  if (!id || !key) {
    return { status: "invalid", errors: { roleKey: "Choose a valid role." } };
  }
  try {
    await revokeRole(id, key);
    revalidatePath("/staff");
    return { status: "ok", message: "Role revoked." };
  } catch (error) {
    return failure(error);
  }
}

export async function assignDepartmentAction(
  employeeId: unknown,
  departmentId: unknown,
): Promise<StaffActionResult> {
  const id = parseEmployeeId(employeeId);
  const department = parseDepartmentId(departmentId);
  if (!id || !department) {
    return { status: "invalid", errors: { departmentId: "Choose a valid department." } };
  }
  try {
    await assignDepartment(id, department);
    revalidatePath("/staff");
    return { status: "ok", message: "Department assignment added." };
  } catch (error) {
    return failure(error);
  }
}

export async function revokeDepartmentAction(
  employeeId: unknown,
  departmentId: unknown,
): Promise<StaffActionResult> {
  const id = parseEmployeeId(employeeId);
  const department = parseDepartmentId(departmentId);
  if (!id || !department) {
    return { status: "invalid", errors: { departmentId: "Choose a valid department." } };
  }
  try {
    await revokeDepartment(id, department);
    revalidatePath("/staff");
    return { status: "ok", message: "Department assignment revoked." };
  } catch (error) {
    return failure(error);
  }
}


export async function retrySessionRevocationAction(
  employeeId: unknown,
): Promise<StaffActionResult> {
  const id = parseEmployeeId(employeeId);
  if (!id) {
    return { status: "invalid", errors: { employee: "Select a valid employee." } };
  }
  try {
    const result = await retrySessionRevocation(id);
    revalidatePath("/staff");
    if (!result.sessionRevoked) {
      return {
        status: "error",
        message:
          result.warning ??
          "Clerk session revocation remains incomplete. The employee stays inactive.",
      };
    }
    return { status: "ok", message: "Clerk sessions revoked." };
  } catch (error) {
    return failure(error);
  }
}
