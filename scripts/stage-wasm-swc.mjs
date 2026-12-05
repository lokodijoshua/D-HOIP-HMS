#!/usr/bin/env node

import { stageWasmSwc } from "./stage-wasm-swc-core.mjs";

try {
  const result = stageWasmSwc();
  process.stdout.write(
    `${JSON.stringify(
      {
        mode: "stage-wasm-swc",
        result: "PASS",
        staged: result.staged,
        version: result.version,
        destination: result.destination,
      },
      null,
      2,
    )}\n`,
  );
} catch (error) {
  process.stderr.write(
    `${JSON.stringify(
      {
        mode: "stage-wasm-swc",
        result: "FAIL",
        error: error instanceof Error ? error.message : "Staging failed.",
      },
      null,
      2,
    )}\n`,
  );
  process.exitCode = 1;
}
