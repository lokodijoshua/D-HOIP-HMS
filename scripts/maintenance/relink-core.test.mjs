import assert from "node:assert/strict";
import test from "node:test";
import {
  APPROVED_BEFORE_STATE_HASH,
  CHANGE_REFERENCE,
  EXPECTED_PERMISSIONS,
  TARGET_EMPLOYEE_NUMBER,
  advanceExternalRecord,
  assertTransition,
  auditCapability,
  buildExternalRecord,
  canTransition,
  containsSensitiveValue,
  isPlaceholder,
  isSha256Hex,
  isValidClerkUserId,
  overallResult,
  protectedStateEqual,
  redact,
  sha256Hex,
  validateAuditEvent,
  validateBaseline,
  validateExecutionInputs,
  validateForApply,
} from "./relink-core.mjs";

const OLD_CLERK_ID = "user_development_fixture_01";
const PRODUCTION_CLERK_ID = "user_production_fixture_01";

function baselineState(overrides = {}) {
  return {
    v: 1,
    employee_id: "00000000-0000-0000-0000-000000000001",
    employee_number: TARGET_EMPLOYEE_NUMBER,
    email: "admin@example.test",
    status: "active",
    clerk_user_id: OLD_CLERK_ID,
    session_invalid_before: null,
    sessions_revoked_at: null,
    roles: [{ key: "system_admin", active: true }],
    permissions: [...EXPECTED_PERMISSIONS],
    departments: [],
    hash: APPROVED_BEFORE_STATE_HASH,
    ...overrides,
  };
}

function primaryAudit(overrides = {}) {
  return {
    change_reference: CHANGE_REFERENCE,
    event_type: "employee.clerk_identity.relink",
    approval_reference: "APR-TEST-001",
    reason: "One-time approved fixture relink.",
    recovery_point_reference: "REC-TEST-001",
    target_employee_number: TARGET_EMPLOYEE_NUMBER,
    before_state_hash: APPROVED_BEFORE_STATE_HASH,
    after_state_hash: sha256Hex("after"),
    result: "succeeded",
    operator_verification_status: "pending_external_log_verification",
    evidence: { row_update_count: 1 },
    ...overrides,
  };
}

test("isValidClerkUserId accepts only Clerk-shaped identifiers", () => {
  assert.equal(isValidClerkUserId("user_abc123"), true);
  assert.equal(isValidClerkUserId("user_a-b_c"), true);
  assert.equal(isValidClerkUserId("user_"), false);
  assert.equal(isValidClerkUserId("abc123"), false);
  assert.equal(isValidClerkUserId("user_bad space"), false);
  assert.equal(isValidClerkUserId(""), false);
  assert.equal(isValidClerkUserId(null), false);
});

test("isSha256Hex accepts only lowercase 64-character hex", () => {
  assert.equal(isSha256Hex(APPROVED_BEFORE_STATE_HASH), true);
  assert.equal(isSha256Hex(APPROVED_BEFORE_STATE_HASH.toUpperCase()), false);
  assert.equal(isSha256Hex("abc"), false);
  assert.equal(isSha256Hex(null), false);
});

test("isPlaceholder rejects unset approval-style values", () => {
  assert.equal(isPlaceholder("TODO"), true);
  assert.equal(isPlaceholder("REQUIRED"), true);
  assert.equal(isPlaceholder("<approval>"), true);
  assert.equal(isPlaceholder("APR-2026-001"), false);
});

test("redact removes Clerk ids, emails, tokens, and connection strings", () => {
  const raw =
    "connect postgresql://user:pass@host/db password=secret " +
    "user_abc123 org_abc sess_abc sk_live_abc admin@example.test " +
    "Bearer abc.def.ghi eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature";
  const clean = redact(raw);
  assert.equal(clean.includes("user_abc123"), false);
  assert.equal(clean.includes("org_abc"), false);
  assert.equal(clean.includes("sess_abc"), false);
  assert.equal(clean.includes("sk_live_abc"), false);
  assert.equal(clean.includes("admin@example.test"), false);
  assert.equal(clean.includes("postgresql://"), false);
  assert.equal(clean.includes("password=secret"), false);
  assert.equal(clean.includes("abc.def.ghi"), false);
  assert.equal(clean.includes("eyJhbGciOiJIUzI1NiJ9"), false);
  assert.equal(clean.includes("[redacted-clerk-user-id]"), true);
  assert.equal(clean.includes("[redacted-email]"), true);
});

test("containsSensitiveValue rejects secret and PII shapes", () => {
  assert.equal(containsSensitiveValue("user_abc123"), true);
  assert.equal(containsSensitiveValue("admin@example.test"), true);
  assert.equal(containsSensitiveValue("sk_live_abc"), true);
  assert.equal(containsSensitiveValue("postgresql://host/db"), true);
  assert.equal(containsSensitiveValue("APR-2026-001"), false);
  assert.equal(containsSensitiveValue("operator-001"), false);
});

test("validateExecutionInputs fails closed on missing and placeholder values", () => {
  const missing = validateExecutionInputs({}, { requireDatabase: true });
  assert.equal(missing.ok, false);
  assert.equal(missing.checks.productionClerkUserIdPresent, false);
  assert.equal(missing.checks.approvalReferencePresent, false);

  const placeholder = validateExecutionInputs(
    {
      DHOIP_PRODUCTION_CLERK_USER_ID: PRODUCTION_CLERK_ID,
      DHOIP_APPROVAL_REFERENCE: "TODO",
      DHOIP_OPERATOR_REFERENCE: "REQUIRED",
      DHOIP_RECOVERY_POINT_REFERENCE: "placeholder",
      PGHOST: "localhost",
      PGDATABASE: "dhoip",
      PGUSER: "postgres",
      PGPASSWORD: "not-printed",
    },
    { requireDatabase: true },
  );
  assert.equal(placeholder.ok, false);
  assert.equal(placeholder.checks.approvalReferenceNotPlaceholder, false);
  assert.equal(placeholder.checks.operatorReferenceNotPlaceholder, false);
  assert.equal(placeholder.checks.recoveryPointReferenceNotPlaceholder, false);
});

test("validateExecutionInputs passes with complete non-placeholder inputs", () => {
  const result = validateExecutionInputs(
    {
      DHOIP_PRODUCTION_CLERK_USER_ID: PRODUCTION_CLERK_ID,
      DHOIP_APPROVAL_REFERENCE: "APR-2026-001",
      DHOIP_OPERATOR_REFERENCE: "operator-001",
      DHOIP_RECOVERY_POINT_REFERENCE: "pitr-2026-12-05T10:00Z",
      PGHOST: "localhost",
      PGDATABASE: "dhoip",
      PGUSER: "postgres",
      PGPASSWORD: "not-printed",
    },
    { requireDatabase: true, requireAuthorization: true },
  );
  assert.equal(result.ok, false);
  assert.equal(result.checks.executionAuthorized, false);

  const authorized = validateExecutionInputs(
    {
      DHOIP_PRODUCTION_CLERK_USER_ID: PRODUCTION_CLERK_ID,
      DHOIP_APPROVAL_REFERENCE: "APR-2026-001",
      DHOIP_OPERATOR_REFERENCE: "operator-001",
      DHOIP_RECOVERY_POINT_REFERENCE: "pitr-2026-12-05T10:00Z",
      DHOIP_EXECUTION_AUTHORIZED: "yes",
      PGHOST: "localhost",
      PGDATABASE: "dhoip",
      PGUSER: "postgres",
      PGPASSWORD: "not-printed",
    },
    { requireDatabase: true, requireAuthorization: true },
  );
  assert.equal(authorized.ok, true);
});

test("validateExecutionInputs rejects an overridden approved hash and secret references", () => {
  const base = {
    DHOIP_PRODUCTION_CLERK_USER_ID: PRODUCTION_CLERK_ID,
    DHOIP_APPROVAL_REFERENCE: "APR-2026-001",
    DHOIP_OPERATOR_REFERENCE: "operator-001",
    DHOIP_RECOVERY_POINT_REFERENCE: "pitr-2026-12-05T10:00Z",
    PGHOST: "localhost",
    PGDATABASE: "dhoip",
    PGUSER: "postgres",
    PGPASSWORD: "not-printed",
  };

  const override = validateExecutionInputs(
    { ...base, DHOIP_EXPECTED_BEFORE_STATE_HASH: sha256Hex("other") },
    { requireDatabase: true },
  );
  assert.equal(override.ok, false);
  assert.equal(override.checks.expectedBeforeHashNotOverridden, false);
  assert.equal(override.values.expectedBeforeHash, APPROVED_BEFORE_STATE_HASH);

  const secret = validateExecutionInputs(
    { ...base, DHOIP_OPERATOR_REFERENCE: "user_abc123" },
    { requireDatabase: true },
  );
  assert.equal(secret.ok, false);
  assert.equal(secret.checks.operatorReferenceNoSensitiveValue, false);

  const email = validateExecutionInputs(
    { ...base, DHOIP_APPROVAL_REFERENCE: "admin@example.test" },
    { requireDatabase: true },
  );
  assert.equal(email.checks.approvalReferenceNoSensitiveValue, false);
});

test("validateExecutionInputs requires certificate-verified TLS when requested", () => {
  const base = {
    DHOIP_PRODUCTION_CLERK_USER_ID: PRODUCTION_CLERK_ID,
    DHOIP_APPROVAL_REFERENCE: "APR-2026-001",
    DHOIP_OPERATOR_REFERENCE: "operator-001",
    DHOIP_RECOVERY_POINT_REFERENCE: "pitr-2026-12-05T10:00Z",
    PGHOST: "localhost",
    PGDATABASE: "dhoip",
    PGUSER: "postgres",
    PGPASSWORD: "not-printed",
  };

  const noTls = validateExecutionInputs(base, {
    requireDatabase: true,
    requireSecureTls: true,
  });
  assert.equal(noTls.ok, false);
  assert.equal(noTls.checks.tlsCertificateVerified, false);

  const verifyFull = validateExecutionInputs(
    { ...base, PGSSLMODE: "verify-full" },
    { requireDatabase: true, requireSecureTls: true },
  );
  assert.equal(verifyFull.ok, true);
  assert.equal(verifyFull.checks.tlsCertificateVerified, true);
});

test("validateBaseline enforces the approved role, permission, and department set", () => {
  assert.deepEqual(validateBaseline(baselineState()), []);
  assert.match(
    validateBaseline(baselineState({ roles: [] })).join(" "),
    /role assignments/,
  );
  assert.match(
    validateBaseline(
      baselineState({ permissions: [...EXPECTED_PERMISSIONS, "system.extra"] }),
    ).join(" "),
    /permissions/,
  );
  assert.match(
    validateBaseline(
      baselineState({ departments: ["00000000-0000-0000-0000-000000000009"] }),
    ).join(" "),
    /department assignments/,
  );
  assert.match(
    validateBaseline(baselineState({ status: "inactive" })).join(" "),
    /not active/,
  );
});

test("validateForApply accepts a coherent relink and rejects protected drift", () => {
  const before = baselineState();
  const after = baselineState({
    clerk_user_id: PRODUCTION_CLERK_ID,
    hash: sha256Hex("after"),
  });

  const ok = validateForApply({
    before,
    after,
    oldClerkId: OLD_CLERK_ID,
    productionClerkId: PRODUCTION_CLERK_ID,
    collisionCount: 0,
    updateCount: 1,
  });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.failures, []);

  const drifted = validateForApply({
    before,
    after: baselineState({
      clerk_user_id: PRODUCTION_CLERK_ID,
      hash: sha256Hex("after"),
      permissions: EXPECTED_PERMISSIONS.slice(0, -1),
    }),
    oldClerkId: OLD_CLERK_ID,
    productionClerkId: PRODUCTION_CLERK_ID,
    collisionCount: 0,
    updateCount: 1,
  });
  assert.equal(drifted.ok, false);
  assert.match(drifted.failures.join(" "), /permissions|protected/);

  const collision = validateForApply({
    before,
    after,
    oldClerkId: OLD_CLERK_ID,
    productionClerkId: PRODUCTION_CLERK_ID,
    collisionCount: 1,
    updateCount: 1,
  });
  assert.equal(collision.ok, false);

  const wrongBaseline = validateForApply({
    before: { ...before, hash: sha256Hex("other") },
    after,
    oldClerkId: OLD_CLERK_ID,
    productionClerkId: PRODUCTION_CLERK_ID,
    collisionCount: 0,
    updateCount: 1,
  });
  assert.equal(wrongBaseline.ok, false);
  assert.match(wrongBaseline.failures.join(" "), /preflight baseline/);
});

test("protectedStateEqual ignores the mapping and updated_at but catches real drift", () => {
  const before = baselineState({ updated_at: "2026-01-01T00:00:00Z" });
  const after = baselineState({
    clerk_user_id: PRODUCTION_CLERK_ID,
    updated_at: "2026-12-05T00:00:00Z",
    hash: sha256Hex("after"),
  });
  assert.equal(protectedStateEqual(before, after), true);
  assert.equal(
    protectedStateEqual(before, { ...after, status: "inactive" }),
    false,
  );
});

test("validateAuditEvent enforces append-only event shapes", () => {
  assert.equal(validateAuditEvent(primaryAudit()).ok, true);

  assert.equal(
    validateAuditEvent(primaryAudit({ operator_reference: "fabricated" })).ok,
    false,
  );
  assert.equal(
    validateAuditEvent(primaryAudit({ after_state_hash: APPROVED_BEFORE_STATE_HASH })).ok,
    false,
  );

  const verification = validateAuditEvent({
    ...primaryAudit(),
    event_type: "maintenance.post_commit.verification",
    primary_event_id: "00000000-0000-0000-0000-000000000002",
    result: "verified",
  });
  assert.equal(verification.ok, true);

  const provenanceMissing = validateAuditEvent({
    ...primaryAudit(),
    event_type: "maintenance.operator.provenance.verified",
    primary_event_id: "00000000-0000-0000-0000-000000000002",
    operator_reference: undefined,
    operator_verification_status: "verified",
    result: "verified",
  });
  assert.equal(provenanceMissing.ok, false);

  const reconciliation = validateAuditEvent({
    ...primaryAudit(),
    event_type: "maintenance.reconciliation",
    primary_event_id: "00000000-0000-0000-0000-000000000002",
    result: "reconciled",
  });
  assert.equal(reconciliation.ok, true);
});

test("execution-state machine blocks skipping verification states", () => {
  assert.equal(canTransition("PREPARED", "EXECUTING"), true);
  assert.equal(canTransition("PREPARED", "VERIFIED"), false);
  assert.equal(canTransition("COMMITTED", "VERIFICATION_PENDING"), true);
  assert.equal(canTransition("VERIFIED", "FAILED"), false);
  assert.equal(assertTransition("EXECUTING", "COMMITTED"), "COMMITTED");
  assert.throws(() => assertTransition("PREPARED", "VERIFIED"), /Illegal/);
});

test("auditCapability distinguishes atomic, partial, and unavailable", () => {
  assert.equal(
    auditCapability({ tableExists: true, functionExists: true, canExecute: true }),
    "atomic",
  );
  assert.equal(
    auditCapability({ tableExists: true, functionExists: true, canExecute: false }),
    "partial",
  );
  assert.equal(
    auditCapability({
      tableExists: true,
      functionExists: true,
      canExecute: true,
      compliant: false,
    }),
    "partial",
  );
  assert.equal(
    auditCapability({ tableExists: false, functionExists: false, canExecute: false }),
    "unavailable",
  );
});

test("overallResult requires every check to pass", () => {
  assert.equal(overallResult({ a: true, b: true }), "PASS");
  assert.equal(overallResult({ a: true, b: false }), "FAIL");
  assert.equal(overallResult({}), "FAIL");
});

test("external record carries no raw identifiers and tracks transitions", () => {
  const record = buildExternalRecord({
    approvalReference: "APR-2026-001",
    operatorReference: "operator-001",
    recoveryPointReference: "REC-001",
    database: { database: "postgres", sessionUser: "postgres", currentUser: "postgres" },
    beforeStateHash: APPROVED_BEFORE_STATE_HASH,
    auditMode: "atomic",
  });

  const serialized = JSON.stringify(record);
  assert.equal(serialized.includes(OLD_CLERK_ID), false);
  assert.equal(serialized.includes(PRODUCTION_CLERK_ID), false);
  assert.equal(serialized.includes("admin@example.test"), false);
  assert.equal(record.status, "PREPARED");
  assert.equal(record.history.length, 1);

  const executing = advanceExternalRecord(record, "EXECUTING");
  assert.equal(executing.status, "EXECUTING");
  assert.equal(executing.history.length, 2);
  assert.throws(() => advanceExternalRecord(record, "VERIFIED"), /Illegal/);
});
