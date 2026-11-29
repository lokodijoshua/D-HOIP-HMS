export const LEGACY_STAGE_B_TABLES = Object.freeze([
  "stage_b_employee_link",
  "stage_b_probe_resource",
]);

const LEGACY_STAGE_B_SET = new Set(LEGACY_STAGE_B_TABLES);

export function isApprovedLegacyStageBTable(name) {
  return LEGACY_STAGE_B_SET.has(name);
}

export function classifyDhoipTableNames(names) {
  const legacy = [];
  const application = [];
  for (const name of names) {
    if (typeof name !== "string" || name.length === 0) continue;
    if (isApprovedLegacyStageBTable(name)) legacy.push(name);
    else application.push(name);
  }
  return { legacy, application };
}

export function assertNoApplicationTablesBeforeJournal(names) {
  const { application } = classifyDhoipTableNames(names);
  if (application.length > 0) {
    throw new Error(
      `Database has untracked application tables but no migration journal: ${application.join(
        ", ",
      )}. Refusing to guess migration history.`,
    );
  }
}
