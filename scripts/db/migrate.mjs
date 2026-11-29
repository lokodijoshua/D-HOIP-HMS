#!/usr/bin/env node

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import {
  assertNoApplicationTablesBeforeJournal,
  classifyDhoipTableNames,
  LEGACY_STAGE_B_TABLES,
} from "./migration-policy.mjs";

const ADVISORY_LOCK_KEY = 293270931792;
const MIGRATION_ROLE = "dhoip_migrator";
const OWNER_ROLE = "dhoip_owner";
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
  [/\bset\s+(role|session\s+authorization)\b/i, "SET ROLE/session authorization"],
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

function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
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
    const hash = sha256(raw);
    const approval = approvals.migrations[entry.tag];
    if (!approval || typeof approval !== "object") {
      fail(`Migration ${entry.tag} has no explicit approval entry.`);
    }
    if (approval.sha256 !== hash) {
      fail(`Migration ${entry.tag} checksum does not match the approval manifest.`);
    }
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

    return { tag: entry.tag, when: entry.when, hash, legacy, raw };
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
    fail(`session_user is ${identity.sessionUser}; expected ${MIGRATION_ROLE}.`);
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
    select granted.rolname as granted_role, m.admin_option, m.inherit_option, m.set_option
    from pg_auth_members m
    join pg_roles member on member.oid = m.member
    join pg_roles granted on granted.oid = m.roleid
    where member.rolname = ${MIGRATION_ROLE}
  `;
  if (memberships.length !== 1) {
    fail(`Expected exactly one ${MIGRATION_ROLE} membership; found ${memberships.length}.`);
  }
  const membership = memberships[0];
  if (
    membership.granted_role !== OWNER_ROLE ||
    membership.admin_option ||
    membership.inherit_option ||
    !membership.set_option
  ) {
    fail(
      `Migration membership must be ${OWNER_ROLE} with admin=false, inherit=false, set=true.`,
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
    owner.rolbypassrls ||
    owner.rolsuper ||
    owner.rolcreatedb ||
    owner.rolcreaterole ||
    owner.rolreplication
  ) {
    fail(`${OWNER_ROLE} has unexpected role attributes.`);
  }
  assertIdentity(await identityOf(sql), MIGRATION_ROLE, backendPid);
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
    if (row.hash !== expected.hash) {
      fail(`Migration journal checksum mismatch at ${expected.tag}.`);
    }
    if (Number(row.created_at) !== expected.when) {
      fail(`Migration journal timestamp mismatch at ${expected.tag}.`);
    }
  }
}

async function verifyFinalState(sql, catalog, expectedLegacy) {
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

async function applyPending(sql, pending) {
  await sql.begin(async (tx) => {
    await tx.unsafe(`
      create table if not exists "drizzle"."__drizzle_migrations" (
        id serial primary key,
        hash text not null,
        created_at bigint
      )
    `);

    for (const migration of pending) {
      for (const statement of migrationStatements(migration.raw)) {
        await tx.unsafe(statement);
      }
      await tx`
        insert into "drizzle"."__drizzle_migrations" ("hash", "created_at")
        values (${migration.hash}, ${migration.when})
      `;
    }
  });
}
async function withPinnedConnection(url, operation) {
  const client = postgres(url, {
    max: 1,
    prepare: false,
    connect_timeout: 10,
    idle_timeout: 20,
    max_lifetime: 300,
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
    fail("MIGRATION_DATABASE_URL is required; DATABASE_URL is not used.");
  }
  if (process.env.DATABASE_URL && url === process.env.DATABASE_URL) {
    fail("MIGRATION_DATABASE_URL must differ from DATABASE_URL.");
  }

  await withPinnedConnection(url, async (sql) => {
    const initial = await identityOf(sql);
    assertIdentity(initial, MIGRATION_ROLE);
    const backendPid = initial.backendPid;
    await rolePreflight(sql, backendPid);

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
    if (mode === "--status") {
      process.stdout.write(
        `database=${initial.database}; applied=${before.rows.length}; pending=${pending.length}; application_tables=${tablesBefore.application.length}; legacy_tables=${tablesBefore.legacy.length}\n`,
      );
      for (const item of pending) {
        process.stdout.write(`pending ${item.tag}\n`);
      }
      return;
    }
    if (pending.length === 0 && before.exists) {
      const finalState = await withOwnerRead(sql, () => verifyFinalState(sql, catalog, tablesBefore.legacy));
      process.stdout.write(
        `migration ok; database=${initial.database}; applied=${finalState.journalRows}; pending=0; application_tables=${finalState.tables}; legacy_tables=${finalState.legacy}\n`,
      );
      return;
    }
    let roleSet = false;
    let locked = false;
    let failure = null;
    let result = null;

    try {
      const [lock] = await sql`select pg_try_advisory_lock(${ADVISORY_LOCK_KEY}) as locked`;
      if (!lock.locked) {
        fail("Could not acquire the D-HOIP migration advisory lock.");
      }
      locked = true;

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

      await applyPending(sql, pending);

      assertIdentity(await identityOf(sql), OWNER_ROLE, backendPid);
      const [lockState] = await sql`
        select count(*)::int as count
        from pg_locks
        where locktype = 'advisory'
          and pid = pg_backend_pid()
          and granted
          and ((classid::bigint << 32) | objid::bigint) = ${ADVISORY_LOCK_KEY}
      `;
      if (Number(lockState?.count ?? 0) !== 1) {
        fail("Migration advisory lock is not held after apply.");
      }
      result = await verifyFinalState(sql, catalog, tablesBefore.legacy);
    } catch (error) {
      failure = error;
      try {
        const afterFailure = await withOwnerRead(sql, () => journalState(sql));
        failure = new RunnerError(
          `${redact(error.message)}; journal_rows_after_failure=${afterFailure.rows.length}`,
        );
      } catch (journalError) {
        failure = new RunnerError(
          `${redact(error.message)}; journal state could not be verified after failure: ${redact(journalError.message)}`,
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
      `migration ok; database=${initial.database}; applied=${result.journalRows}; pending=0; application_tables=${result.tables}; legacy_tables=${result.legacy}\n`,
    );
  });
}

run().catch((error) => {
  process.stderr.write(`migration failed: ${redact(error?.message ?? error)}\n`);
  process.exitCode = 1;
});
