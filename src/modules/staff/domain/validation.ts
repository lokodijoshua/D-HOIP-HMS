import type {
  ProvisionEmployeeInput,
  StaffFieldErrors,
  UpdateEmployeeInput,
} from "./types";

const CONTROL = /[\u0000-\u001f\u007f]/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function recordOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function read(
  record: Record<string, unknown>,
  key: string,
  errors: StaffFieldErrors,
  options: { required?: boolean; max: number },
): string {
  const raw = record[key];
  const value = typeof raw === "string" ? raw.trim() : "";
  if (options.required && !value) {
    errors[key] = "This field is required.";
    return "";
  }
  if (value.length > options.max) {
    errors[key] = `Use ${options.max} characters or fewer.`;
  }
  if (CONTROL.test(value)) {
    errors[key] = "Remove unsupported characters.";
  }
  return value;
}

export function parseProvisionEmployeeInput(
  value: unknown,
): { ok: true; value: ProvisionEmployeeInput } | { ok: false; errors: StaffFieldErrors } {
  const record = recordOf(value);
  const errors: StaffFieldErrors = {};
  const clerkUserId = read(record, "clerkUserId", errors, { required: true, max: 255 });
  const firstName = read(record, "firstName", errors, { required: true, max: 100 });
  const lastName = read(record, "lastName", errors, { required: true, max: 100 });
  const employeeNumber = read(record, "employeeNumber", errors, { required: true, max: 50 });
  const roleKey = read(record, "roleKey", errors, { required: true, max: 100 });
  const departmentId = read(record, "departmentId", errors, { max: 64 });
  if (departmentId && !UUID.test(departmentId)) {
    errors.departmentId = "Select a valid department.";
  }
  if (clerkUserId && !/^user_[A-Za-z0-9_-]+$/.test(clerkUserId)) {
    errors.clerkUserId = "Enter a valid Clerk user identifier.";
  }
  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    value: { clerkUserId, firstName, lastName, employeeNumber, roleKey, departmentId },
  };
}

export function parseUpdateEmployeeInput(
  value: unknown,
): { ok: true; value: UpdateEmployeeInput } | { ok: false; errors: StaffFieldErrors } {
  const record = recordOf(value);
  const errors: StaffFieldErrors = {};
  const firstName = read(record, "firstName", errors, { required: true, max: 100 });
  const lastName = read(record, "lastName", errors, { required: true, max: 100 });
  const employeeNumber = read(record, "employeeNumber", errors, { required: true, max: 50 });
  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, value: { firstName, lastName, employeeNumber } };
}

export function parseEmployeeId(value: unknown): string | null {
  return typeof value === "string" && UUID.test(value.trim()) ? value.trim() : null;
}

export function parseDepartmentId(value: unknown): string | null {
  return typeof value === "string" && UUID.test(value.trim()) ? value.trim() : null;
}

export function parseRoleKey(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const key = value.trim();
  return /^[A-Za-z0-9_.-]{1,100}$/.test(key) ? key : null;
}

export function parseStatus(value: unknown): "active" | "inactive" | null {
  return value === "active" || value === "inactive" ? value : null;
}
