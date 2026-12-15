import { createHash } from "node:crypto";

export function canonicalizeText(text) {
  return String(text ?? "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

export function canonicalMigrationHash(text) {
  return createHash("sha256").update(canonicalizeText(text), "utf8").digest("hex");
}

export function normalizeJournalAliases(value) {
  if (!Array.isArray(value)) return [];
  const aliases = value.filter(
    (item) => typeof item === "string" && /^[0-9a-f]{64}$/.test(item),
  );
  return [...new Set(aliases)].sort();
}

export function journalHashAccepted(catalogHash, aliases, journalHash) {
  if (typeof journalHash !== "string") return false;
  return journalHash === catalogHash || normalizeJournalAliases(aliases).includes(journalHash);
}
