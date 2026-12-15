#!/usr/bin/env node

import { randomInt } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import {
  assertNoApplicationTablesBeforeJournal,
  classifyDhoipTableNames,
} from "./migration-policy.mjs";
import {
  canonicalMigrationHash,
  journalHashAccepted,
  normalizeJournalAliases,
} from "./migration-integrity.mjs";
import {
  MIGRATION_ROLE,
  OWNER_ROLE,
  PLATFORM_ADMIN_ROLE,
  isApprovedAppOwnerMembership,
  isExactPlatformBootstrapMembership,
  validateOwnerGraph,
} from "./migration-owner-graph.mjs";
import { assertSecureMigrationDatabaseUrl } from "./database-connection-policy.mjs";
import { auditFunctionAcl } from "./function-acl-policy.mjs";

const ADVISORY_LOCK_KEY = 293270931792;
const JOURNAL_SCHEMA = "drizzle";
const JOURNAL_TABLE = "__drizzle_migrations";
const REVIEW_MARKER = "-- DHOIP-REVIEWED-MIGRATION";
const DEFAULT_APPROVAL_FILE = "scripts/db/approved-migrations.json";
const LEGACY_BASELINE_TAGS = new Set([
  "0000_foundation",
  "0001_foundation_security",
  "0002_optimal_human_robot",
  "0003_faulty_scorpion",
  "0004_unknown_shotgun",
]);

const FORBIDDEN_SQL = [
  [/\b(create|alter|drop)\s+(role|user)\b/i, "role/user DDL"],
  [/\bset\s+(?:(?:session|local)\s+)?(?:role|session\s+authorization)\b/i, "SET ROLE/session authorization"],
  [/\breset\s+role\b/i, "RESET ROLE"],
  [/\bdrop\s+database\b/i, "DROP DATABASE"],
  [/\balter\s+system\b/i, "ALTER SYSTEM"],
  [/\bpassword\s*=/i, "password material"],
];

class RunnerError extends Error {
  constructor(message) {
    super(message);
    this.name = "RunnerError";
  }
}

function fail(message) {
  throw new RunnerError(message);
}

function redact(value) {
  return String(value ?? "")
    .replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted-connection-string]")
    .replace(/password=\S+/gi, "password=[redacted]");
}

function stripSqlComments(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ");
}

function parseArgs(argv) {
  const modes = argv.filter(
    (arg) => arg === "--apply" || arg === "--status" || arg === "--print-hashes",
  );
  if (modes.length !== 1 || argv.length !== 1) {
    fail("Usage: node scripts/db/migrate.mjs --status | --apply | --print-hashes");
  }
  return modes[0];
}

function readJson(file, label) {
  if (!fs.existsSync(file)) fail(`${label} is missing: ${file}`);
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    fail(`Cannot read ${label}: ${error.message}`);
  }
}

function loadCatalog(folder, approvalFile) {
  const journal = readJson(
    path.join(folder, "meta", "_journal.json"),
    "migration journal",
  );
  const approvals = readJson(approvalFile, "migration approval manifest");
  if (
    approvals.schemaVersion !== 1 ||
    !approvals.migrations ||
    typeof approvals.migrations !== "object"
  ) {
    fail("Migration approval manifest must use schemaVersion 1 and a migrations object.");
  }

  const entries = journal.entries ?? [];
  if (!Array.isArray(entries) || entries.length === 0) {
    fail("Migration journal contains no entries.");
  }

  const tags = new Set();
  const catalog = entries.map((entry, index) => {
    if (!entry?.tag || typeof entry.tag !== "string") {
      fail(`Journal entry ${index} has no tag.`);
    }
    if (tags.has(entry.tag)) fail(`Duplicate journal tag: ${entry.tag}.`);
    tags.add(entry.tag);
    if (typeof entry.when !== "number" || !Number.isFinite(entry.when)) {
      fail(`Journal entry ${entry.tag} has no numeric when value.`);
    }

    const file = path.join(folder, `${entry.tag}.sql`);
    if (!fs.existsSync(file)) {
      fail(`Journal migration file is missing: ${file}`);
    }
    const raw = fs.readFileSync(file, "utf8");
    const hash = canonicalMigrationHash(raw);
    const approval = approvals.migrations[entry.tag];
    if (!approval || typeof approval !== "object") {
      fail(`Migration ${entry.tag} has no explicit approval entry.`);
    }
    if (approval.sha256 !== hash) {
      fail(`Migration ${entry.tag} checksum does not match the approval manifest.`);
    }
    const journalAliases = normalizeJournalAliases(approval.journalSha256Aliases);
    const legacy = approval.legacyBaseline === true;
    if (legacy && !LEGACY_BASELINE_TAGS.has(entry.tag)) {
      fail(`Migration ${entry.tag} cannot claim legacy baseline approval.`);
    }
    if (!legacy && !raw.includes(REVIEW_MARKER)) {
      fail(
        `Migration ${entry.tag} needs ${REVIEW_MARKER} or an approved legacy baseline entry.`,
      );
    }

    const sql = stripSqlComments(raw);
    for (const [pattern, label] of FORBIDDEN_SQL) {
      if (pattern.test(sql)) {
        fail(`Migration ${entry.tag} violates static policy: ${label}.`);
      }
    }

    return { tag: entry.tag, when: entry.when, hash, journalAliases, legacy, raw };
  });

  for (const tag of Object.keys(approvals.migrations)) {
    if (!tags.has(tag)) {
      fail(`Approval manifest lists an unknown migration: ${tag}.`);
    }
  }

  return catalog;
}

function certificateOf(catalog) {
  return catalog.map((entry) => ({
    tag: entry.tag,
    when: entry.when,
    sha256: entry.hash,
    journalSha256Aliases: entry.journalAliases,
    legacyBaseline: entry.legacy,
  }));
}

async function identityOf(sql) {
  const [row] = await sql`
    select current_database() as database,
           session_user::text as session_user,
           current_user::text as current_user,
           pg_backend_pid() as backend_pid,
           current_setting('is_superuser') as is_superuser
  `;
  return {
    database: row.database,
    sessionUser: row.session_user,
    currentUser: row.current_user,
    backendPid: Number(row.backend_pid),
    isSuperuser: row.is_superuser,
  };
}

function assertIdentity(identity, expectedCurrent, expectedPid) {
  const expectedDatabase = process.env.MIGRATION_EXPECTED_DATABASE;
  if (expectedDatabase && identity.database !== expectedDatabase) {
    fail(`Unexpected database "${identity.database}".`);
  }
  if (identity.sessionUser !== MIGRATION_ROLE) {
    fail(
      `Migration connection must authenticate directly as ${MIGRATION_ROLE}; session_user is ${identity.sessionUser}. Authenticator, pooled, and application identities are not accepted.`,
    );
  }
  if (identity.currentUser !== expectedCurrent) {
    fail(`current_user is ${identity.currentUser}; expected ${expectedCurrent}.`);
  }
  if (identity.isSuperuser !== "off") {
    fail("Migration connection must not be superuser.");
  }
  if (expectedPid !== undefined && identity.backendPid !== expectedPid) {
    fail(`Physical backend changed: ${expectedPid} -> ${identity.backendPid}.`);
  }
}

async function assertAdvisoryLockHeld(sql) {
  const [lockState] = await sql`
    select count(*)::int as count
    from pg_locks
    where locktype = 'advisory'
      and pid = pg_backend_pid()
      and granted
      and ((classid::bigint << 32) | objid::bigint) = ${ADVISORY_LOCK_KEY}
  `;
  if (Number(lockState?.count ?? 0) !== 1) {
    fail("Migration advisory lock is not held.");
  }
}

async function assertSessionContinuity(sql, expectedBackendPid) {
  const probeKey = randomInt(1, 2_147_483_647);
  let locked = false;
  try {
    const [before] = await sql`
      select pg_try_advisory_lock(${probeKey}) as locked,
             pg_backend_pid() as backend_pid
    `;
    locked = Boolean(before?.locked);
    if (!locked) {
      fail("Could not acquire the migration session-continuity probe lock.");
    }
    await sql`select set_config('dhoip.migration_session_probe', 'stage18', false)`;
    await sql.begin(async (tx) => {
      await tx`select 1`;
    });
    const [after] = await sql`
      select pg_backend_pid() as backend_pid,
             current_setting('dhoip.migration_session_probe', true) as marker,
             (
               select count(*)::int
               from pg_locks
               where locktype = 'advisory'
                 and pid = pg_backend_pid()
                 and granted
                 and ((classid::bigint << 32) | objid::bigint) = ${probeKey}
             ) as lock_count
    `;
    if (
      Number(before.backend_pid) !== expectedBackendPid ||
      Number(after.backend_pid) !== expectedBackendPid ||
      after.marker !== "stage18" ||
      Number(after.lock_count) !== 1
    ) {
      fail(
        "Migration connection lost its backend, session setting, or advisory lock across a transaction. Use a direct PostgreSQL or session-mode connection; transaction-mode pooling is not accepted.",
      );
    }
  } finally {
    if (locked) {
      await sql`select pg_advisory_unlock(${probeKey})`.catch(() => {});
    }
    await sql`select set_config('dhoip.migration_session_probe', '', false)`.catch(
      () => {},
    );
  }
}

async function rolePreflight(sql, backendPid) {
  const [migrator] = await sql`
    select rolcanlogin, rolinherit, rolbypassrls, rolsuper,
           rolcreatedb, rolcreaterole, rolreplication
    from pg_roles where rolname = ${MIGRATION_ROLE}
  `;
  if (!migrator) fail(`${MIGRATION_ROLE} is missing.`);
  if (
    !migrator.rolcanlogin ||
    migrator.rolinherit ||
    migrator.rolbypassrls ||
    migrator.rolsuper ||
    migrator.rolcreatedb ||
    migrator.rolcreaterole ||
    migrator.rolreplication
  ) {
    fail(`${MIGRATION_ROLE} has unexpected role attributes.`);
  }

  const memberships = await sql`
    select member.rolname as member, granted.rolname as granted_role,
           grantor.rolname as grantor, m.admin_option, m.inherit_option,
           m.set_option
    from pg_auth_members m
    join pg_roles member on member.oid = m.member
    join pg_roles granted on granted.oid = m.roleid
    join pg_roles grantor on grantor.oid = m.grantor
    where member.rolname = ${MIGRATION_ROLE}
  `;
  if (memberships.length !== 1) {
    fail(`Expected exactly one ${MIGRATION_ROLE} membership; found ${memberships.length}.`);
  }
  if (!isApprovedAppOwnerMembership(memberships[0])) {
    fail(
      `Migration membership must be ${OWNER_ROLE} with admin=false, inherit=false, set=true and an approved grantor.`,
    );
  }

  const [owner] = await sql`
    select rolcanlogin, rolinherit, rolbypassrls, rolsuper,
           rolcreatedb, rolcreaterole, rolreplication
    from pg_roles where rolname = ${OWNER_ROLE}
  `;
  if (!owner) fail(`${OWNER_ROLE} is missing.`);
  if (
    owner.rolcanlogin ||
    owner.rolinherit ||
    owner.rolbypassrls ||
    owner.rolsuper ||
    owner.rolcreatedb ||
    owner.rolcreaterole ||
    owner.rolreplication
  ) {
    fail(`${OWNER_ROLE} has unexpected role attributes.`);
  }

  const ownerMembers = await sql`
    select member.rolname as member, granted.rolname as granted_role,
           grantor.rolname as grantor, m.admin_option, m.inherit_option,
           m.set_option
    from pg_auth_members m
    join pg_roles member on member.oid = m.member
    join pg_roles granted on granted.oid = m.roleid
    join pg_roles grantor on grantor.oid = m.grantor
    where granted.rolname = ${OWNER_ROLE}
    order by member.rolname, grantor.rolname
  `;

  const incomingMigratorMembers = await sql`
    select member.rolname as member, granted.rolname as granted_role,
           grantor.rolname as grantor, m.admin_option, m.inherit_option,
           m.set_option
    from pg_auth_members m
    join pg_roles member on member.oid = m.member
    join pg_roles granted on granted.oid = m.roleid
    join pg_roles grantor on grantor.oid = m.grantor
    where granted.rolname = ${MIGRATION_ROLE}
    order by member.rolname, grantor.rolname
  `;

  const ownerUpwardMemberships = await sql`
    select granted.rolname as granted_role
    from pg_auth_members m
    join pg_roles granted on granted.oid = m.roleid
    join pg_roles member on member.oid = m.member
    where member.rolname = ${OWNER_ROLE}
    order by granted.rolname
  `;

  let graph;
  try {
    graph = validateOwnerGraph({
      ownerMembers,
      incomingMigratorMembers,
      ownerUpwardMemberships,
    });
  } catch (error) {
    if (error?.name === "OwnerGraphError") {
      fail(error.message);
    }
    throw error;
  }

  const [effective] = await sql`
    select pg_has_role(${MIGRATION_ROLE}, ${OWNER_ROLE}, 'set') as can_set,
           pg_has_role(${MIGRATION_ROLE}, ${OWNER_ROLE}, 'usage') as can_use
  `;
  if (!effective?.can_set || effective.can_use) {
    fail(
      `${MIGRATION_ROLE} must be able to SET ROLE ${OWNER_ROLE} without inheriting its privileges.`,
    );
  }

  const [platform] = await sql`
    select rolsuper from pg_roles where rolname = ${PLATFORM_ADMIN_ROLE}
  `;
  if (platform && !platform.rolsuper) {
    const [platformEffective] = await sql`
      select pg_has_role(${PLATFORM_ADMIN_ROLE}, ${OWNER_ROLE}, 'set') as can_set,
             pg_has_role(${PLATFORM_ADMIN_ROLE}, ${OWNER_ROLE}, 'usage') as can_use
    `;
    if (platformEffective?.can_set || platformEffective?.can_use) {
      fail(
        `${PLATFORM_ADMIN_ROLE} must not inherit or SET ROLE ${OWNER_ROLE}; the bootstrap membership must remain ADMIN-only.`,
      );
    }
  }

  assertIdentity(await identityOf(sql), MIGRATION_ROLE, backendPid);
  return graph;
}

async function provisioningRolePreflight(sql) {
  const roles = await sql`
    select rolname, rolcanlogin, rolinherit, rolbypassrls, rolsuper,
           rolcreatedb, rolcreaterole, rolreplication
    from pg_roles
    where rolname in ('dhoip_provisioning_issuer', 'dhoip_provisioner')
    order by rolname
  `;
  const memberships = await sql`
    select member.rolname as member, granted.rolname as granted_role,
           grantor.rolname as grantor, m.admin_option, m.inherit_option,
           m.set_option
    from pg_auth_members m
    join pg_roles member on member.oid = m.member
    join pg_roles granted on granted.oid = m.roleid
    join pg_roles grantor on grantor.oid = m.grantor
    where member.rolname in ('dhoip_provisioning_issuer', 'dhoip_provisioner')
       or granted.rolname in ('dhoip_provisioning_issuer', 'dhoip_provisioner')
    order by granted.rolname, member.rolname, grantor.rolname
  `;
  if (roles.length !== 2) {
    fail("Both provisioning roles must exist before migration 0005.");
  }
  for (const role of roles) {
    if (
      !role.rolcanlogin ||
      role.rolinherit ||
      role.rolbypassrls ||
      role.rolsuper ||
      role.rolcreatedb ||
      role.rolcreaterole ||
      role.rolreplication
    ) {
      fail(`${role.rolname} has unexpected role attributes.`);
    }
    if (memberships.some((row) => row.member === role.rolname)) {
      fail(`${role.rolname} must not have outgoing memberships.`);
    }
    const incoming = memberships.filter(
      (row) => row.granted_role === role.rolname,
    );
    const exact = incoming.filter((row) =>
      isExactPlatformBootstrapMembership(row, role.rolname),
    );
    if (incoming.length !== exact.length || exact.length > 1) {
      fail(`${role.rolname} has unexpected incoming memberships.`);
    }
  }
}

function ownerGraphLabel(graph) {
  return graph?.platformOwner || graph?.platformMigrator
    ? "application_plus_exact_supabase_bootstrap"
    : "application_only";
}

async function withOwnerRead(sql, operation) {
  await sql.unsafe(`set role ${OWNER_ROLE}`);
  try {
    return await operation();
  } finally {
    await sql.unsafe("reset role");
  }
}
async function schemaOwner(sql, name) {
  const [row] = await sql`
    select n.nspname, pg_get_userbyid(n.nspowner) as owner
    from pg_namespace n where n.nspname = ${name}
  `;
  return row ?? null;
}

async function tableInventory(sql) {
  const rows = await sql`
    select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'dhoip' and c.relkind in ('r', 'p')
    order by c.relname
  `;
  const names = rows.map((row) => row.relname);
  const classified = classifyDhoipTableNames(names);
  return { names, ...classified };
}

async function verifySecurityCatalogState(sql) {
  await provisioningRolePreflight(sql);

  const badTables = await sql`
    select c.relname, c.relrowsecurity, c.relforcerowsecurity
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'dhoip'
      and c.relkind in ('r', 'p')
      and c.relname <> 'hospital_id_sequences'
      and (not c.relrowsecurity or not c.relforcerowsecurity)
    order by c.relname
  `;
  if (badTables.length > 0) {
    fail(
      `RLS/FORCE RLS is missing on: ${badTables
        .map((row) => row.relname)
        .join(", ")}.`,
    );
  }

  const [trigger] = await sql`
    select count(*)::int as count
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'dhoip'
      and c.relname = 'role_permissions'
      and t.tgname = 'role_permissions_system_admin_separation'
      and t.tgenabled = 'O'
      and not t.tgisinternal
  `;
  if (Number(trigger?.count ?? 0) !== 1) {
    fail("The system-admin permission-separation trigger is missing.");
  }

  const [policies] = await sql`
    with expected(relname, polname) as (
      values
        ('patients', 'patients_require_active_department'),
        ('patient_audit_events', 'patient_audit_events_require_active_department'),
        ('patient_submission_idempotency', 'patient_submission_idempotency_require_active_department'),
        ('encounters', 'encounters_require_active_department'),
        ('consultations', 'consultations_require_active_department'),
        ('consultation_addenda', 'consultation_addenda_require_active_department'),
        ('clinical_audit_events', 'clinical_audit_events_require_active_department')
    )
    select count(*)::int as count
    from expected e
    join pg_class c on c.relname = e.relname
    join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'dhoip'
    join pg_policy p on p.polrelid = c.oid and p.polname = e.polname
    where not p.polpermissive
      and p.polroles = ARRAY[(select oid from pg_roles where rolname = 'authenticated')]
  `;
  if (Number(policies?.count ?? 0) !== 7) {
    fail("Expected seven restrictive authenticated active-department policies on their tables.");
  }

  const [functionSecurity] = await sql`
    select count(*)::int as count
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'dhoip'
      and p.proname in (
        'issue_system_admin_receipt',
        'provision_system_admin',
        'void_system_admin_receipt',
        'provisioning_receipt_status',
        'staff_write',
        'hmac_sha256',
        'pgp_encrypt',
        'pgp_decrypt',
        'ensure_signing_key',
        'verify_signed_payload',
        'employee_has_permission',
        'is_protected_employee',
        'employee_has_active_system_admin',
        'append_provisioning_audit',
        'expire_matching_receipts'
      )
      and (
        not p.prosecdef
        or p.proconfig is null
        or not (p.proconfig @> ARRAY['search_path=pg_catalog, dhoip, pg_temp'])
      )
  `;
  if (Number(functionSecurity?.count ?? 0) !== 0) {
    fail("A required provisioning/staff-write function lacks SECURITY DEFINER or pinned search_path.");
  }

  const [privileges] = await sql`
    select
      has_table_privilege('authenticated', 'dhoip.employees', 'INSERT') as authenticated_employee_insert,
      has_table_privilege('authenticated', 'dhoip.employees', 'UPDATE') as authenticated_employee_update,
      has_table_privilege('authenticated', 'dhoip.employee_roles', 'INSERT') as authenticated_role_insert,
      has_table_privilege('authenticated', 'dhoip.employee_roles', 'UPDATE') as authenticated_role_update,
      has_table_privilege('authenticated', 'dhoip.employee_departments', 'INSERT') as authenticated_department_insert,
      has_table_privilege('authenticated', 'dhoip.employee_departments', 'UPDATE') as authenticated_department_update,
      has_table_privilege('authenticated', 'dhoip.employee_audit_events', 'INSERT') as authenticated_audit_insert,
      has_table_privilege('dhoip_provisioning_issuer', 'dhoip.system_admin_provisioning_receipts', 'SELECT') as issuer_receipt_select,
      has_table_privilege('dhoip_provisioning_issuer', 'dhoip.provisioning_audit_events', 'SELECT') as issuer_audit_select,
      has_table_privilege('dhoip_provisioner', 'dhoip.system_admin_provisioning_receipts', 'SELECT') as provisioner_receipt_select,
      has_table_privilege('dhoip_provisioner', 'dhoip.provisioning_audit_events', 'SELECT') as provisioner_audit_select
  `;
  if (
    privileges.authenticated_employee_insert ||
    privileges.authenticated_employee_update ||
    privileges.authenticated_role_insert ||
    privileges.authenticated_role_update ||
    privileges.authenticated_department_insert ||
    privileges.authenticated_department_update ||
    privileges.authenticated_audit_insert ||
    privileges.issuer_receipt_select ||
    privileges.issuer_audit_select ||
    privileges.provisioner_receipt_select ||
    privileges.provisioner_audit_select
  ) {
    fail("A protected table privilege is broader than the approved security matrix.");
  }
}

async function verifyLegacyTables(sql, expectedLegacy) {
  for (const name of expectedLegacy) {
    const [table] = await sql`
      select c.relname, pg_get_userbyid(c.relowner) as owner,
             c.relrowsecurity, c.relforcerowsecurity
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'dhoip' and c.relname = ${name}
    `;
    if (!table) fail(`Approved legacy table ${name} is missing after migration.`);
    if (table.owner !== OWNER_ROLE) {
      fail(`Approved legacy table ${name} is owned by ${table.owner}; expected ${OWNER_ROLE}.`);
    }
    if (!table.relrowsecurity || !table.relforcerowsecurity) {
      fail(`Approved legacy table ${name} lost RLS/FORCE RLS.`);
    }
  }
}

async function journalState(sql) {
  const [table] = await sql`
    select c.oid, pg_get_userbyid(c.relowner) as owner
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = ${JOURNAL_SCHEMA} and c.relname = ${JOURNAL_TABLE}
  `;
  if (!table) return { exists: false, rows: [] };
  if (table.owner !== OWNER_ROLE) {
    fail(`Migration journal is owned by ${table.owner}; expected ${OWNER_ROLE}.`);
  }
  const rows = await sql`
    select id, hash, created_at
    from drizzle.__drizzle_migrations
    order by id
  `;
  return { exists: true, rows };
}

function verifyJournalPrefix(rows, catalog) {
  if (rows.length > catalog.length) {
    fail(
      `Migration journal has ${rows.length} rows but only ${catalog.length} migration(s) are known.`,
    );
  }
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const expected = catalog[index];
    if (!journalHashAccepted(expected.hash, expected.journalAliases, row.hash)) {
      fail(`Migration journal checksum mismatch at ${expected.tag}.`);
    }
    if (Number(row.created_at) !== expected.when) {
      fail(`Migration journal timestamp mismatch at ${expected.tag}.`);
    }
  }
}

async function verifyFinalState(sql, catalog, expectedLegacy) {
  const requireFunctionMatrix = catalog.some(
    (entry) =>
      entry.tag.startsWith("0005_") ||
      entry.tag.startsWith("0006_") ||
      entry.tag.startsWith("0007_"),
  );
  const journal = await journalState(sql);
  if (!journal.exists) fail("Migration journal is missing after apply.");
  verifyJournalPrefix(journal.rows, catalog);
  if (journal.rows.length !== catalog.length) {
    fail(
      `Only ${journal.rows.length}/${catalog.length} migrations are journaled after apply.`,
    );
  }

  const schemas = await Promise.all([
    schemaOwner(sql, "dhoip"),
    schemaOwner(sql, "drizzle"),
  ]);
  if (!schemas[0] || schemas[0].owner !== OWNER_ROLE) {
    fail("dhoip schema is missing or not owned by dhoip_owner.");
  }
  if (!schemas[1] || schemas[1].owner !== OWNER_ROLE) {
    fail("drizzle schema is missing or not owned by dhoip_owner.");
  }

  const [badObjects] = await sql`
    select count(*)::int as count
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('dhoip', 'drizzle')
      and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S', 'i')
      and pg_get_userbyid(c.relowner) <> ${OWNER_ROLE}
  `;
  if (Number(badObjects?.count ?? 0) !== 0) {
    fail("Unexpected non-owner objects exist after migration.");
  }

  const [badFunctions] = await sql`
    select count(*)::int as count
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('dhoip', 'drizzle')
      and pg_get_userbyid(p.proowner) <> ${OWNER_ROLE}
  `;
  if (Number(badFunctions?.count ?? 0) !== 0) {
    fail("Unexpected non-owner functions exist after migration.");
  }

  const functionAcl = await auditFunctionAcl(sql, { requireFunctionMatrix });
  if (!functionAcl.ok) fail(functionAcl.failures.join(" "));

  const [badTypes] = await sql`
    select count(*)::int as count
    from pg_type t join pg_namespace n on n.oid = t.typnamespace
    where n.nspname in ('dhoip', 'drizzle')
      and pg_get_userbyid(t.typowner) <> ${OWNER_ROLE}
  `;
  if (Number(badTypes?.count ?? 0) !== 0) {
    fail("Unexpected non-owner types exist after migration.");
  }

  const inventory = await tableInventory(sql);
  if (inventory.application.length === 0) {
    fail("No application tables exist after migration.");
  }
  await verifyLegacyTables(sql, expectedLegacy);
  if (requireFunctionMatrix) {
    await verifySecurityCatalogState(sql);
  }
  return {
    tables: inventory.application.length,
    legacy: inventory.legacy.length,
    journalRows: journal.rows.length,
  };
}

function migrationStatements(raw) {
  return raw
    .split("--> statement-breakpoint")
    .map((statement) => statement.replace(/^\uFEFF/, ""))
    .filter((statement) => statement.trim().length > 0);
}

function timeoutValue(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (!/^[1-9][0-9]*(ms|s|min)$/.test(value)) {
    fail(`${name} must be a positive PostgreSQL timeout such as 10s or 300s.`);
  }
  return value;
}

function lockDeadlineMs() {
  const value = Number(process.env.MIGRATION_LOCK_DEADLINE_MS ?? "30000");
  if (!Number.isSafeInteger(value) || value <= 0) {
    fail("MIGRATION_LOCK_DEADLINE_MS must be a positive integer.");
  }
  return value;
}

async function applyPending(
  sql,
  pending,
  expectedJournalRows,
  { catalog, expectedLegacy, backendPid },
) {
  return await sql.begin(async (tx) => {
    await tx`select set_config('lock_timeout', ${timeoutValue("MIGRATION_LOCK_TIMEOUT", "10s")}, true)`;
    await tx`select set_config('statement_timeout', ${timeoutValue("MIGRATION_STATEMENT_TIMEOUT", "300s")}, true)`;
    await tx.unsafe(`
      create table if not exists "drizzle"."__drizzle_migrations" (
        id serial primary key,
        hash text not null,
        created_at bigint
      )
    `);
    await tx.unsafe('lock table "drizzle"."__drizzle_migrations" in exclusive mode');
    const journal = await tx`
      select id, hash, created_at
      from "drizzle"."__drizzle_migrations"
      order by id
    `;
    if (journal.length !== expectedJournalRows.length) {
      fail("Migration journal changed after the locked snapshot.");
    }
    for (let index = 0; index < expectedJournalRows.length; index += 1) {
      if (
        journal[index].hash !== expectedJournalRows[index].hash ||
        Number(journal[index].created_at) !==
          Number(expectedJournalRows[index].created_at)
      ) {
        fail("Migration journal changed after the locked snapshot.");
      }
    }

    for (const migration of pending) {
      for (const statement of migrationStatements(migration.raw)) {
        await tx.unsafe(statement);
      }
      await tx`
        insert into "drizzle"."__drizzle_migrations" ("hash", "created_at")
        values (${migration.hash}, ${migration.when})
      `;
    }

    await assertIdentity(await identityOf(tx), OWNER_ROLE, backendPid);
    await assertAdvisoryLockHeld(tx);
    return await verifyFinalState(tx, catalog, expectedLegacy);
  });
}
async function withPinnedConnection(url, operation) {
  const client = postgres(url, {
    max: 1,
    prepare: false,
    connect_timeout: 10,
    idle_timeout: null,
    max_lifetime: null,
  });
  let reserved;
  try {
    reserved = await client.reserve();
    reserved.options = client.options;
    if (typeof reserved.begin !== "function") {
      reserved.begin = async (fn) => {
        await reserved.unsafe("begin");
        try {
          const result = await fn(reserved);
          await reserved.unsafe("commit");
          return result;
        } catch (error) {
          try {
            await reserved.unsafe("rollback");
          } catch {
            // The original failure is reported by the caller.
          }
          throw error;
        }
      };
    }
    return await operation(reserved);
  } finally {
    try {
      await reserved?.release();
    } finally {
      await client.end({ timeout: 5 });
    }
  }
}

async function run() {
  const mode = parseArgs(process.argv.slice(2));
  const migrationsFolder = path.resolve(
    process.env.MIGRATIONS_FOLDER ?? "drizzle",
  );
  const approvalFile = path.resolve(
    process.env.MIGRATION_APPROVAL_FILE ?? DEFAULT_APPROVAL_FILE,
  );
  const catalog = loadCatalog(migrationsFolder, approvalFile);

  if (mode === "--print-hashes") {
    process.stdout.write(`${JSON.stringify(certificateOf(catalog), null, 2)}
`);
    return;
  }

  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) {
    fail("MIGRATION_DATABASE_URL is required; application, pooler, and alternative database URLs are not migration fallbacks.");
  }
  if (process.env.DATABASE_URL && url === process.env.DATABASE_URL) {
    fail("MIGRATION_DATABASE_URL must differ from DATABASE_URL.");
  }
  try {
    assertSecureMigrationDatabaseUrl(url, "MIGRATION_DATABASE_URL");
  } catch (error) {
    fail(error.message);
  }
  if (!process.env.MIGRATION_EXPECTED_DATABASE) {
    fail("MIGRATION_EXPECTED_DATABASE is required for connected status and apply operations.");
  }

  await withPinnedConnection(url, async (sql) => {
    const initial = await identityOf(sql);
    assertIdentity(initial, MIGRATION_ROLE);
    const backendPid = initial.backendPid;
    let graph = await rolePreflight(sql, backendPid);
    await assertSessionContinuity(sql, backendPid);

    let roleSet = false;
    let locked = false;
    let committed = false;
    let preparationAttempted = false;
    let applyAttempted = false;
    let failure = null;
    let result = null;

    try {
      const deadlineMs = lockDeadlineMs();
      const lockDeadline = Date.now() + deadlineMs;
      while (!locked) {
        const [row] =
          await sql`select pg_try_advisory_lock(${ADVISORY_LOCK_KEY}) as locked`;
        locked = Boolean(row?.locked);
        if (!locked) {
          if (Date.now() >= lockDeadline) {
            fail(
              `Could not acquire the D-HOIP migration advisory lock within ${deadlineMs} ms.`,
            );
          }
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }

      graph = await rolePreflight(sql, backendPid);
      if (catalog.some((entry) => entry.tag.startsWith("0005_"))) {
        await provisioningRolePreflight(sql);
      }

      const snapshot = await withOwnerRead(sql, async () => ({
        before: await journalState(sql),
        dhoip: await schemaOwner(sql, "dhoip"),
        drizzleSchema: await schemaOwner(sql, "drizzle"),
        tablesBefore: await tableInventory(sql),
      }));
      const { before, dhoip, drizzleSchema, tablesBefore } = snapshot;
      verifyJournalPrefix(before.rows, catalog);

      if (!before.exists) {
        try {
          assertNoApplicationTablesBeforeJournal(tablesBefore.names);
        } catch (error) {
          fail(error.message);
        }
      }

      const pending = catalog.slice(before.rows.length);
      if (pending.length === 0 && before.exists) {
        try {
          result = await withOwnerRead(sql, () =>
            verifyFinalState(sql, catalog, tablesBefore.legacy),
          );
        } catch (error) {
          if (mode === "--status") {
            process.stdout.write(
              `database=${initial.database}; applied=${before.rows.length}; pending=0; application_tables=${tablesBefore.application.length}; legacy_tables=${tablesBefore.legacy.length}; owner_graph=${ownerGraphLabel(graph)}; verified=false; reason=${redact(error.message)}\n`,
            );
            process.exitCode = 1;
            return;
          }
          throw error;
        }

        if (mode === "--status") {
          process.stdout.write(
            `database=${initial.database}; applied=${before.rows.length}; pending=0; application_tables=${tablesBefore.application.length}; legacy_tables=${tablesBefore.legacy.length}; owner_graph=${ownerGraphLabel(graph)}; verified=true\n`,
          );
          return;
        }

        process.stdout.write(
          `migration ok; database=${initial.database}; applied=${result.journalRows}; pending=0; application_tables=${result.tables}; legacy_tables=${result.legacy}; owner_graph=${ownerGraphLabel(graph)}; verified=true\n`,
        );
        return;
      }

      if (mode === "--status") {
        process.stdout.write(
          `database=${initial.database}; applied=${before.rows.length}; pending=${pending.length}; application_tables=${tablesBefore.application.length}; legacy_tables=${tablesBefore.legacy.length}; owner_graph=${ownerGraphLabel(graph)}; verified=pending\n`,
        );
        for (const item of pending) {
          process.stdout.write(`pending ${item.tag}\n`);
        }
        return;
      }

      preparationAttempted = true;
      await sql.unsafe(`set role ${OWNER_ROLE}`);
      roleSet = true;
      assertIdentity(await identityOf(sql), OWNER_ROLE, backendPid);

      if (!dhoip) {
        try {
          await sql.unsafe(
            'create schema "dhoip" authorization dhoip_owner',
          );
        } catch (error) {
          fail(`Cannot create dhoip schema as dhoip_owner: ${error.message}`);
        }
      }
      if (!drizzleSchema) {
        try {
          await sql.unsafe(
            'create schema "drizzle" authorization dhoip_owner',
          );
        } catch (error) {
          fail(`Cannot create drizzle schema as dhoip_owner: ${error.message}`);
        }
      }

      const afterSchemas = await Promise.all([
        schemaOwner(sql, "dhoip"),
        schemaOwner(sql, "drizzle"),
      ]);
      if (
        !afterSchemas[0] ||
        afterSchemas[0].owner !== OWNER_ROLE ||
        !afterSchemas[1] ||
        afterSchemas[1].owner !== OWNER_ROLE
      ) {
        fail("Both schemas must exist and be owned by dhoip_owner before migration.");
      }

      applyAttempted = true;
      result = await applyPending(sql, pending, before.rows, {
        catalog,
        expectedLegacy: tablesBefore.legacy,
        backendPid,
      });
      committed = true;

      assertIdentity(await identityOf(sql), OWNER_ROLE, backendPid);
      await assertAdvisoryLockHeld(sql);

      await sql.unsafe("reset role");
      assertIdentity(await identityOf(sql), MIGRATION_ROLE, backendPid);
      roleSet = false;
      graph = await rolePreflight(sql, backendPid);
    } catch (error) {
      failure = error;
      try {
        const afterFailure = await withOwnerRead(sql, () => journalState(sql));
        const commitOutcomeUncertain =
          applyAttempted &&
          !committed &&
          afterFailure.rows.length === catalog.length;
        const phase = committed
          ? "post-commit observational reconciliation failed after successful migration commit; operator reconciliation required"
          : commitOutcomeUncertain
            ? "migration may have committed but the COMMIT acknowledgement was not confirmed; verify the journal before retry"
            : applyAttempted
              ? "migration transaction failed before commit; rollback requested; verify the journal before retry"
              : preparationAttempted
                ? "migration preparation failed before the apply transaction; schemas may remain, but no journal was advanced"
                : "existing migrated state failed verification; no migration was applied in this run";
        failure = new RunnerError(
          `${phase}; ${redact(error.message)}; journal_rows_after_failure=${afterFailure.rows.length}`,
        );
      } catch (journalError) {
        failure = new RunnerError(
          `migration failure phase could not be fully classified; ${redact(error.message)}; journal state could not be verified after failure: ${redact(journalError.message)}`,
        );
      }
    } finally {
      const cleanup = [];
      if (roleSet) {
        try {
          await sql.unsafe("reset role");
          const identity = await identityOf(sql);
          if (
            identity.currentUser !== MIGRATION_ROLE ||
            identity.sessionUser !== MIGRATION_ROLE ||
            identity.backendPid !== backendPid
          ) {
            cleanup.push("role reset/identity verification failed");
          }
        } catch (error) {
          cleanup.push(`reset role failed: ${redact(error.message)}`);
        }
      }
      if (locked) {
        try {
          const [row] =
            await sql`select pg_advisory_unlock(${ADVISORY_LOCK_KEY}) as unlocked`;
          if (!row?.unlocked) cleanup.push("advisory unlock returned false");
        } catch (error) {
          cleanup.push(`advisory unlock failed: ${redact(error.message)}`);
        }
      }
      if (cleanup.length > 0) {
        failure = failure
          ? new RunnerError(`${failure.message}; cleanup: ${cleanup.join("; ")}`)
          : new RunnerError(`cleanup: ${cleanup.join("; ")}`);
      }
    }

    if (failure) throw failure;
    process.stdout.write(
      `migration ok; database=${initial.database}; applied=${result.journalRows}; pending=0; application_tables=${result.tables}; legacy_tables=${result.legacy}; owner_graph=${ownerGraphLabel(graph)}; verified=true\n`,
    );
  });
}

run().catch((error) => {
  process.stderr.write(`migration failed: ${redact(error?.message ?? error)}\n`);
  process.exitCode = 1;
});
