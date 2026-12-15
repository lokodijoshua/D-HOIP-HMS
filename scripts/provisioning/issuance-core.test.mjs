import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAttestationPayload,
  containsSensitiveValue,
  decodePublishableKeyInstance,
  isPlaceholder,
  isValidClerkUserId,
  isValidEmployeeNumber,
  isValidInstance,
  redact,
  sha256Hex,
  signAttestation,
  validateClerkUser,
  validateIssuanceEnv,
  validateClerkInstanceBinding,
  verifyClerkInstanceBinding,
} from "./issuance-core.mjs";

const PUBLISHABLE_KEY = `pk_live_${Buffer.from("clerk.production.test$").toString("base64")}`;

function validEnv(overrides = {}) {
  return {
    PROVISIONING_ISSUER_DATABASE_URL:
      "postgresql://issuer:example@127.0.0.1:5432/dhoip_test?sslmode=disable",
    CLERK_PRODUCTION_SECRET_KEY: "sk_live_example",
    CLERK_PRODUCTION_PUBLISHABLE_KEY: PUBLISHABLE_KEY,
    DHOIP_TARGET_CLERK_USER_ID: "user_production_example",
    DHOIP_EMPLOYEE_NUMBER: "DHC-ADMIN-0002",
    DHOIP_APPROVAL_REFERENCE: "CHG-2026-001",
    DHOIP_TARGET_DEPLOYMENT_INSTANCE: "supabase-project-ref",
    DHOIP_EXPECTED_CLERK_INSTANCE: "clerk.production.test",
    DHOIP_PROVISIONING_ATTESTATION_KEY_ID: "00000000-0000-4000-8000-000000000001",
    DHOIP_PROVISIONING_ATTESTATION_KEY: "a".repeat(64),
    DHOIP_RECEIPT_TTL_SECONDS: "300",
    DHOIP_RECEIPT_TOKEN_FILE: "C:/temp/receipt-token.txt",
    DHOIP_EXECUTION_AUTHORIZED: "yes",
    ...overrides,
  };
}

test("validates Clerk, employee and instance formats", () => {
  assert.equal(isValidClerkUserId("user_abc-123_X"), true);
  assert.equal(isValidClerkUserId("abc"), false);
  assert.equal(isValidClerkUserId("user_"), false);
  assert.equal(isValidEmployeeNumber("DHC-ADMIN-0002"), true);
  assert.equal(isValidEmployeeNumber("-bad"), false);
  assert.equal(isValidInstance("clerk.production.test"), true);
  assert.equal(isValidInstance("bad host"), false);
});

test("detects placeholders and sensitive reference values", () => {
  assert.equal(isPlaceholder("TBD"), true);
  assert.equal(isPlaceholder("CHG-2026-001"), false);
  assert.equal(containsSensitiveValue("user_abc123"), true);
  assert.equal(containsSensitiveValue("admin@example.test"), true);
  assert.equal(containsSensitiveValue("sk_live_abc"), true);
  assert.equal(containsSensitiveValue("CHG-2026-001"), false);
});

test("redacts identities, emails, secrets and connection strings", () => {
  const output = redact(
    "user_abc123 admin@example.test sk_live_secret Bearer abc.def postgresql://u:p@h/db",
  );
  assert.equal(output.includes("user_abc123"), false);
  assert.equal(output.includes("admin@example.test"), false);
  assert.equal(output.includes("sk_live_secret"), false);
  assert.equal(output.includes("postgresql://"), false);
});

test("hashes deterministically", () => {
  assert.equal(
    sha256Hex("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});

test("derives the Clerk instance from a live publishable key", () => {
  assert.equal(decodePublishableKeyInstance(PUBLISHABLE_KEY), "clerk.production.test");
  assert.equal(
    decodePublishableKeyInstance(
      `pk_test_${Buffer.from("clerk.test$").toString("base64")}`,
    ),
    null,
  );
  assert.equal(decodePublishableKeyInstance("not-a-key"), null);
});

test("accepts only a verified, unbanned Clerk user with a display name", () => {
  const valid = {
    id: "user_production_example",
    primary_email_address_id: "idn_1",
    email_addresses: [
      {
        id: "idn_1",
        email_address: "Admin@Example.test",
        verification: { status: "verified" },
      },
    ],
    first_name: "Administrator",
    last_name: "B",
    banned: false,
    locked: false,
    deprovisioned: false,
  };
  const result = validateClerkUser(valid, "user_production_example");
  assert.equal(result.ok, true);
  assert.equal(result.value.email, "admin@example.test");

  assert.equal(
    validateClerkUser({ ...valid, id: "user_other" }, "user_production_example").ok,
    false,
  );
  assert.equal(
    validateClerkUser(
      {
        ...valid,
        email_addresses: [
          {
            id: "idn_1",
            email_address: "admin@example.test",
            verification: { status: "unverified" },
          },
        ],
      },
      "user_production_example",
    ).ok,
    false,
  );
  assert.equal(validateClerkUser({ ...valid, banned: true }, "user_production_example").ok, false);
  assert.equal(
    validateClerkUser({ ...valid, deprovisioned: true }, "user_production_example").ok,
    false,
  );
  assert.equal(
    validateClerkUser(
      { ...valid, deprovisioned: undefined },
      "user_production_example",
    ).ok,
    false,
  );
  assert.equal(
    validateClerkUser(
      { ...valid, banned: undefined },
      "user_production_example",
    ).ok,
    false,
  );
  assert.equal(
    validateClerkUser(
      {
        ...valid,
        email_addresses: [
          ...valid.email_addresses,
          {
            id: "idn_1",
            email_address: "duplicate@example.test",
            verification: { status: "verified" },
          },
        ],
      },
      "user_production_example",
    ).ok,
    false,
  );
  assert.equal(
    validateClerkUser(
      { ...valid, first_name: "", last_name: "" },
      "user_production_example",
    ).ok,
    false,
  );
});

test("binds the secret-key instance to the publishable-key instance", () => {
  const instance = {
    id: "ins_production_test",
    environmentType: "production",
  };
  const domains = [{ frontendApiUrl: "https://clerk.production.test" }];
  const accepted = validateClerkInstanceBinding({
    publishableKey: PUBLISHABLE_KEY,
    instance,
    domains,
  });
  assert.equal(accepted.ok, true);
  assert.equal(accepted.instanceId, "ins_production_test");
  assert.equal(accepted.frontendApiHost, "clerk.production.test");

  assert.equal(
    validateClerkInstanceBinding({
      publishableKey: PUBLISHABLE_KEY,
      instance,
      domains: [{ frontendApiUrl: "https://clerk.other.test" }],
    }).ok,
    false,
  );
  assert.equal(
    validateClerkInstanceBinding({
      publishableKey: PUBLISHABLE_KEY,
      instance: { ...instance, environmentType: "development" },
      domains,
    }).ok,
    false,
  );
  assert.equal(
    validateClerkInstanceBinding({
      publishableKey: PUBLISHABLE_KEY,
      instance,
      domains: [],
    }).ok,
    false,
  );
  assert.equal(
    validateClerkInstanceBinding({
      publishableKey: "not-a-key",
      instance,
      domains,
    }).ok,
    false,
  );
});

test("fetches instance evidence and fails closed without leaking the secret", async () => {
  const requested = [];
  const fetchImpl = async (url, init) => {
    requested.push({ url: String(url), authorization: init?.headers?.Authorization });
    if (String(url).endsWith("/instance")) {
      return new Response(
        JSON.stringify({
          id: "ins_production_test",
          object: "instance",
          environment_type: "production",
          allowed_origins: ["https://dhoip.example.test"],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (String(url).endsWith("/domains")) {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: "dmn_primary",
              name: "dhoip.example.test",
              frontend_api_url: "https://clerk.production.test",
            },
          ],
          total_count: 1,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response("{}", { status: 404 });
  };

  const result = await verifyClerkInstanceBinding({
    secretKey: "sk_live_fixture",
    publishableKey: PUBLISHABLE_KEY,
    fetchImpl,
  });
  assert.equal(result.ok, true);
  assert.equal(requested.length, 2);
  assert.equal(
    requested.every((row) => row.authorization === "Bearer sk_live_fixture"),
    true,
  );

  const failure = await verifyClerkInstanceBinding({
    secretKey: "sk_live_fixture",
    publishableKey: PUBLISHABLE_KEY,
    fetchImpl: async () => new Response("{}", { status: 401 }),
  }).catch((error) => error);
  assert.equal(failure?.message?.includes("sk_live_fixture"), false);
});

test("signed attestation uses the authenticated identity, not caller-supplied values", () => {
  const payload = JSON.parse(
    buildAttestationPayload(
      {
        userId: "user_authenticated",
        targetClerkUserId: "user_caller_supplied",
        email: "verified@example.test",
        firstName: "Verified",
        lastName: "User",
        derivedClerkInstance: "clerk.production.test",
        deploymentInstance: "supabase-project-ref",
        employeeNumber: "DHC-ADMIN-0002",
        approvalReference: "CHG-2026-001",
        attestationKeyId: "00000000-0000-4000-8000-000000000001",
        ttlSeconds: 300,
      },
      { now: new Date("2026-01-01T00:00:00.000Z"), nonce: "d".repeat(64) },
    ),
  );
  assert.equal(payload.target_clerk_user_id, "user_authenticated");
  assert.equal(payload.target_email, "verified@example.test");
  assert.equal(payload.clerk_instance, "clerk.production.test");
});

test("validates a complete issuer environment", () => {
  const result = validateIssuanceEnv(validEnv(), {
    requireAuthorization: true,
    requireTokenFile: true,
  });
  assert.equal(result.ok, true);
  assert.equal(result.values.derivedClerkInstance, "clerk.production.test");
});

test("rejects test keys, bad formats, placeholders and missing authorization", () => {
  assert.equal(
    validateIssuanceEnv(validEnv({ CLERK_PRODUCTION_SECRET_KEY: "sk_test_example" }), {
      requireAuthorization: true,
    }).ok,
    false,
  );
  assert.equal(
    validateIssuanceEnv(
      validEnv({
        CLERK_PRODUCTION_PUBLISHABLE_KEY: `pk_test_${Buffer.from("clerk.test$").toString("base64")}`,
      }),
      { requireAuthorization: true },
    ).ok,
    false,
  );
  assert.equal(
    validateIssuanceEnv(validEnv({ DHOIP_EMPLOYEE_NUMBER: "-bad" }), {
      requireAuthorization: true,
    }).ok,
    false,
  );
  assert.equal(
    validateIssuanceEnv(validEnv({ DHOIP_APPROVAL_REFERENCE: "TBD" }), {
      requireAuthorization: true,
    }).ok,
    false,
  );
  assert.equal(
    validateIssuanceEnv(validEnv({ DHOIP_APPROVAL_REFERENCE: "admin@example.test" }), {
      requireAuthorization: true,
    }).ok,
    false,
  );
  assert.equal(
    validateIssuanceEnv(validEnv({ DHOIP_RECEIPT_TTL_SECONDS: "10" }), {
      requireAuthorization: true,
    }).ok,
    false,
  );
  assert.equal(
    validateIssuanceEnv(validEnv({ DHOIP_EXECUTION_AUTHORIZED: "no" }), {
      requireAuthorization: true,
    }).ok,
    false,
  );
  assert.equal(
    validateIssuanceEnv(validEnv({ DHOIP_EXPECTED_CLERK_INSTANCE: "clerk.other.test" }), {
      requireAuthorization: true,
    }).ok,
    false,
  );
  assert.equal(
    validateIssuanceEnv(validEnv({ DHOIP_EXPECTED_CLERK_INSTANCE: "" }), {
      requireAuthorization: true,
    }).ok,
    false,
  );
  assert.equal(
    validateIssuanceEnv(
      validEnv({
        PROVISIONING_ISSUER_DATABASE_URL:
          "postgresql://issuer:example@127.0.0.1:6543/dhoip_test?sslmode=disable",
      }),
      { requireAuthorization: true },
    ).ok,
    false,
  );
  assert.equal(
    validateIssuanceEnv(validEnv({ DHOIP_PROVISIONING_ATTESTATION_KEY: "bad" }), {
      requireAuthorization: true,
    }).ok,
    false,
  );
  assert.equal(
    validateIssuanceEnv(
      validEnv({ DHOIP_PROVISIONING_ATTESTATION_KEY_ID: "not-a-uuid" }),
      { requireAuthorization: true },
    ).ok,
    false,
  );
});

test("builds and signs a bound, expiring attestation payload", () => {
  const payload = buildAttestationPayload(
    {
      userId: "user_production_example",
      email: "admin@example.test",
      firstName: "Admin",
      lastName: "B",
      derivedClerkInstance: "clerk.production.test",
      deploymentInstance: "supabase-project-ref",
      employeeNumber: "DHC-ADMIN-0002",
      approvalReference: "CHG-2026-001",
      attestationKeyId: "00000000-0000-4000-8000-000000000001",
      ttlSeconds: 300,
    },
    {
      now: new Date("2026-01-01T00:00:00.000Z"),
      nonce: "b".repeat(64),
    },
  );
  const parsed = JSON.parse(payload);
  assert.equal(parsed.purpose, "provisioning-attestation");
  assert.equal(parsed.operation, "employee.system_admin.provision");
  assert.equal(parsed.target_clerk_user_id, "user_production_example");
  assert.equal(parsed.clerk_instance, "clerk.production.test");
  assert.equal(parsed.deployment_instance, "supabase-project-ref");
  assert.equal(parsed.nonce, "b".repeat(64));
  assert.equal(parsed.expires_at, "2026-01-01T00:05:00.000Z");
  const mac = signAttestation(payload, "c".repeat(64));
  assert.match(mac, /^[0-9a-f]{64}$/);
  assert.equal(mac, signAttestation(payload, "c".repeat(64)));
});



