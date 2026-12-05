import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { stageWasmSwc } from "./stage-wasm-swc-core.mjs";

const NEXT_VERSION = "16.4.6";
const FILES = ["package.json", "wasm.js", "wasm_bg.wasm", "wasm.d.ts"];

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function createFixture({ wasmVersion = NEXT_VERSION } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "dhoip-wasm-stage-"));
  writeJson(path.join(root, "package.json"), {
    name: "fixture",
    version: "0.0.0",
  });
  writeJson(path.join(root, "node_modules", "next", "package.json"), {
    name: "next",
    version: NEXT_VERSION,
  });
  const wasmDir = path.join(
    root,
    "node_modules",
    "@next",
    "swc-wasm-nodejs",
  );
  writeJson(path.join(wasmDir, "package.json"), {
    name: "@next/swc-wasm-nodejs",
    version: wasmVersion,
  });
  fs.writeFileSync(path.join(wasmDir, "wasm.js"), "export {};\n", "utf8");
  fs.writeFileSync(path.join(wasmDir, "wasm_bg.wasm"), "wasm-fixture", "utf8");
  fs.writeFileSync(path.join(wasmDir, "wasm.d.ts"), "export {};\n", "utf8");
  return root;
}

test("stages the matching wasm package into next/wasm and is idempotent", () => {
  const root = createFixture();
  try {
    const first = stageWasmSwc({ projectRoot: root });
    assert.equal(first.staged, true);
    assert.equal(first.version, NEXT_VERSION);
    for (const file of FILES) {
      assert.equal(
        fs.existsSync(path.join(first.destination, file)),
        true,
        file,
      );
    }
    assert.equal(
      fs.readFileSync(path.join(first.destination, "wasm_bg.wasm"), "utf8"),
      "wasm-fixture",
    );

    const second = stageWasmSwc({ projectRoot: root });
    assert.equal(second.staged, false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("rejects a wasm version that does not match Next.js", () => {
  const root = createFixture({ wasmVersion: "16.4.5" });
  try {
    assert.throws(
      () => stageWasmSwc({ projectRoot: root }),
      /must match/,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("rejects an incomplete wasm package", () => {
  const root = createFixture();
  try {
    fs.rmSync(
      path.join(
        root,
        "node_modules",
        "@next",
        "swc-wasm-nodejs",
        "wasm_bg.wasm",
      ),
    );
    assert.throws(
      () => stageWasmSwc({ projectRoot: root }),
      /missing wasm_bg\.wasm/,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
