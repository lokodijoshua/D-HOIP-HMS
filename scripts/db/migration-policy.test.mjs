import assert from "node:assert/strict";
import test from "node:test";
import {
  LEGACY_STAGE_B_TABLES,
  assertNoApplicationTablesBeforeJournal,
  classifyDhoipTableNames,
  isApprovedLegacyStageBTable,
} from "./migration-policy.mjs";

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
