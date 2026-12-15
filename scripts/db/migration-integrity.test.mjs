import assert from "node:assert/strict";
import test from "node:test";
import {
  canonicalMigrationHash,
  canonicalizeText,
  journalHashAccepted,
  normalizeJournalAliases,
} from "./migration-integrity.mjs";

const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);

test("normalizes CRLF and CR to canonical LF", () => {
  assert.equal(canonicalizeText("a\r\nb\rc\n"), "a\nb\nc\n");
});

test("hashes CRLF and LF representations identically", () => {
  assert.equal(canonicalMigrationHash("a\r\nb\r\n"), canonicalMigrationHash("a\nb\n"));
});

test("detects changed migration content", () => {
  assert.notEqual(canonicalMigrationHash("select 1;\n"), canonicalMigrationHash("select 2;\n"));
});

test("accepts only the canonical hash or explicit historical journal aliases", () => {
  const aliases = normalizeJournalAliases([HASH_B, HASH_B, "not-a-hash"]);
  assert.deepEqual(aliases, [HASH_B]);
  assert.equal(journalHashAccepted(HASH_A, aliases, HASH_A), true);
  assert.equal(journalHashAccepted(HASH_A, aliases, HASH_B), true);
  assert.equal(journalHashAccepted(HASH_A, aliases, "c".repeat(64)), false);
  assert.equal(journalHashAccepted(HASH_A, aliases, "not-a-hash"), false);
});

test("does not allow an arbitrary historical substitution", () => {
  assert.equal(journalHashAccepted(HASH_A, [], "c".repeat(64)), false);
});
