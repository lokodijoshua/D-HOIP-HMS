import type { DepartmentFieldErrors, DepartmentInput } from "./types";

const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{1,29}$/;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function read(
  record: Record<string, unknown>,
  key: string,
  errors: DepartmentFieldErrors,
  options: { required?: boolean; max?: number } = {},
): string {
  const raw = record[key];
  const value = typeof raw === "string" ? raw.trim() : "";
  if (options.required && !value) {
    errors[key] = "This field is required.";
    return "";
  }
  if (options.max && value.length > options.max) {
    errors[key] = `Use ${options.max} characters or fewer.`;
    return "";
  }
  if (CONTROL_CHARACTER_PATTERN.test(value)) {
    errors[key] = "Remove unsupported characters.";
    return "";
  }
  return value;
}

export function parseDepartmentInput(
  value: unknown,
): { ok: true; value: DepartmentInput } | { ok: false; errors: DepartmentFieldErrors } {
  const record = asRecord(value);
  const errors: DepartmentFieldErrors = {};
  const code = read(record, "code", errors, { required: true, max: 30 }).toUpperCase();
  const name = read(record, "name", errors, { required: true, max: 120 });
  const description = read(record, "description", errors, { max: 500 });

  if (code && !CODE_PATTERN.test(code)) {
    errors.code =
      "Use 2-30 letters, numbers, hyphens or underscores; start with a letter or number.";
  }
  if (name && name.length < 2) {
    errors.name = "Use at least two characters.";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, value: { code, name, description } };
}

export function parseDepartmentId(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const id = value.trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
    ? id
    : null;
}
