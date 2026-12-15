import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import postgres from "postgres";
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

function urlForDatabase(baseUrl, database) {
  const url = new URL(baseUrl);
  url.pathname = `/${database}`;
  return url.toString();
}

function runRunner(env, mode = "--apply") {
  const child = spawn(process.execPath, ["scripts/db/migrate.mjs", mode], {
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

function writeCatalog(folder) {
  const migrationsFolder = path.join(folder, "drizzle");
  const metaFolder = path.join(migrationsFolder, "meta");
  const approvalFile = path.join(folder, "approved-migrations.json");
  fs.mkdirSync(metaFolder, { recursive: true });

  const migrations = [
    {
      tag: "0000_stage14_lock_probe",
      when: 1700000000000,
      sql: [
        "-- DHOIP-REVIEWED-MIGRATION",
        'create table "dhoip"."stage14_lock_probe" ("id" integer primary key);',
        "select pg_sleep(2);",
        "",
      ].join("\n"),
    },
    {
      tag: "0001_stage14_second_probe",
      when: 1700000000001,
      sql: [
        "-- DHOIP-REVIEWED-MIGRATION",
        'create table "dhoip"."stage14_second_probe" ("id" integer primary key);',
        "",
      ].join("\n"),
    },
  ];

  for (const migration of migrations) {
    fs.writeFileSync(
      path.join(migrationsFolder, `${migration.tag}.sql`),
      migration.sql,
      "utf8",
    );
  }

  fs.writeFileSync(
    path.join(metaFolder, "_journal.json"),
    JSON.stringify(
      {
        version: "7",
        dialect: "postgresql",
        entries: migrations.map((migration, idx) => ({
          idx,
          version: "7",
          when: migration.when,
          tag: migration.tag,
          breakpoints: true,
        })),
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
        migrations: Object.fromEntries(
          migrations.map((migration) => [
            migration.tag,
            { sha256: canonicalMigrationHash(migration.sql) },
          ]),
        ),
      },
      null,
      2,
    ),
    "utf8",
  );

  return { migrationsFolder, approvalFile };
}

test(
  "serializes two runners and prevents stale journal application",
  { skip: !live },
  async () => {
    const database = `dhoip_concurrency_${randomBytes(4).toString("hex")}`;
    const admin = postgres(adminUrl, { max: 1, prepare: false });
    const dbAdminUrl = urlForDatabase(adminUrl, database);
    const dbMigrationUrl = urlForDatabase(migrationUrl, database);
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "dhoip-concurrency-"));
    const { migrationsFolder, approvalFile } = writeCatalog(folder);

    try {
      await admin.unsafe(`create database "${database}"`);
      await admin.unsafe(
        `grant create on database "${database}" to dhoip_owner`,
      );

      const env = {
        ...process.env,
        MIGRATIONS_FOLDER: migrationsFolder,
        MIGRATION_APPROVAL_FILE: approvalFile,
        MIGRATION_DATABASE_URL: dbMigrationUrl,
        MIGRATION_EXPECTED_DATABASE: database,
        DATABASE_URL: "postgresql://invalid:invalid@127.0.0.1:1/invalid",
      };

      const first = runRunner(env);
      await new Promise((resolve) => setTimeout(resolve, 250));
      const second = runRunner(env);
      const [firstResult, secondResult] = await Promise.all([first, second]);
      const output = [firstResult, secondResult]
        .map((result) => `${result.stdout}\n${result.stderr}`)
        .join("\n");

      assert.equal(firstResult.status, 0, output);
      assert.equal(secondResult.status, 0, output);
      assert.match(output, /applied=2; pending=0/i);
      assert.doesNotMatch(output, /already exists/i);
      assert.doesNotMatch(output, /journal changed after/i);

      const dbAdmin = postgres(dbAdminUrl, { max: 1, prepare: false });
      try {
        const [journal] = await dbAdmin`
          select count(*)::int as count
          from drizzle.__drizzle_migrations
        `;
        assert.equal(journal.count, 2);
        const [tables] = await dbAdmin`
          select count(*)::int as count
          from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'dhoip' and c.relkind in ('r', 'p')
        `;
        assert.equal(tables.count, 2);
      } finally {
        await dbAdmin.end({ timeout: 5 });
      }
    } finally {
      await admin
        .unsafe(`drop database if exists "${database}" with (force)`)
        .catch(() => {});
      await admin.end({ timeout: 5 });
      fs.rmSync(folder, { recursive: true, force: true });
    }
  },
);

test(
  "fails closed when dhoip_owner has an unexpected member",
  { skip: !live },
  async () => {
    const database = `dhoip_owner_guard_${randomBytes(4).toString("hex")}`;
    const roleName = `dhoip_owner_extra_${randomBytes(4).toString("hex")}`;
    const admin = postgres(adminUrl, { max: 1, prepare: false });
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "dhoip-owner-guard-"));
    const { migrationsFolder, approvalFile } = writeCatalog(folder);

    try {
      await admin.unsafe(`create database "${database}"`);
      await admin.unsafe(`create role "${roleName}" nologin`);
      await admin.unsafe(`grant dhoip_owner to "${roleName}"`);

      const result = await runRunner(
        {
          ...process.env,
          MIGRATIONS_FOLDER: migrationsFolder,
          MIGRATION_APPROVAL_FILE: approvalFile,
          MIGRATION_DATABASE_URL: urlForDatabase(migrationUrl, database),
          MIGRATION_EXPECTED_DATABASE: database,
          DATABASE_URL: "postgresql://invalid:invalid@127.0.0.1:1/invalid",
        },
        "--status",
      );
      const output = `${result.stdout}\n${result.stderr}`;
      assert.equal(result.status, 1, output);
      assert.match(output, /unexpected memberships/i);
    } finally {
      await admin
        .unsafe(`drop database if exists "${database}" with (force)`)
        .catch(() => {});
      await admin
        .unsafe(`revoke dhoip_owner from "${roleName}"`)
        .catch(() => {});
      await admin.unsafe(`drop role if exists "${roleName}"`).catch(() => {});
      await admin.end({ timeout: 5 });
      fs.rmSync(folder, { recursive: true, force: true });
    }
  },
);

test(
  "fails closed when the advisory lock cannot be acquired",
  { skip: !live },
  async () => {
    const database = `dhoip_lock_guard_${randomBytes(4).toString("hex")}`;
    const admin = postgres(adminUrl, { max: 1, prepare: false });
    const dbAdmin = postgres(urlForDatabase(adminUrl, database), {
      max: 1,
      prepare: false,
    });
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "dhoip-lock-guard-"));
    const { migrationsFolder, approvalFile } = writeCatalog(folder);

    try {
      await admin.unsafe(`create database "${database}"`);
      await dbAdmin.unsafe(`select pg_advisory_lock(293270931792)`);

      const result = await runRunner(
        {
          ...process.env,
          MIGRATIONS_FOLDER: migrationsFolder,
          MIGRATION_APPROVAL_FILE: approvalFile,
          MIGRATION_DATABASE_URL: urlForDatabase(migrationUrl, database),
          MIGRATION_EXPECTED_DATABASE: database,
          MIGRATION_LOCK_DEADLINE_MS: "300",
          DATABASE_URL: "postgresql://invalid:invalid@127.0.0.1:1/invalid",
        },
        "--status",
      );
      const output = `${result.stdout}\n${result.stderr}`;
      assert.equal(result.status, 1, output);
      assert.match(output, /advisory lock within 300 ms/i);
    } finally {
      await dbAdmin
        .unsafe(`select pg_advisory_unlock(293270931792)`)
        .catch(() => {});
      await dbAdmin.end({ timeout: 5 });
      await admin
        .unsafe(`drop database if exists "${database}" with (force)`)
        .catch(() => {});
      await admin.end({ timeout: 5 });
      fs.rmSync(folder, { recursive: true, force: true });
    }
  },
);

test(
  "fails closed when dhoip_migrator has an incoming member",
  { skip: !live },
  async () => {
    const database = `dhoip_migrator_guard_${randomBytes(4).toString("hex")}`;
    const roleName = `dhoip_migrator_extra_${randomBytes(4).toString("hex")}`;
    const admin = postgres(adminUrl, { max: 1, prepare: false });
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "dhoip-migrator-guard-"));
    const { migrationsFolder, approvalFile } = writeCatalog(folder);

    try {
      await admin.unsafe(`create database "${database}"`);
      await admin.unsafe(`create role "${roleName}" nologin`);
      await admin.unsafe(`grant dhoip_migrator to "${roleName}"`);

      const result = await runRunner(
        {
          ...process.env,
          MIGRATIONS_FOLDER: migrationsFolder,
          MIGRATION_APPROVAL_FILE: approvalFile,
          MIGRATION_DATABASE_URL: urlForDatabase(migrationUrl, database),
          MIGRATION_EXPECTED_DATABASE: database,
          DATABASE_URL: "postgresql://invalid:invalid@127.0.0.1:1/invalid",
        },
        "--status",
      );
      const output = `${result.stdout}\n${result.stderr}`;
      assert.equal(result.status, 1, output);
      assert.match(output, /Unexpected members of dhoip_migrator/i);
    } finally {
      await admin
        .unsafe(`drop database if exists "${database}" with (force)`)
        .catch(() => {});
      await admin
        .unsafe(`revoke dhoip_migrator from "${roleName}"`)
        .catch(() => {});
      await admin.unsafe(`drop role if exists "${roleName}"`).catch(() => {});
      await admin.end({ timeout: 5 });
      fs.rmSync(folder, { recursive: true, force: true });
    }
  },
);

test(
  "fails closed when dhoip_owner has an upward membership",
  { skip: !live },
  async () => {
    const database = `dhoip_owner_upward_${randomBytes(4).toString("hex")}`;
    const roleName = `dhoip_owner_parent_${randomBytes(4).toString("hex")}`;
    const admin = postgres(adminUrl, { max: 1, prepare: false });
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "dhoip-owner-upward-"));
    const { migrationsFolder, approvalFile } = writeCatalog(folder);

    try {
      await admin.unsafe(`create database "${database}"`);
      await admin.unsafe(`create role "${roleName}" nologin`);
      await admin.unsafe(`grant "${roleName}" to dhoip_owner`);

      const result = await runRunner(
        {
          ...process.env,
          MIGRATIONS_FOLDER: migrationsFolder,
          MIGRATION_APPROVAL_FILE: approvalFile,
          MIGRATION_DATABASE_URL: urlForDatabase(migrationUrl, database),
          MIGRATION_EXPECTED_DATABASE: database,
          DATABASE_URL: "postgresql://invalid:invalid@127.0.0.1:1/invalid",
        },
        "--status",
      );
      const output = `${result.stdout}\n${result.stderr}`;
      assert.equal(result.status, 1, output);
      assert.match(output, /must not be a member of any role/i);
    } finally {
      await admin
        .unsafe(`drop database if exists "${database}" with (force)`)
        .catch(() => {});
      await admin
        .unsafe(`revoke "${roleName}" from dhoip_owner`)
        .catch(() => {});
      await admin.unsafe(`drop role if exists "${roleName}"`).catch(() => {});
      await admin.end({ timeout: 5 });
      fs.rmSync(folder, { recursive: true, force: true });
    }
  },
);
async function ensureLoginRole(admin, roleName, password) {
  const [existing] = await admin`
    select rolpassword from pg_authid where rolname = ${roleName}
  `;
  if (existing) {
    const originalPassword = existing.rolpassword;
    await admin.unsafe(
      `alter role "${roleName}" login password '${password.replaceAll("'", "''")}'`,
    );
    return { created: false, originalPassword };
  }
  await admin.unsafe(
    `create role "${roleName}" login password '${password.replaceAll("'", "''")}'`,
  );
  return { created: true, originalPassword: null };
}

function urlForRole(baseUrl, roleName, password, database) {
  const url = new URL(baseUrl);
  url.username = roleName;
  url.password = password;
  url.pathname = `/${database}`;
  return url.toString();
}

test(
  "rejects prohibited migration session identities",
  { skip: !live },
  async () => {
    const database = `dhoip_identity_${randomBytes(4).toString("hex")}`;
    const admin = postgres(adminUrl, { max: 1, prepare: false });
    const createdRoles = [];
    const restoreRoles = [];
    const passwordFor = () => randomBytes(18).toString("base64url");

    try {
      await admin.unsafe(`create database "${database}"`);

      const identities = [
        "authenticator",
        "dhoip_app",
        "postgres",
        `unexpected_${randomBytes(4).toString("hex")}`,
      ];

      const adminUrlObject = new URL(adminUrl);
      const adminUser = adminUrlObject.username;
      const adminPassword = decodeURIComponent(adminUrlObject.password);

      for (const roleName of identities) {
        const useAdminPassword =
          roleName === "postgres" && adminUser === "postgres";
        const password = useAdminPassword ? adminPassword : passwordFor();
        const roleState = useAdminPassword
          ? { created: false, originalPassword: undefined }
          : await ensureLoginRole(admin, roleName, password);
        if (roleState.created) {
          createdRoles.push(roleName);
        } else if (!useAdminPassword) {
          restoreRoles.push({
            roleName,
            originalPassword: roleState.originalPassword,
          });
        }

        const result = await runRunner({
          ...process.env,
          MIGRATION_DATABASE_URL: urlForRole(
            migrationUrl,
            roleName,
            password,
            database,
          ),
          MIGRATION_EXPECTED_DATABASE: database,
          DATABASE_URL: "postgresql://invalid:invalid@127.0.0.1:1/invalid",
        }, "--status");
        const output = `${result.stdout}\n${result.stderr}`;
        assert.equal(result.status, 1, `${roleName}: ${output}`);
        assert.match(
          output,
          /must authenticate directly as dhoip_migrator/i,
          `${roleName}: ${output}`,
        );
      }
    } finally {
      await admin
        .unsafe(`drop database if exists "${database}" with (force)`)
        .catch(() => {});
      for (const item of restoreRoles.reverse()) {
        const passwordClause =
          item.originalPassword === null
            ? "PASSWORD NULL"
            : `PASSWORD '${String(item.originalPassword).replaceAll("'", "''")}'`;
        await admin
          .unsafe(`alter role "${item.roleName}" ${passwordClause}`)
          .catch(() => {});
      }
      for (const roleName of createdRoles.reverse()) {
        await admin.unsafe(`drop role if exists "${roleName}"`).catch(() => {});
      }
      await admin.end({ timeout: 5 });
    }
  },
);
test(
  "rejects an unexpected incoming provisioning-role member before apply",
  { skip: !live },
  async () => {
    const roleName = `stage20_provisioning_member_${randomBytes(4).toString("hex")}`;
    const admin = postgres(adminUrl, { max: 1, prepare: false });
    const database = new URL(migrationUrl).pathname.replace(/^\//, "");
    try {
      await admin.unsafe(`create role "${roleName}" nologin`);
      await admin.unsafe(
        `grant dhoip_provisioning_issuer to "${roleName}" with admin false, inherit false, set true`,
      );
      const result = await runRunner({
        ...process.env,
        MIGRATION_DATABASE_URL: migrationUrl,
        MIGRATION_EXPECTED_DATABASE: database,
        DATABASE_URL: "postgresql://invalid:invalid@127.0.0.1:1/invalid",
      }, "--status");
      const output = `${result.stdout}\n${result.stderr}`;
      assert.equal(result.status, 1, output);
      assert.match(output, /unexpected incoming memberships/i);
    } finally {
      await admin
        .unsafe(`revoke dhoip_provisioning_issuer from "${roleName}"`)
        .catch(() => {});
      await admin.unsafe(`drop role if exists "${roleName}"`).catch(() => {});
      await admin.end({ timeout: 5 });
    }
  },
);

test(
  "rejects a mismatched expected database",
  { skip: !live },
  async () => {
    const database = `dhoip_expected_${randomBytes(4).toString("hex")}`;
    const admin = postgres(adminUrl, { max: 1, prepare: false });
    try {
      await admin.unsafe(`create database "${database}"`);
      const result = await runRunner({
        ...process.env,
        MIGRATION_DATABASE_URL: urlForDatabase(migrationUrl, database),
        MIGRATION_EXPECTED_DATABASE: "not-the-expected-database",
        DATABASE_URL: "postgresql://invalid:invalid@127.0.0.1:1/invalid",
      }, "--status");
      const output = `${result.stdout}\n${result.stderr}`;
      assert.equal(result.status, 1, output);
      assert.match(output, /Unexpected database/i);
    } finally {
      await admin
        .unsafe(`drop database if exists "${database}" with (force)`)
        .catch(() => {});
      await admin.end({ timeout: 5 });
    }
  },
);