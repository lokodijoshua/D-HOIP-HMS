import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import {
  LEGACY_STAGE_B_TABLES,
  assertNoApplicationTablesBeforeJournal,
  classifyDhoipTableNames,
  isApprovedLegacyStageBTable,
} from "./migration-policy.mjs";

function runStatus(env) {
  return spawnSync(
    process.execPath,
    ["scripts/db/migrate.mjs", "--status"],
    {
      cwd: path.resolve("."),
      env: {
        MIGRATION_EXPECTED_DATABASE: "dhoip",
        ...env,
      },
      encoding: "utf8",
    },
  );
}

test("approves exactly the two Stage B tables", () => {
  assert.deepEqual(LEGACY_STAGE_B_TABLES, [
    "stage_b_employee_link",
    "stage_b_probe_resource",
  ]);
  assert.equal(isApprovedLegacyStageBTable("stage_b_employee_link"), true);
  assert.equal(isApprovedLegacyStageBTable("stage_b_probe_resource"), true);
  assert.equal(isApprovedLegacyStageBTable("stage_b_employee_link_extra"), false);
  assert.equal(isApprovedLegacyStageBTable("patients"), false);
});

test("classifies Stage B tables separately from application tables", () => {
  assert.deepEqual(
    classifyDhoipTableNames([
      "stage_b_employee_link",
      "patients",
      "stage_b_probe_resource",
    ]),
    {
      legacy: ["stage_b_employee_link", "stage_b_probe_resource"],
      application: ["patients"],
    },
  );
});

test("allows a fresh or Stage-B-only database before the journal exists", () => {
  assert.doesNotThrow(() => assertNoApplicationTablesBeforeJournal([]));
  assert.doesNotThrow(() =>
    assertNoApplicationTablesBeforeJournal([
      "stage_b_employee_link",
      "stage_b_probe_resource",
    ]),
  );
});

test("rejects any untracked application table before the journal exists", () => {
  assert.throws(
    () =>
      assertNoApplicationTablesBeforeJournal([
        "stage_b_employee_link",
        "patients",
      ]),
    /untracked application tables.*patients/i,
  );
  assert.throws(
    () => assertNoApplicationTablesBeforeJournal(["stage_b_unapproved"]),
    /untracked application tables.*stage_b_unapproved/i,
  );
});

test("requires an explicit MIGRATION_DATABASE_URL and does not fall back to application URLs", () => {
  const env = {
    ...process.env,
    DATABASE_URL: "postgresql://app_user:app_secret@127.0.0.1:1/app",
    POSTGRES_URL: "postgresql://postgres_user:postgres_secret@127.0.0.1:1/postgres",
    SUPABASE_DB_URL: "postgresql://pool_user:pool_secret@127.0.0.1:1/postgres",
  };
  delete env.MIGRATION_DATABASE_URL;
  const result = runStatus(env);
  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  assert.equal(result.status, 1);
  assert.match(output, /MIGRATION_DATABASE_URL is required/i);
  assert.doesNotMatch(output, /postgres_secret|pool_secret|app_secret/);
});

test("requires an expected database for connected status and apply operations", () => {
  const env = {
    ...process.env,
    MIGRATION_DATABASE_URL:
      "postgresql://dhoip_migrator:expected_secret@127.0.0.1:1/dhoip?sslmode=disable",
    MIGRATION_EXPECTED_DATABASE: "",
  };
  const result = runStatus(env);
  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  assert.equal(result.status, 1);
  assert.match(output, /MIGRATION_EXPECTED_DATABASE is required/i);
  assert.doesNotMatch(output, /expected_secret/);
});

test("rejects using DATABASE_URL as the migration URL", () => {
  const result = runStatus({
    ...process.env,
    MIGRATION_DATABASE_URL: "postgresql://same:same_secret@127.0.0.1:1/same",
    DATABASE_URL: "postgresql://same:same_secret@127.0.0.1:1/same",
  });
  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  assert.equal(result.status, 1);
  assert.match(output, /must differ from DATABASE_URL/i);
  assert.doesNotMatch(output, /same_secret/);
});

test("rejects transaction-mode pooler URLs before connecting", () => {
  const secret = `pool-secret-${Date.now()}`;
  const result = runStatus({
    ...process.env,
    MIGRATION_DATABASE_URL: `postgresql://dhoip_migrator:${secret}@127.0.0.1:6543/dhoip`,
  });
  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  assert.equal(result.status, 1);
  assert.match(output, /transaction-mode pooling is not accepted/i);
  assert.doesNotMatch(output, new RegExp(secret));
});

test("redacts credentials from an invalid migration URL failure", () => {
  const secret = `secret-${Date.now()}`;
  const result = runStatus({
    ...process.env,
    MIGRATION_DATABASE_URL: `postgresql://bad_user:${secret}@127.0.0.1:1/dhoip`,
  });
  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  assert.equal(result.status, 1);
  assert.doesNotMatch(output, new RegExp(secret.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});
