import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";

const drizzleKit = path.resolve("node_modules/drizzle-kit/bin.cjs");

function runDrizzle(args) {
  return spawnSync(process.execPath, [drizzleKit, ...args], {
    cwd: path.resolve("."),
    env: {
      ...process.env,
      MIGRATION_DATABASE_URL:
        "postgresql://dhoip_migrator:policy_secret@127.0.0.1:5432/postgres",
      DATABASE_URL: "postgresql://dhoip_app:app_secret@127.0.0.1:5432/postgres",
    },
    encoding: "utf8",
    timeout: 20_000,
  });
}

test("fails closed for direct drizzle-kit migrate and push", () => {
  for (const args of [
    ["migrate"],
    ["push"],
    ["--config", "drizzle.config.ts", "migrate"],
    ["--config", "drizzle.config.ts", "push"],
  ]) {
    const result = runDrizzle(args);
    const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
    assert.notEqual(result.status, 0, output);
    assert.match(
      output,
      /Direct drizzle-kit migrate\/push is disabled.*npm run db:migrate/i,
      output,
    );
    assert.doesNotMatch(output, /policy_secret|app_secret/);
  }
});
