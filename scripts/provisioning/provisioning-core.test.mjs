import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateProvisionerPreflight,
  evaluateProvisioningRolePreflight,
  isValidReceiptToken,
  sha256Hex,
  validateProvisionerEnv,
} from "./provisioning-core.mjs";

function validEnv(overrides = {}) {
  return {
    PROVISIONER_DATABASE_URL:
      "postgresql://provisioner:example@127.0.0.1:5432/dhoip_test?sslmode=disable",
    DHOIP_RECEIPT_TOKEN_FILE: "C:/temp/receipt-token.txt",
    DHOIP_EXPECTED_RECEIPT_ID: "55555555-5555-4555-8555-555555555555",
    DHOIP_EXPECTED_EMPLOYEE_NUMBER: "DHC-ADMIN-0002",
    DHOIP_EXECUTION_AUTHORIZED: "yes",
    ...overrides,
  };
}

test("accepts only 64-lowercase-hex receipt tokens", () => {
  const token = "a".repeat(64);
  assert.equal(isValidReceiptToken(token), true);
  assert.equal(isValidReceiptToken(token.toUpperCase()), false);
  assert.equal(isValidReceiptToken("a".repeat(63)), false);
  assert.equal(isValidReceiptToken(""), false);
});

test("hashes the raw token before it reaches the database", () => {
  const token = "b".repeat(64);
  const hash = sha256Hex(token);
  assert.equal(hash.length, 64);
  assert.notEqual(hash, token);
  assert.match(hash, /^[0-9a-f]{64}$/);
});

test("validates a complete provisioner environment", () => {
  const result = validateProvisionerEnv(validEnv(), { requireAuthorization: true });
  assert.equal(result.ok, true);
});

test("rejects missing database, missing token file and missing authorization", () => {
  assert.equal(
    validateProvisionerEnv(validEnv({ PROVISIONER_DATABASE_URL: "" }), {
      requireAuthorization: true,
    }).ok,
    false,
  );
  assert.equal(
    validateProvisionerEnv(validEnv({ DHOIP_RECEIPT_TOKEN_FILE: "" }), {
      requireAuthorization: true,
    }).ok,
    false,
  );
  assert.equal(
    validateProvisionerEnv(validEnv({ DHOIP_EXECUTION_AUTHORIZED: "no" }), {
      requireAuthorization: true,
    }).ok,
    false,
  );
  assert.equal(
    validateProvisionerEnv(validEnv({ PROVISIONER_DATABASE_URL: "not-a-url" }), {
      requireAuthorization: true,
    }).ok,
    false,
  );
  assert.equal(
    validateProvisionerEnv(validEnv({ DHOIP_EXPECTED_RECEIPT_ID: "" }), {
      requireAuthorization: true,
    }).ok,
    false,
  );
  assert.equal(
    validateProvisionerEnv(validEnv({ DHOIP_EXPECTED_EMPLOYEE_NUMBER: "" }), {
      requireAuthorization: true,
    }).ok,
    false,
  );
  assert.equal(
    validateProvisionerEnv(
      validEnv({
        PROVISIONER_DATABASE_URL:
          "postgresql://provisioner:example@127.0.0.1:6543/dhoip_test?sslmode=disable",
      }),
      { requireAuthorization: true },
    ).ok,
    false,
  );
});

test("requires a dedicated provisioning role with no memberships or owner access", () => {
  const role = {
    rolcanlogin: true,
    rolinherit: false,
    rolbypassrls: false,
    rolsuper: false,
    rolcreatedb: false,
    rolcreaterole: false,
    rolreplication: false,
  };
  const valid = {
    role,
    outgoingMemberships: [],
    incomingMemberships: [],
    platformBootstrapMemberships: [
      {
        member: "postgres",
        granted_role: "dhoip_provisioner",
        grantor: "supabase_admin",
        admin_option: true,
        inherit_option: false,
        set_option: false,
      },
    ],
    ownerExists: true,
    canSetOwner: false,
    canUseOwner: false,
  };
  assert.equal(
    evaluateProvisioningRolePreflight(valid, "dhoip_provisioner").ok,
    true,
  );

  for (const value of [
    { ...valid, role: null },
    { ...valid, role: { ...role, rolinherit: true } },
    { ...valid, role: { ...role, rolbypassrls: true } },
    { ...valid, role: { ...role, rolsuper: true } },
    { ...valid, role: { ...role, rolcreatedb: true } },
    { ...valid, role: { ...role, rolcreaterole: true } },
    { ...valid, role: { ...role, rolreplication: true } },
    { ...valid, outgoingMemberships: [{ granted_role: "dhoip_owner" }] },
    { ...valid, incomingMemberships: [{ member: "other_role" }] },
    {
      ...valid,
      platformBootstrapMemberships: [
        { member: "postgres", granted_role: "dhoip_provisioner" },
        { member: "postgres", granted_role: "dhoip_provisioner" },
      ],
    },
    { ...valid, ownerExists: false },
    { ...valid, canSetOwner: true },
    { ...valid, canUseOwner: true },
  ]) {
    assert.equal(
      evaluateProvisioningRolePreflight(value, "dhoip_provisioner").ok,
      false,
    );
  }
});

test("requires the exact bootstrap direction and every membership option", () => {
  const role = {
    rolcanlogin: true,
    rolinherit: false,
    rolbypassrls: false,
    rolsuper: false,
    rolcreatedb: false,
    rolcreaterole: false,
    rolreplication: false,
  };
  const exact = {
    member: "postgres",
    granted_role: "dhoip_provisioner",
    grantor: "supabase_admin",
    admin_option: true,
    inherit_option: false,
    set_option: false,
  };
  const base = {
    role,
    outgoingMemberships: [],
    incomingMemberships: [],
    platformBootstrapMemberships: [exact],
    ownerExists: true,
    canSetOwner: false,
    canUseOwner: false,
  };

  assert.equal(
    evaluateProvisioningRolePreflight(base, "dhoip_provisioner").ok,
    true,
  );

  for (const row of [
    { ...exact, member: "supabase_admin", grantor: "postgres" },
    { ...exact, granted_role: "dhoip_some_other_role" },
    { ...exact, grantor: "postgres" },
    { ...exact, admin_option: false },
    { ...exact, inherit_option: true },
    { ...exact, set_option: true },
  ]) {
    assert.equal(
      evaluateProvisioningRolePreflight(
        { ...base, platformBootstrapMemberships: [row] },
        "dhoip_provisioner",
      ).ok,
      false,
    );
  }
});

test("requires an issued receipt with the expected identity binding", () => {
  const expected = {
    receiptId: "55555555-5555-4555-8555-555555555555",
    employeeNumber: "DHC-ADMIN-0002",
  };
  const valid = evaluateProvisionerPreflight({
    status: {
      out_found: true,
      out_state: "issued",
      out_receipt_id: expected.receiptId,
      out_employee_number: expected.employeeNumber,
    },
    ...expected,
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.state, "issued");

  for (const status of [
    { out_found: false, out_state: "unknown", out_receipt_id: null, out_employee_number: null },
    { out_found: true, out_state: "expired", out_receipt_id: expected.receiptId, out_employee_number: expected.employeeNumber },
    { out_found: true, out_state: "voided", out_receipt_id: expected.receiptId, out_employee_number: expected.employeeNumber },
    { out_found: true, out_state: "consumed", out_receipt_id: expected.receiptId, out_employee_number: expected.employeeNumber },
    { out_found: true, out_state: "issued", out_receipt_id: "66666666-6666-4666-8666-666666666666", out_employee_number: expected.employeeNumber },
    { out_found: true, out_state: "issued", out_receipt_id: expected.receiptId, out_employee_number: "DHC-ADMIN-9999" },
  ]) {
    assert.equal(
      evaluateProvisionerPreflight({ status, ...expected }).ok,
      false,
    );
  }
});


