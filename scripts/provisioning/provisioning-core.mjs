import { isTransactionPoolingUrl } from "../db/database-connection-policy.mjs";
import { isExactPlatformBootstrapMembership } from "../db/migration-owner-graph.mjs";
import {
  isSha256Hex,
  isNonEmpty,
  isValidEmployeeNumber,
  parsePostgresUrl,
  redact,
  safeError,
  sha256Hex,
} from "./issuance-core.mjs";

export { isSha256Hex, isNonEmpty, parsePostgresUrl, redact, safeError, sha256Hex };

const TOKEN_PATTERN = /^[0-9a-f]{64}$/;
const RECEIPT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidReceiptToken(value) {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}

export function isValidReceiptId(value) {
  return typeof value === "string" && RECEIPT_ID_PATTERN.test(value);
}

export function evaluateProvisionerPreflight({
  status,
  receiptId,
  employeeNumber,
}) {
  const failures = [];
  const found = status?.out_found === true;
  const state = typeof status?.out_state === "string" ? status.out_state : "unknown";
  const actualReceiptId =
    typeof status?.out_receipt_id === "string" ? status.out_receipt_id : null;
  const actualEmployeeNumber =
    typeof status?.out_employee_number === "string"
      ? status.out_employee_number
      : null;

  if (!found) failures.push("The receipt does not exist for this database.");
  if (state !== "issued") {
    failures.push(`The receipt state is ${state}; expected issued.`);
  }
  if (!isValidReceiptId(receiptId)) {
    failures.push("The expected receipt identifier is invalid.");
  } else if (actualReceiptId !== receiptId) {
    failures.push("The receipt identifier does not match the expected receipt.");
  }
  if (!isValidEmployeeNumber(employeeNumber)) {
    failures.push("The expected employee number is invalid.");
  } else if (actualEmployeeNumber !== employeeNumber) {
    failures.push("The receipt employee number does not match the expected identity.");
  }

  return {
    ok: failures.length === 0,
    failures,
    state,
    receiptId: actualReceiptId,
  };
}

export function evaluateProvisioningRolePreflight(
  {
    role,
    outgoingMemberships = [],
    incomingMemberships = [],
    platformBootstrapMemberships = [],
    ownerExists = false,
    canSetOwner = false,
    canUseOwner = false,
  },
  expectedPrincipal,
) {
  const failures = [];
  if (!role) {
    failures.push(`Role ${expectedPrincipal} is missing.`);
  } else {
    for (const attribute of [
      "rolcanlogin",
      "rolinherit",
      "rolbypassrls",
      "rolsuper",
      "rolcreatedb",
      "rolcreaterole",
      "rolreplication",
    ]) {
      const value = role[attribute];
      const expected = attribute === "rolcanlogin";
      if (value !== expected) {
        failures.push(`${attribute} must be ${expected}.`);
      }
    }
  }
  if (outgoingMemberships.length > 0) {
    failures.push("The provisioning role must not be a member of any role.");
  }
  if (incomingMemberships.length > 0) {
    failures.push("The provisioning role must not have unexpected members.");
  }
  if (
    platformBootstrapMemberships.length > 1 ||
    platformBootstrapMemberships.some(
      (row) => !isExactPlatformBootstrapMembership(row, expectedPrincipal),
    )
  ) {
    failures.push(
      "The provisioning role must have at most one exact Supabase bootstrap membership.",
    );
  }
  if (!ownerExists) {
    failures.push("dhoip_owner is missing.");
  }
  if (canSetOwner || canUseOwner) {
    failures.push("The provisioning role must not SET ROLE or use dhoip_owner.");
  }
  return { ok: failures.length === 0, failures };
}

export function validateProvisionerEnv(env = process.env, options = {}) {
  const { requireAuthorization = false } = options;
  const databaseUrl = env.PROVISIONER_DATABASE_URL;
  const tokenFile = env.DHOIP_RECEIPT_TOKEN_FILE;
  const expectedReceiptId = env.DHOIP_EXPECTED_RECEIPT_ID;
  const expectedEmployeeNumber = env.DHOIP_EXPECTED_EMPLOYEE_NUMBER;
  const executionAuthorized = env.DHOIP_EXECUTION_AUTHORIZED === "yes";

  const values = {
    databaseUrl,
    tokenFile,
    expectedReceiptId,
    expectedEmployeeNumber,
    executionAuthorized,
  };

  const checks = {
    databaseUrlPresent: isNonEmpty(databaseUrl),
    databaseUrlProtocolValid: parsePostgresUrl(databaseUrl) !== null,
    databaseUrlNotTransactionPooled: !isTransactionPoolingUrl(databaseUrl),
    tokenFilePresent: isNonEmpty(tokenFile),
    expectedReceiptIdPresent: isNonEmpty(expectedReceiptId),
    expectedReceiptIdFormat: isValidReceiptId(expectedReceiptId),
    expectedEmployeeNumberPresent: isNonEmpty(expectedEmployeeNumber),
    expectedEmployeeNumberFormat: isValidEmployeeNumber(expectedEmployeeNumber),
    executionAuthorized: !requireAuthorization || executionAuthorized,
  };

  return {
    ok: Object.values(checks).every(Boolean),
    checks,
    values,
  };
}


