import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";
import test from "node:test";
import { canonicalMigrationHash } from "./migration-integrity.mjs";

const adminUrl = process.env.TEST_DATABASE_ADMIN_URL;
const migrationUrl = process.env.TEST_MIGRATION_DATABASE_URL;

function isLoopbackUrl(value) {
  try {
    const host = new URL(value).hostname;
    return host === "127.0.0.1" || host === "localhost" || host === "[::1]";
  } catch {
    return false;
  }
}

const live =
  Boolean(adminUrl && migrationUrl) &&
  isLoopbackUrl(adminUrl) &&
  isLoopbackUrl(migrationUrl) &&
  adminUrl !== migrationUrl &&
  process.env.ALLOW_DESTRUCTIVE_DB_TESTS === "1" &&
  process.env.NODE_ENV !== "production";

const OWNER = "dhoip_owner";
const MIGRATOR = "dhoip_migrator";
const PLATFORM = "postgres";
const PLATFORM_GRANTOR = "supabase_admin";

function urlForDatabase(baseUrl, database) {
  const url = new URL(baseUrl);
  url.pathname = `/${database}`;
  return url.toString();
}

function writeCatalog(folder) {
  const migrationsFolder = path.join(folder, "drizzle");
  const metaFolder = path.join(migrationsFolder, "meta");
  const approvalFile = path.join(folder, "approved-migrations.json");
  fs.mkdirSync(metaFolder, { recursive: true });
  const sql = [
    "-- DHOIP-REVIEWED-MIGRATION",
    'create table "dhoip"."stage15_owner_probe" ("id" integer primary key);',
    "",
  ].join("\n");
  const tag = "0000_stage15_owner_probe";
  fs.writeFileSync(path.join(migrationsFolder, `${tag}.sql`), sql, "utf8");
  fs.writeFileSync(
    path.join(metaFolder, "_journal.json"),
    JSON.stringify(
      {
        version: "7",
        dialect: "postgresql",
        entries: [{ idx: 0, version: "7", when: 1700000000000, tag, breakpoints: true }],
      },
      null,
      2,
    ),
    "utf8",
  );
  fs.writeFileSync(
    approvalFile,
    JSON.stringify(
      {
        schemaVersion: 1,
        migrations: { [tag]: { sha256: canonicalMigrationHash(sql) } },
      },
      null,
      2,
    ),
    "utf8",
  );
  return { migrationsFolder, approvalFile };
}

function runStatus(env) {
  const child = spawn(process.execPath, ["scripts/db/migrate.mjs", "--status"], {
    cwd: path.resolve("."),
    env,
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => {
    stdout += chunk;
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  return new Promise((resolve) => {
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
}

async function setPlatformGrant(
  admin,
  grantedRole,
  { adminOption = true, inheritOption = false, setOption = false } = {},
) {
  await admin.unsafe(`set role ${PLATFORM_GRANTOR}`);
  try {
    await admin.unsafe(
      `grant ${grantedRole} to ${PLATFORM} with admin ${adminOption}, inherit ${inheritOption}, set ${setOption}`,
    );
  } finally {
    await admin.unsafe("reset role");
  }
}

async function ensureBaselineGraph(admin) {
  await setPlatformGrant(admin, OWNER);
  await setPlatformGrant(admin, MIGRATOR);

  const [appOwner] = await admin`
    select 1
    from pg_auth_members m
    join pg_roles member on member.oid = m.member
    join pg_roles granted on granted.oid = m.roleid
    where granted.rolname = ${OWNER}
      and member.rolname = ${MIGRATOR}
  `;
  if (!appOwner) {
    await admin.unsafe(`set role ${PLATFORM}`);
    try {
      await admin.unsafe(
        `grant ${OWNER} to ${MIGRATOR} with admin false, inherit false, set true`,
      );
    } finally {
      await admin.unsafe("reset role");
    }
  }
}
async function withDatabase(fn) {
  const database = `dhoip_owner_graph_${randomBytes(4).toString("hex")}`;
  const admin = postgres(adminUrl, { max: 1, prepare: false });
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "dhoip-owner-graph-"));
  const { migrationsFolder, approvalFile } = writeCatalog(folder);
  try {
    await admin.unsafe(`create database "${database}"`);
    await admin.unsafe(`grant create on database "${database}" to ${OWNER}`);
    await ensureBaselineGraph(admin);
    await fn({
      admin,
      database,
      env: {
        ...process.env,
        MIGRATIONS_FOLDER: migrationsFolder,
        MIGRATION_APPROVAL_FILE: approvalFile,
        MIGRATION_DATABASE_URL: urlForDatabase(migrationUrl, database),
        MIGRATION_EXPECTED_DATABASE: database,
        DATABASE_URL: "postgresql://invalid:invalid@127.0.0.1:1/invalid",
      },
    });
  } finally {
    await ensureBaselineGraph(admin).catch(() => {});
    await admin
      .unsafe(`drop database if exists "${database}" with (force)`)
      .catch(() => {});
    await admin.end({ timeout: 5 });
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

test(
  "accepts exact Supabase bootstrap memberships",
  { skip: !live },
  async () => {
    await withDatabase(async ({ admin, env }) => {
      await setPlatformGrant(admin, OWNER);
      await setPlatformGrant(admin, MIGRATOR);
      const result = await runStatus(env);
      const output = `${result.stdout}\n${result.stderr}`;
      assert.equal(result.status, 0, output);
      assert.match(output, /applied=0; pending=1/i);
      assert.match(output, /owner_graph=application_plus_exact_supabase_bootstrap/i);
    });
  },
);

const rejectedCases = [
  {
    name: "rejects bootstrap owner SET=true",
    role: OWNER,
    options: { setOption: true },
    message: /unexpected memberships/i,
  },
  {
    name: "rejects bootstrap owner INHERIT=true",
    role: OWNER,
    options: { inheritOption: true },
    message: /unexpected memberships/i,
  },
  {
    name: "rejects bootstrap owner ADMIN=false",
    role: OWNER,
    options: { adminOption: false },
    message: /unexpected memberships/i,
  },
  {
    name: "rejects bootstrap migrator SET=true",
    role: MIGRATOR,
    options: { setOption: true },
    message: /Unexpected members of/i,
  },
  {
    name: "rejects bootstrap migrator INHERIT=true",
    role: MIGRATOR,
    options: { inheritOption: true },
    message: /Unexpected members of/i,
  },
  {
    name: "rejects bootstrap migrator ADMIN=false",
    role: MIGRATOR,
    options: { adminOption: false },
    message: /Unexpected members of/i,
  },
];

for (const testCase of rejectedCases) {
  test(
    testCase.name,
    { skip: !live },
    async () => {
      await withDatabase(async ({ admin, env }) => {
        if (testCase.role === MIGRATOR) {
          await setPlatformGrant(admin, OWNER);
          await setPlatformGrant(admin, MIGRATOR, testCase.options);
        } else {
          await setPlatformGrant(admin, OWNER, testCase.options);
        }
        const result = await runStatus(env);
        const output = `${result.stdout}\n${result.stderr}`;
        assert.equal(result.status, 1, output);
        assert.match(output, testCase.message);
      });
    },
  );
}

test(
  "rejects an unexpected owner member",
  { skip: !live },
  async () => {
    await withDatabase(async ({ admin, env }) => {
      const role = `dhoip_owner_extra_${randomBytes(4).toString("hex")}`;
      try {
        await admin.unsafe(`create role ${role} nologin`);
        await admin.unsafe(`grant ${OWNER} to ${role}`);
        const result = await runStatus(env);
        const output = `${result.stdout}\n${result.stderr}`;
        assert.equal(result.status, 1, output);
        assert.match(output, /unexpected memberships/i);
      } finally {
        await admin.unsafe(`revoke ${OWNER} from ${role}`).catch(() => {});
        await admin.unsafe(`drop role if exists ${role}`).catch(() => {});
      }
    });
  },
);

test(
  "rejects an unexpected migrator member",
  { skip: !live },
  async () => {
    await withDatabase(async ({ admin, env }) => {
      const role = `dhoip_migrator_extra_${randomBytes(4).toString("hex")}`;
      try {
        await admin.unsafe(`create role ${role} nologin`);
        await admin.unsafe(`grant ${MIGRATOR} to ${role}`);
        const result = await runStatus(env);
        const output = `${result.stdout}\n${result.stderr}`;
        assert.equal(result.status, 1, output);
        assert.match(output, /Unexpected members of/i);
      } finally {
        await admin.unsafe(`revoke ${MIGRATOR} from ${role}`).catch(() => {});
        await admin.unsafe(`drop role if exists ${role}`).catch(() => {});
      }
    });
  },
);

test(
  "rejects a different custom role attempting to assume the owner",
  { skip: !live },
  async () => {
    await withDatabase(async ({ admin, env }) => {
      const role = `dhoip_owner_impersonator_${randomBytes(4).toString("hex")}`;
      try {
        await admin.unsafe(`create role ${role} nologin`);
        await admin.unsafe(`grant ${OWNER} to ${role} with admin false, inherit false, set true`);
        const result = await runStatus(env);
        const output = `${result.stdout}\n${result.stderr}`;
        assert.equal(result.status, 1, output);
        assert.match(output, /unexpected memberships/i);
      } finally {
        await admin.unsafe(`revoke ${OWNER} from ${role}`).catch(() => {});
        await admin.unsafe(`drop role if exists ${role}`).catch(() => {});
      }
    });
  },
);
