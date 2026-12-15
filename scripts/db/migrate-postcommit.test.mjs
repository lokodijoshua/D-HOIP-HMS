import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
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

test(
  "rolls back all migration DDL and journal rows when final ACL verification fails",
  { skip: !live },
  async () => {
    const database = `dhoip_rollback_${randomBytes(4).toString("hex")}`;
    const admin = postgres(adminUrl, { max: 1, prepare: false });
    const dbAdminUrl = urlForDatabase(adminUrl, database);
    const dbMigrationUrl = urlForDatabase(migrationUrl, database);
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "dhoip-postcommit-"));
    const migrationsFolder = path.join(folder, "drizzle");
    const metaFolder = path.join(migrationsFolder, "meta");
    const approvalFile = path.join(folder, "approved-migrations.json");
    fs.mkdirSync(metaFolder, { recursive: true });

    try {
      await admin.unsafe(`create database "${database}"`);
      await admin.unsafe(
        `grant create on database "${database}" to dhoip_owner`,
      );

      const sql = [
        "-- DHOIP-REVIEWED-MIGRATION",
        `CREATE TABLE "dhoip"."stage20_acl_probe_table" ("id" integer primary key);`,
        "--> statement-breakpoint",
        `CREATE FUNCTION dhoip.stage20_acl_probe() RETURNS integer LANGUAGE sql AS 'select 1';`,
        "",
      ].join("\n");
      fs.writeFileSync(
        path.join(migrationsFolder, "9999_postcommit_probe.sql"),
        sql,
        "utf8",
      );
      fs.writeFileSync(
        path.join(metaFolder, "_journal.json"),
        JSON.stringify(
          {
            version: "7",
            dialect: "postgresql",
            entries: [
              {
                idx: 0,
                version: "7",
                when: 9999999999999,
                tag: "9999_postcommit_probe",
                breakpoints: true,
              },
            ],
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
            migrations: {
              "9999_postcommit_probe": {
                sha256: canonicalMigrationHash(sql),
              },
            },
          },
          null,
          2,
        ),
        "utf8",
      );

      const result = spawnSync(
        process.execPath,
        ["scripts/db/migrate.mjs", "--apply"],
        {
          cwd: path.resolve("."),
          env: {
            ...process.env,
            MIGRATIONS_FOLDER: migrationsFolder,
            MIGRATION_APPROVAL_FILE: approvalFile,
            MIGRATION_DATABASE_URL: dbMigrationUrl,
            MIGRATION_EXPECTED_DATABASE: database,
            DATABASE_URL: "postgresql://invalid:invalid@127.0.0.1:1/invalid",
          },
          encoding: "utf8",
        },
      );
      const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
      assert.equal(result.status, 1);
      assert.match(
        output,
        /migration transaction failed before commit; rollback requested/i,
      );
      assert.match(output, /Public EXECUTE is effective/i);
      assert.doesNotMatch(output, /post-commit observational/i);

      const dbAdmin = postgres(dbAdminUrl, { max: 1, prepare: false });
      try {
        const [journal] = await dbAdmin`
          select to_regclass('drizzle.__drizzle_migrations') is null as missing
        `;
        assert.equal(journal.missing, true);
        const [tables] = await dbAdmin`
          select count(*)::int as count
          from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'dhoip' and c.relkind in ('r', 'p')
        `;
        assert.equal(tables.count, 0);
        const [functions] = await dbAdmin`
          select count(*)::int as count
          from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'dhoip' and p.proname = 'stage20_acl_probe'
        `;
        assert.equal(functions.count, 0);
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
