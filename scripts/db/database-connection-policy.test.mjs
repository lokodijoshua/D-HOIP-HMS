import assert from "node:assert/strict";
import test from "node:test";
import {
  assertDirectDatabasePrincipal,
  assertDirectSessionDatabaseUrl,
  assertSecureMigrationDatabaseUrl,
  evaluateDirectDatabasePrincipal,
  isTransactionPoolingUrl,
} from "./database-connection-policy.mjs";

test("accepts direct and session-mode database URLs", () => {
  assert.equal(
    isTransactionPoolingUrl(
      "postgresql://dhoip_migrator:secret@db.example.test:5432/postgres",
    ),
    false,
  );
  assert.equal(
    isTransactionPoolingUrl(
      "postgresql://dhoip_migrator:secret@pooler.example.test:5432/postgres",
    ),
    false,
  );
  assert.doesNotThrow(() =>
    assertDirectSessionDatabaseUrl(
      "postgresql://dhoip_migrator:secret@db.example.test:5432/postgres",
      "MIGRATION_DATABASE_URL",
    ),
  );
});

test("rejects transaction-mode pooler URLs", () => {
  for (const url of [
    "postgresql://dhoip_migrator:secret@pooler.example.test:6543/postgres",
    "postgresql://dhoip_migrator:secret@pooler.example.test:5432/postgres?pgbouncer=true",
    "postgresql://dhoip_migrator:secret@pooler.example.test:5432/postgres?pool_mode=transaction",
    "postgresql://dhoip_migrator:secret@pooler.example.test:5432/postgres?supavisor_pool_mode=transaction",
  ]) {
    assert.equal(isTransactionPoolingUrl(url), true, url);
    assert.throws(
      () => assertDirectSessionDatabaseUrl(url, "MIGRATION_DATABASE_URL"),
      /direct PostgreSQL or session-mode connection/i,
    );
  }
});

test("rejects malformed or non-PostgreSQL URLs", () => {
  for (const value of [undefined, "", "not-a-url", "https://example.test/postgres"]) {
    assert.throws(
      () => assertDirectSessionDatabaseUrl(value, "MIGRATION_DATABASE_URL"),
      /valid PostgreSQL connection URL/i,
    );
  }
});

test("requires TLS for non-loopback migration connections", () => {
  assert.doesNotThrow(() =>
    assertSecureMigrationDatabaseUrl(
      "postgresql://dhoip_migrator:secret@db.example.test:5432/postgres?sslmode=verify-full",
      "MIGRATION_DATABASE_URL",
    ),
  );
  assert.doesNotThrow(() =>
    assertSecureMigrationDatabaseUrl(
      "postgresql://dhoip_migrator:secret@127.0.0.1:5432/postgres?sslmode=disable",
      "MIGRATION_DATABASE_URL",
    ),
  );
  for (const url of [
    "postgresql://dhoip_migrator:secret@db.example.test:5432/postgres",
    "postgresql://dhoip_migrator:secret@db.example.test:5432/postgres?sslmode=require",
    "postgresql://dhoip_migrator:secret@db.example.test:5432/postgres?sslmode=disable",
    "postgresql://dhoip_migrator:secret@db.example.test:5432/postgres?sslmode=prefer",
    "postgresql://dhoip_migrator:secret@db.example.test:5432/postgres?sslmode=verify-full&sslmode=disable",
    "postgresql://dhoip_migrator:secret@127.0.0.1:5432/postgres?host=db.example.test",
    "postgresql://dhoip_migrator:secret@127.0.0.1:5432/postgres?port=6543",
  ]) {
    assert.throws(
      () => assertSecureMigrationDatabaseUrl(url, "MIGRATION_DATABASE_URL"),
      /sslmode=verify-ca or verify-full|must not override host or port|must not specify sslmode more than once/i,
    );
  }
});

test("accepts only the direct expected principal without superuser or BYPASSRLS", () => {
  const expected = {
    sessionUser: "dhoip_migrator",
    currentUser: "dhoip_migrator",
    isSuperuser: "off",
    bypassRls: false,
  };
  assert.equal(
    evaluateDirectDatabasePrincipal(expected, "dhoip_migrator").ok,
    true,
  );
  assert.doesNotThrow(() =>
    assertDirectDatabasePrincipal(expected, "dhoip_migrator", "the migration connection"),
  );

  const cases = [
    { ...expected, sessionUser: "authenticator" },
    { ...expected, currentUser: "dhoip_owner" },
    { ...expected, isSuperuser: "on" },
    { ...expected, bypassRls: true },
  ];
  for (const value of cases) {
    assert.equal(
      evaluateDirectDatabasePrincipal(value, "dhoip_migrator").ok,
      false,
    );
  }
});
