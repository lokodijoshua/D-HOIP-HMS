import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
import test from "node:test";
import postgres from "postgres";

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

function runRunner(env, mode) {
  return spawnSync(
    process.execPath,
    ["scripts/db/migrate.mjs", mode],
    {
      cwd: path.resolve("."),
      env,
      encoding: "utf8",
      timeout: 120_000,
    },
  );
}

test(
  "applies the real 0000-0007 catalog, proves crypto, and fails status on unsafe ACL",
  { skip: !live },
  async () => {
    const database = `dhoip_real_catalog_${randomBytes(4).toString("hex")}`;
    const admin = postgres(adminUrl, { max: 1, prepare: false });
    const dbAdminUrl = urlForDatabase(adminUrl, database);
    const dbMigrationUrl = urlForDatabase(migrationUrl, database);

    try {
      await admin.unsafe(`create database "${database}"`);
      const dbAdmin = postgres(dbAdminUrl, { max: 1, prepare: false });
      try {
        await dbAdmin.unsafe("create schema extensions");
        await dbAdmin.unsafe("create extension pgcrypto with schema extensions");
        await dbAdmin.unsafe("grant usage on schema extensions to dhoip_owner");
        await dbAdmin.unsafe(
          "grant execute on function extensions.hmac(bytea,bytea,text) to dhoip_owner",
        );
        await dbAdmin.unsafe(
          "grant execute on function extensions.pgp_sym_encrypt(text,text) to dhoip_owner",
        );
        await dbAdmin.unsafe(
          "grant execute on function extensions.pgp_sym_decrypt(bytea,text) to dhoip_owner",
        );
        await dbAdmin.unsafe(`grant create on database "${database}" to dhoip_owner`);
      } finally {
        await dbAdmin.end({ timeout: 5 });
      }

      const env = {
        ...process.env,
        MIGRATION_DATABASE_URL: dbMigrationUrl,
        MIGRATION_EXPECTED_DATABASE: database,
        DATABASE_URL: "postgresql://invalid:invalid@127.0.0.1:1/invalid",
      };
      const apply = runRunner(env, "--apply");
      const applyOutput = `${apply.stdout ?? ""}\n${apply.stderr ?? ""}`;
      assert.equal(apply.status, 0, applyOutput);
      assert.match(applyOutput, /applied=8; pending=0/i);
      assert.match(applyOutput, /verified=true/i);

      const verify = postgres(dbAdminUrl, { max: 1, prepare: false });
      try {
        const [journal] = await verify`
          select count(*)::int as count
          from drizzle.__drizzle_migrations
        `;
        assert.equal(journal.count, 8);

        const [acl] = await verify`
          select count(*)::int as public_function_execute
          from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
          cross join lateral aclexplode(
            coalesce(p.proacl, acldefault('f', p.proowner))
          ) a
          where n.nspname = 'dhoip'
            and a.grantee = 0
            and a.privilege_type = 'EXECUTE'
        `;
        assert.equal(acl.public_function_execute, 0);

        const [defaults] = await verify`
          select count(*)::int as public_default_execute
          from pg_roles r
          cross join lateral aclexplode(
            coalesce(
              (
                select d.defaclacl
                from pg_default_acl d
                where d.defaclrole = r.oid
                  and d.defaclobjtype = 'f'
                  and d.defaclnamespace = 0
              ),
              acldefault('f', r.oid)
            )
          ) a
          where r.rolname = 'dhoip_owner'
            and a.grantee = 0
            and a.privilege_type = 'EXECUTE'
        `;
        assert.equal(defaults.public_default_execute, 0);

        const [crypto] = await verify.begin(async (tx) => {
          await tx.unsafe("set role dhoip_owner");
          const [row] = await tx`
            select
              length(dhoip.hmac_sha256(
                convert_to('stage20-hmac', 'UTF8'),
                repeat('a', 64)
              ))::int as hmac_bytes,
              dhoip.pgp_decrypt(
                dhoip.pgp_encrypt('stage20-pgp', repeat('b', 64)),
                repeat('b', 64)
              ) = 'stage20-pgp' as pgp_round_trip
          `;
          await tx.unsafe("reset role");
          return [row];
        });
        assert.equal(crypto.hmac_bytes, 32);
        assert.equal(crypto.pgp_round_trip, true);

        await verify.unsafe("set role dhoip_owner");
        let triggerError;
        try {
          await verify`
            insert into dhoip.role_permissions (role_id, permission_key)
            values (gen_random_uuid(), 'patient.read')
          `;
        } catch (error) {
          triggerError = error;
        } finally {
          await verify.unsafe("reset role");
        }
        assert.equal(triggerError?.code, "42501");
      } finally {
        await verify.end({ timeout: 5 });
      }

      const status = runRunner(env, "--status");
      const statusOutput = `${status.stdout ?? ""}\n${status.stderr ?? ""}`;
      assert.equal(status.status, 0, statusOutput);
      assert.match(statusOutput, /verified=true/i);

      const defaultAdmin = postgres(dbAdminUrl, { max: 1, prepare: false });
      try {
        await defaultAdmin.unsafe(
          "alter default privileges for role dhoip_owner grant execute on functions to public",
        );
        const globalUnsafe = runRunner(env, "--status");
        const globalOutput = `${globalUnsafe.stdout ?? ""}\n${globalUnsafe.stderr ?? ""}`;
        assert.equal(globalUnsafe.status, 1, globalOutput);
        assert.match(globalOutput, /verified=false/i);
        await defaultAdmin.unsafe(
          "alter default privileges for role dhoip_owner revoke execute on functions from public",
        );

        await defaultAdmin.unsafe(
          "alter default privileges for role dhoip_owner in schema dhoip grant execute on functions to public",
        );
        const schemaUnsafe = runRunner(env, "--status");
        const schemaOutput = `${schemaUnsafe.stdout ?? ""}\n${schemaUnsafe.stderr ?? ""}`;
        assert.equal(schemaUnsafe.status, 1, schemaOutput);
        assert.match(schemaOutput, /verified=false/i);
        await defaultAdmin.unsafe(
          "alter default privileges for role dhoip_owner in schema dhoip revoke execute on functions from public",
        );
      } finally {
        await defaultAdmin.end({ timeout: 5 });
      }

      const unsafe = postgres(dbAdminUrl, { max: 1, prepare: false });
      try {
        await unsafe.unsafe(
          "grant execute on function dhoip.staff_write(text,text) to public",
        );
      } finally {
        await unsafe.end({ timeout: 5 });
      }

      const unsafeStatus = runRunner(env, "--status");
      const unsafeOutput = `${unsafeStatus.stdout ?? ""}\n${unsafeStatus.stderr ?? ""}`;
      assert.equal(unsafeStatus.status, 1, unsafeOutput);
      assert.match(unsafeOutput, /verified=false/i);

      const unsafeApply = runRunner(env, "--apply");
      const unsafeApplyOutput = `${unsafeApply.stdout ?? ""}\n${unsafeApply.stderr ?? ""}`;
      assert.equal(unsafeApply.status, 1, unsafeApplyOutput);
      assert.match(unsafeApplyOutput, /no migration was applied in this run/i);
      assert.doesNotMatch(unsafeApplyOutput, /migration may have committed/i);
    } finally {
      await admin
        .unsafe(`drop database if exists "${database}" with (force)`)
        .catch(() => {});
      await admin.end({ timeout: 5 });
    }
  },
);
