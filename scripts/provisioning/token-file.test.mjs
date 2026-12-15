import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { assertTokenDestinationAvailable, publishTokenFile } from "./token-file.mjs";

test("refuses an existing token file and publishes exclusively", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "dhoip-token-test-"));
  const tokenFile = path.join(directory, "receipt-token.txt");
  try {
    assert.equal(assertTokenDestinationAvailable(tokenFile), tokenFile);
    const published = publishTokenFile(tokenFile, "d".repeat(64));
    assert.equal(published, tokenFile);
    assert.equal(fs.readFileSync(tokenFile, "utf8").trim(), "d".repeat(64));
    assert.throws(() => assertTokenDestinationAvailable(tokenFile), /already exists/i);
    assert.throws(() => publishTokenFile(tokenFile, "e".repeat(64)), /already exists/i);
    assert.equal(fs.readFileSync(tokenFile, "utf8").trim(), "d".repeat(64));
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("removes the destination when ACL hardening fails before writing the token", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "dhoip-token-test-"));
  const tokenFile = path.join(directory, "receipt-token.txt");
  try {
    assert.throws(
      () =>
        publishTokenFile(tokenFile, "e".repeat(64), {
          secureFile: () => {
            throw new Error("simulated ACL failure");
          },
        }),
      /simulated ACL failure/i,
    );
    assert.equal(fs.existsSync(tokenFile), false);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("refuses a missing parent directory", () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "dhoip-token-test-"));
  try {
    assert.throws(
      () => assertTokenDestinationAvailable(path.join(base, "missing", "token.txt")),
      /ENOENT|not a directory|no such file/i,
    );
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
