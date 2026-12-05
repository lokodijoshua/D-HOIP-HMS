import assert from "node:assert/strict";
import test from "node:test";
import { inspectProductionEnv } from "./production-env-core.mjs";

const LIVE = {
  NODE_ENV: "production",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_fixture",
  CLERK_SECRET_KEY: "sk_live_fixture",
  DATABASE_URL:
    "postgresql://dhoip_app:fixture@db.example.test:6543/postgres?sslmode=require",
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
