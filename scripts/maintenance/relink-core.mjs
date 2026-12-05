import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

export const CHANGE_REFERENCE = "DHOIP-CLERK-PROD-RELINK-2026-12-05-001";
export const TARGET_EMPLOYEE_NUMBER = "DHC-ADMIN-0001";
export const OPERATION = "employee.clerk_identity.relink";
export const EXECUTION_SOURCE = "maintenance-script";
export const APPROVED_BEFORE_STATE_HASH =
  "9c7c06ef3c03f1306b54e71d4a45fc3a2fa395a55781547162064128c0f40a27";

export const EXPECTED_ROLES = Object.freeze([
  Object.freeze({ key: "system_admin", active: true }),
]);

export const EXPECTED_PERMISSIONS = Object.freeze([
  "consultation.amend",
  "department.admin.all",
  "department.create",
  "department.manage",
  "employee.manage",
  "encounter.create",
  "encounter.finalize",
  "encounter.read",
  "encounter.read.all",
  "patient.duplicate.override",
  "patient.duplicate.review",
  "patient.read",
  "patient.register",
  "patient.search",
  "patient.update",
  "role.manage",
  "system.admin",
]);

export const EXPECTED_DEPARTMENT_IDS = Object.freeze([]);

export const AUDIT_EVENT_TYPES = Object.freeze([
  "employee.clerk_identity.relink",
  "maintenance.post_commit.verification",
  "maintenance.operator.provenance.verified",
  "maintenance.reconciliation",
]);

export const AUDIT_RESULTS = Object.freeze([
  "succeeded",
  "verified",
  "failed",
  "reconciled",
]);

export const OPERATOR_STATUSES = Object.freeze([
  "pending_external_log_verification",
  "verified",
  "unverified",
]);

export const EXTERNAL_STATES = Object.freeze([
  "PREPARED",
  "EXECUTING",
  "COMMITTED",
  "VERIFICATION_PENDING",
  "VERIFIED",
  "VERIFICATION_FAILED",
  "ROLLED_BACK",
  "FAILED",
  "RECONCILED",
  "NOT_APPLIED",
]);

const STATE_TRANSITIONS = Object.freeze({
  PREPARED: ["EXECUTING", "FAILED"],
  EXECUTING: ["COMMITTED", "ROLLED_BACK", "FAILED"],
  COMMITTED: ["VERIFICATION_PENDING", "VERIFICATION_FAILED", "RECONCILED"],
  VERIFICATION_PENDING: ["VERIFIED", "VERIFICATION_FAILED", "RECONCILED"],
  VERIFIED: [],
  VERIFICATION_FAILED: ["RECONCILED"],
  ROLLED_BACK: [],
  FAILED: [],
  RECONCILED: [],
  NOT_APPLIED: [],
});

const PLACEHOLDER_PATTERN =
  /^(todo|tbd|required|changeme|placeholder|none|null|n\/a|replace[-_ ].*|x{3,}|<.*>)$/i;

const CLERK_USER_ID_PATTERN = /^user_[A-Za-z0-9_-]{1,128}$/;
const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;

const SENSITIVE_VALUE_PATTERNS = Object.freeze([
  /postgres(?:ql)?:\/\//i,
  /\buser_[A-Za-z0-9_-]+/,
  /\borg_[A-Za-z0-9_-]+/,
  /\bsess_[A-Za-z0-9_-]+/,
  /\bsk_(?:live|test)_[A-Za-z0-9]+/,
  /\bsk-[A-Za-z0-9_-]+/,
  /\bbearer\s+[A-Za-z0-9._-]+/i,
  /\bauthorization\s*:\s*basic\s+[A-Za-z0-9+/=]+/i,
  /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/,
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/,
]);

export function isValidClerkUserId(value) {
  return typeof value === "string" && CLERK_USER_ID_PATTERN.test(value);
}

export function isSha256Hex(value) {
  return typeof value === "string" && SHA256_HEX_PATTERN.test(value);
}

export function isNonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function isPlaceholder(value) {
  return typeof value === "string" && PLACEHOLDER_PATTERN.test(value.trim());
}

export function sha256Hex(text) {
  return createHash("sha256").update(String(text), "utf8").digest("hex");
}

export function containsSensitiveValue(value) {
  const text = String(value ?? "");
  if (text.length === 0) return false;
  return SENSITIVE_VALUE_PATTERNS.some((pattern) => pattern.test(text));
}

export function redact(value) {
  return String(value ?? "")
    .replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted-connection-string]")
    .replace(/password\s*=\s*\S+/gi, "password=[redacted]")
    .replace(/authorization\s*:\s*basic\s+[A-Za-z0-9+/=]+/gi, "authorization: basic [redacted]")
    .replace(/bearer\s+[A-Za-z0-9._-]+/gi, "bearer [redacted-token]")
    .replace(/\bsk_(?:live|test)_[A-Za-z0-9]+/g, "[redacted-secret-key]")
    .replace(/\bsk-[A-Za-z0-9_-]+/g, "[redacted-secret-key]")
    .replace(/\borg_[A-Za-z0-9_-]+/g, "[redacted-org-id]")
    .replace(/\bsess_[A-Za-z0-9_-]+/g, "[redacted-session-id]")
    .replace(/\buser_[A-Za-z0-9_-]+/g, "[redacted-clerk-user-id]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[redacted-token]")
    .replace(
      /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
      "[redacted-email]",
    );
}

export function safeError(error) {
  return {
    name: typeof error?.name === "string" ? error.name : "Error",
    code: typeof error?.code === "string" ? error.code : undefined,
    message: redact(error?.message ?? "Operation failed."),
  };
}

export function protectedState(state) {
  const copy = { ...state };
  delete copy.clerk_user_id;
  delete copy.updated_at;
  delete copy.hash;
  return copy;
}

export function protectedStateEqual(before, after) {
  return isDeepStrictEqual(protectedState(before), protectedState(after));
}

export function validateBaseline(state) {
  const failures = [];
  if (!state || typeof state !== "object") {
    return ["Canonical state is missing."];
  }
  if (state.employee_number !== TARGET_EMPLOYEE_NUMBER) {
    failures.push("employee_number differs from the approved target.");
  }
  if (state.status !== "active") {
    failures.push("employee status is not active.");
  }
  if (!isDeepStrictEqual(state.roles, EXPECTED_ROLES)) {
    failures.push("active role assignments differ from the approved baseline.");
  }
  if (!isDeepStrictEqual(state.permissions, EXPECTED_PERMISSIONS)) {
    failures.push("effective permissions differ from the approved baseline.");
  }
  if (!isDeepStrictEqual(state.departments, EXPECTED_DEPARTMENT_IDS)) {
    failures.push("department assignments differ from the approved baseline.");
  }
  return failures;
}

export function validateForApply({
  before,
  after,
  oldClerkId,
  productionClerkId,
  collisionCount,
  updateCount,
  approvedBeforeHash = APPROVED_BEFORE_STATE_HASH,
}) {
  const failures = [];

  if (!isValidClerkUserId(productionClerkId)) {
    failures.push("production Clerk identity is missing or invalid.");
  }
  if (!isNonEmpty(oldClerkId)) {
    failures.push("existing Clerk mapping is missing.");
  }
  if (oldClerkId === productionClerkId) {
    failures.push("executing identity already matches the production identity.");
  }
  if (!Number.isInteger(collisionCount) || collisionCount !== 0) {
    failures.push("production identity is already mapped to another employee.");
  }
  if (!Number.isInteger(updateCount) || updateCount !== 1) {
    failures.push("expected exactly one employee update.");
  }

  failures.push(...validateBaseline(before));

  if (!isSha256Hex(before?.hash)) {
    failures.push("before-state hash is not a lowercase SHA-256 hex value.");
  } else if (before.hash !== approvedBeforeHash) {
    failures.push("before-state hash differs from the approved preflight baseline.");
  }

  if (!isSha256Hex(after?.hash)) {
    failures.push("after-state hash is not a lowercase SHA-256 hex value.");
  } else if (after?.hash === before?.hash) {
    failures.push("before and after state hashes are identical.");
  }

  if (after?.clerk_user_id !== productionClerkId) {
    failures.push("after-state does not contain the production identity.");
  }

  failures.push(...validateBaseline(after));

  if (before && after && !protectedStateEqual(before, after)) {
    failures.push("protected employee state changed unexpectedly.");
  }

  return { ok: failures.length === 0, failures };
}

export function validateAuditEvent(record) {
  const failures = [];
  if (!record || typeof record !== "object") {
    return { ok: false, failures: ["audit event is missing."] };
  }
  if (!isNonEmpty(record.change_reference)) {
    failures.push("change_reference is required.");
  }
  if (!AUDIT_EVENT_TYPES.includes(record.event_type)) {
    failures.push("event_type is not allowed.");
  }
  if (!isNonEmpty(record.approval_reference)) {
    failures.push("approval_reference is required.");
  }
  if (!isNonEmpty(record.reason)) {
    failures.push("reason is required.");
  }
  if (!isNonEmpty(record.recovery_point_reference)) {
    failures.push("recovery_point_reference is required.");
  }
  if (record.target_employee_number !== TARGET_EMPLOYEE_NUMBER) {
    failures.push("target_employee_number differs from the approved target.");
  }
  if (!isSha256Hex(record.before_state_hash)) {
    failures.push("before_state_hash is invalid.");
  }
  if (!isSha256Hex(record.after_state_hash)) {
    failures.push("after_state_hash is invalid.");
  }
  if (!AUDIT_RESULTS.includes(record.result)) {
    failures.push("result is not allowed.");
  }
  if (!OPERATOR_STATUSES.includes(record.operator_verification_status)) {
    failures.push("operator_verification_status is not allowed.");
  }
  if (
    record.evidence !== undefined &&
    (record.evidence === null ||
      typeof record.evidence !== "object" ||
      Array.isArray(record.evidence))
  ) {
    failures.push("evidence must be a JSON object.");
  }

  if (record.event_type === "employee.clerk_identity.relink") {
    if (record.primary_event_id != null) {
      failures.push("primary relink event must not reference a primary event.");
    }
    if (record.operator_reference != null) {
      failures.push("primary relink event must not invent an operator reference.");
    }
    if (record.operator_verification_status !== "pending_external_log_verification") {
      failures.push("primary relink event operator status must remain pending.");
    }
    if (record.result !== "succeeded") {
      failures.push("primary relink event result must be succeeded.");
    }
    if (record.before_state_hash === record.after_state_hash) {
      failures.push("primary relink event hashes must differ.");
    }
  }

  if (record.event_type === "maintenance.post_commit.verification") {
    if (record.primary_event_id == null) {
      failures.push("verification event must reference the primary event.");
    }
    if (!["verified", "failed"].includes(record.result)) {
      failures.push("verification event result must be verified or failed.");
    }
  }

  if (record.event_type === "maintenance.operator.provenance.verified") {
    if (record.primary_event_id == null) {
      failures.push("provenance event must reference the primary event.");
    }
    if (!isNonEmpty(record.operator_reference)) {
      failures.push("provenance event requires a verified operator reference.");
    }
    if (record.operator_verification_status !== "verified") {
      failures.push("provenance event operator status must be verified.");
    }
    if (record.result !== "verified") {
      failures.push("provenance event result must be verified.");
    }
  }

  if (record.event_type === "maintenance.reconciliation") {
    if (record.primary_event_id == null) {
      failures.push("reconciliation event must reference the primary event.");
    }
    if (!["reconciled", "failed"].includes(record.result)) {
      failures.push("reconciliation result must be reconciled or failed.");
    }
  }

  return { ok: failures.length === 0, failures };
}

export function canTransition(from, to) {
  return (STATE_TRANSITIONS[from] ?? []).includes(to);
}

export function assertTransition(from, to) {
  if (!EXTERNAL_STATES.includes(to)) {
    throw new Error(`Unknown external execution state: ${to}`);
  }
  if (!canTransition(from, to)) {
    throw new Error(`Illegal execution-state transition: ${from} -> ${to}`);
  }
  return to;
}

export function auditCapability({
  tableExists,
  functionExists,
  canExecute,
  compliant = true,
}) {
  if (tableExists && functionExists && canExecute && compliant) return "atomic";
  if (tableExists || functionExists) return "partial";
  return "unavailable";
}

export function overallResult(checks) {
  const values = Object.values(checks ?? {});
  return values.length > 0 && values.every((value) => value === true)
    ? "PASS"
    : "FAIL";
}

export function validateExecutionInputs(env = process.env, options = {}) {
  const {
    requireDatabase = true,
    requireAuthorization = false,
    requireSecureTls = false,
  } = options;
  const override = env.DHOIP_EXPECTED_BEFORE_STATE_HASH;
  const values = {
    productionClerkUserId: env.DHOIP_PRODUCTION_CLERK_USER_ID,
    approvalReference: env.DHOIP_APPROVAL_REFERENCE,
    operatorReference: env.DHOIP_OPERATOR_REFERENCE,
    recoveryPointReference: env.DHOIP_RECOVERY_POINT_REFERENCE,
    changeReference: env.DHOIP_CHANGE_REFERENCE || CHANGE_REFERENCE,
    expectedBeforeHash: APPROVED_BEFORE_STATE_HASH,
    expectedBeforeHashOverride: override || null,
  };

  const checks = {
    productionClerkUserIdPresent: isNonEmpty(values.productionClerkUserId),
    productionClerkUserIdFormat: isValidClerkUserId(values.productionClerkUserId),
    approvalReferencePresent: isNonEmpty(values.approvalReference),
    approvalReferenceNotPlaceholder:
      isNonEmpty(values.approvalReference) && !isPlaceholder(values.approvalReference),
    approvalReferenceNoSensitiveValue:
      !containsSensitiveValue(values.approvalReference),
    operatorReferencePresent: isNonEmpty(values.operatorReference),
    operatorReferenceNotPlaceholder:
      isNonEmpty(values.operatorReference) && !isPlaceholder(values.operatorReference),
    operatorReferenceNoSensitiveValue:
      !containsSensitiveValue(values.operatorReference),
    recoveryPointReferencePresent: isNonEmpty(values.recoveryPointReference),
    recoveryPointReferenceNotPlaceholder:
      isNonEmpty(values.recoveryPointReference) &&
      !isPlaceholder(values.recoveryPointReference),
    recoveryPointReferenceNoSensitiveValue:
      !containsSensitiveValue(values.recoveryPointReference),
    changeReferencePresent: isNonEmpty(values.changeReference),
    changeReferenceNotPlaceholder:
      isNonEmpty(values.changeReference) && !isPlaceholder(values.changeReference),
    changeReferenceNoSensitiveValue: !containsSensitiveValue(values.changeReference),
    expectedBeforeHashValid: isSha256Hex(values.expectedBeforeHash),
    expectedBeforeHashNotOverridden:
      !values.expectedBeforeHashOverride ||
      values.expectedBeforeHashOverride === APPROVED_BEFORE_STATE_HASH,
  };

  if (requireDatabase) {
    checks.databaseConfigured =
      isNonEmpty(env.PGHOST) &&
      isNonEmpty(env.PGDATABASE) &&
      isNonEmpty(env.PGUSER) &&
      isNonEmpty(env.PGPASSWORD);
  }

  if (requireSecureTls) {
    checks.tlsCertificateVerified =
      env.PGSSLMODE === "verify-full" ||
      (env.PGSSLMODE === "verify-ca" && isNonEmpty(env.PGSSLROOTCERT));
  }

  if (requireAuthorization) {
    checks.executionAuthorized = env.DHOIP_EXECUTION_AUTHORIZED === "yes";
  }

  return { ok: Object.values(checks).every(Boolean), checks, values };
}

export function buildExternalRecord({
  changeReference = CHANGE_REFERENCE,
  approvalReference,
  operatorReference,
  recoveryPointReference,
  status = "PREPARED",
  database = {},
  beforeStateHash,
  afterStateHash,
  auditMode = "unavailable",
  primaryEventId = null,
  verificationEventId = null,
  transactionResult = "pending",
  postCommitVerification = "pending",
  protectedStateUnchanged = null,
  now = new Date().toISOString(),
}) {
  return {
    schemaVersion: 1,
    changeReference,
    targetEmployeeNumber: TARGET_EMPLOYEE_NUMBER,
    operation: OPERATION,
    environment: "production",
    status,
    approvalReference: approvalReference ?? null,
    operatorReference: operatorReference ?? null,
    recoveryPointReference: recoveryPointReference ?? null,
    executionSource: EXECUTION_SOURCE,
    database: {
      host: null,
      database: database.database ?? null,
      sessionUser: database.sessionUser ?? null,
      currentUser: database.currentUser ?? null,
      isSuperuser: database.isSuperuser ?? null,
      bypassRls: database.bypassRls ?? null,
    },
    beforeStateHash: beforeStateHash ?? null,
    afterStateHash: afterStateHash ?? null,
    protectedStateUnchanged,
    transactionResult,
    postCommitVerification,
    audit: {
      mode: auditMode,
      primaryEventId,
      verificationEventId,
    },
    createdAt: now,
    updatedAt: now,
    history: [{ status, at: now }],
  };
}

export function advanceExternalRecord(record, nextStatus, patch = {}, now = new Date().toISOString()) {
  assertTransition(record.status, nextStatus);
  return {
    ...record,
    ...patch,
    status: nextStatus,
    updatedAt: now,
    history: [...(record.history ?? []), { status: nextStatus, at: now }],
  };
}
