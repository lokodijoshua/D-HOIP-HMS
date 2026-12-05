#!/usr/bin/env node

import { inspectProductionEnv } from "./production-env-core.mjs";

const allowTestKeys = process.argv.includes("--allow-test-keys");
const result = inspectProductionEnv(process.env, { allowTestKeys });

process.stdout.write(
  `${JSON.stringify(
    {
      mode: "verify:production-env",
      result: result.ok ? "PASS" : "FAIL",
      checks: result.checks,
      note:
        "Only variable presence, shape, role and TLS checks are reported. No secret values are printed.",
    },
    null,
    2,
  )}\n`,
);

process.exitCode = result.ok ? 0 : 1;
