import assert from "node:assert/strict";
import test from "node:test";
import { inspectProductionEnv } from "./production-env-core.mjs";

const LIVE = {
  NODE_ENV: "production",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_fixture",
  CLERK_SECRET_KEY: "sk_live_fixture",
  DATABASE_URL:
    "postgresql://dhoip_app:fixture@db.example.test:6543/postgres?sslmode=require",
  STAFF_WRITE_KEY_ID: "33333333-3333-4333-8333-333333333333",
  STAFF_WRITE_SIGNING_KEY: "a".repeat(64),
  ALLOW_DESTRUCTIVE_DB_TESTS: "0",
  STAGE_B_LIVE_TESTS: "0",
};

test("accepts a complete live production environment", () => {
  const result = inspectProductionEnv(LIVE);
  assert.equal(result.ok, true);
  assert.equal(result.checks.databaseUrlRuntimeRole, true);
  assert.equal(result.checks.databaseUrlSslRequired, true);
});

test("rejects missing Clerk and database configuration", () => {
  const result = inspectProductionEnv({ NODE_ENV: "production" });
  assert.equal(result.ok, false);
  assert.equal(result.checks.clerkPublishablePresent, false);
  assert.equal(result.checks.clerkSecretPresent, false);
  assert.equal(result.checks.databaseUrlPresent, false);
});

test("rejects test Clerk keys unless explicitly allowed", () => {
  const testEnv = {
    ...LIVE,
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_fixture",
    CLERK_SECRET_KEY: "sk_test_fixture",
  };
  assert.equal(inspectProductionEnv(testEnv).ok, false);
  assert.equal(inspectProductionEnv(testEnv, { allowTestKeys: true }).ok, true);
});

test("rejects mixed live/test Clerk keys", () => {
  const result = inspectProductionEnv({
    ...LIVE,
    CLERK_SECRET_KEY: "sk_test_fixture",
  });
  assert.equal(result.ok, false);
  assert.equal(result.checks.clerkKeysConsistent, false);
});

test("rejects privileged or service-role database usernames", () => {
  for (const username of ["postgres", "service_role", "supabase_admin"]) {
    const result = inspectProductionEnv({
      ...LIVE,
      DATABASE_URL: `postgresql://${username}:fixture@db.example.test:5432/postgres?sslmode=require`,
    });
    assert.equal(result.ok, false, username);
    assert.equal(result.checks.databaseUrlRuntimeRole, false, username);
  }
});

test("rejects non-TLS and equal migration URLs", () => {
  const noTls = inspectProductionEnv({
    ...LIVE,
    DATABASE_URL:
      "postgresql://dhoip_app:fixture@db.example.test:5432/postgres?sslmode=disable",
  });
  assert.equal(noTls.ok, false);
  assert.equal(noTls.checks.databaseUrlSslRequired, false);

  const sameUrl = inspectProductionEnv({
    ...LIVE,
    MIGRATION_DATABASE_URL: LIVE.DATABASE_URL,
  });
  assert.equal(sameUrl.ok, false);
  assert.equal(sameUrl.checks.databaseUrlNotMigrationUrl, false);
});

test("requires the staff-write key and rejects provisioning secrets", () => {
  const missingStaffKey = inspectProductionEnv({
    ...LIVE,
    STAFF_WRITE_SIGNING_KEY: "",
  });
  assert.equal(missingStaffKey.ok, false);
  assert.equal(missingStaffKey.checks.staffWriteKeyIdPresent, true);
  assert.equal(missingStaffKey.checks.staffWriteSigningKeyValid, false);

  const invalidKeyId = inspectProductionEnv({
    ...LIVE,
    STAFF_WRITE_KEY_ID: "staff-live",
  });
  assert.equal(invalidKeyId.ok, false);
  assert.equal(invalidKeyId.checks.staffWriteKeyIdFormat, false);

  const provisioningSecret = inspectProductionEnv({
    ...LIVE,
    PROVISIONER_DATABASE_URL: "postgresql://dhoip_provisioner:fixture@example.test/db",
  });
  assert.equal(provisioningSecret.ok, false);
  assert.equal(provisioningSecret.checks.provisioningSecretsAbsent, false);
});

test("rejects receipt-token, bootstrap, test and destructive runtime settings", () => {
  for (const [name, value] of [
    ["DHOIP_RECEIPT_TOKEN_FILE", "C:/temp/token"],
    ["DHOIP_PROVISIONING_TOKEN_FILE", "C:/temp/legacy-token"],
    ["BOOTSTRAP_DATABASE_URL", "postgresql://owner:fixture@example.test/db"],
    ["TEST_DATABASE_URL", "postgresql://dhoip_app:fixture@example.test/db"],
    ["TEST_DATABASE_ADMIN_URL", "postgresql://postgres:fixture@example.test/db"],
    ["DHOIP_PROVISIONING_ATTESTATION_KEY_ID", "00000000-0000-4000-8000-000000000001"],
    ["DHOIP_PROVISIONING_ATTESTATION_KEY", "a".repeat(64)],
    ["DHOIP_PROVISIONING_PII_KEY_ID", "00000000-0000-4000-8000-000000000002"],
    ["DHOIP_PROVISIONING_PII_KEY", "b".repeat(64)],
  ]) {
    const result = inspectProductionEnv({ ...LIVE, [name]: value });
    assert.equal(result.ok, false, name);
    assert.equal(result.checks.provisioningSecretsAbsent, false, name);
  }

  for (const name of ["ALLOW_DESTRUCTIVE_DB_TESTS", "STAGE_B_LIVE_TESTS"]) {
    const result = inspectProductionEnv({ ...LIVE, [name]: "1" });
    assert.equal(result.ok, false, name);
    assert.equal(result.checks.destructiveTestFlagsDisabled, false, name);
  }
});

test("rejects invalid optional timeout values", () => {
  const result = inspectProductionEnv({
    ...LIVE,
    DATABASE_IDLE_TIMEOUT_SECONDS: "0",
    DATABASE_MAX_LIFETIME_SECONDS: "abc",
    DATABASE_CONNECT_TIMEOUT_SECONDS: "61",
  });
  assert.equal(result.ok, false);
  assert.equal(result.checks.idleTimeoutValid, false);
  assert.equal(result.checks.maxLifetimeValid, false);
  assert.equal(result.checks.connectTimeoutValid, false);
});
