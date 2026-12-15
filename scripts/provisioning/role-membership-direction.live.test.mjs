import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import postgres from "postgres";

const adminUrl = process.env.TEST_DATABASE_ADMIN_URL;

function isLoopbackUrl(value) {
  try {
    const host = new URL(value).hostname;
    return host === "127.0.0.1" || host === "localhost" || host === "[::1]";
  } catch {
    return false;
  }
}

const live =
  Boolean(adminUrl) &&
  isLoopbackUrl(adminUrl) &&
  process.env.ALLOW_DESTRUCTIVE_DB_TESTS === "1" &&
  process.env.NODE_ENV !== "production";

function ident(value) {
  return `"${value.replaceAll('"', '""')}"`;
}

function urlForUser(baseUrl, username) {
  const url = new URL(baseUrl);
  url.username = username;
  return url.toString();
}

function quoteLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

test(
  "reproduces PostgreSQL creator membership direction and revocation authority",
  { skip: !live },
  async () => {
    const suffix = randomBytes(5).toString("hex");
    const creator = `stage21_creator_${suffix}`;
    const issuer = `stage21_issuer_${suffix}`;
    const provisioner = `stage21_provisioner_${suffix}`;
    const executor = `stage21_executor_${suffix}`;
    const admin = postgres(adminUrl, { max: 1, prepare: false });
    const createdRoles = new Set();
    let creatorSql;
    let executorSql;

    try {
      const [session] = await admin`
        select session_user::text as bootstrap,
               current_setting('is_superuser') as is_superuser
      `;
      const bootstrap = session.bootstrap;
      assert.equal(session.is_superuser, "on");
      const encodedPassword = new URL(adminUrl).password;
      const adminPassword = encodedPassword
        ? decodeURIComponent(encodedPassword)
        : "";
      const passwordClause = adminPassword
        ? ` password ${quoteLiteral(adminPassword)}`
        : "";

      await admin.unsafe(
        `create role ${ident(creator)} login createrole noinherit nosuperuser nocreatedb noreplication nobypassrls${passwordClause}`,
      );
      createdRoles.add(creator);
      await admin.unsafe(
        `create role ${ident(executor)} login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls${passwordClause}`,
      );
      createdRoles.add(executor);

      creatorSql = postgres(urlForUser(adminUrl, creator), {
        max: 1,
        prepare: false,
      });
      executorSql = postgres(urlForUser(adminUrl, executor), {
        max: 1,
        prepare: false,
      });

      await creatorSql.unsafe(
        `create role ${ident(issuer)} login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls`,
      );
      createdRoles.add(issuer);
      await creatorSql.unsafe(
        `create role ${ident(provisioner)} login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls`,
      );
      createdRoles.add(provisioner);

      const attributes = await creatorSql`
        select rolname, rolcanlogin, rolinherit, rolbypassrls, rolsuper,
               rolcreatedb, rolcreaterole, rolreplication
        from pg_roles
        where rolname in (${issuer}, ${provisioner})
        order by rolname
      `;
      assert.equal(attributes.length, 2);
      for (const row of attributes) {
        assert.equal(row.rolcanlogin, true);
        assert.equal(row.rolinherit, false);
        assert.equal(row.rolbypassrls, false);
        assert.equal(row.rolsuper, false);
        assert.equal(row.rolcreatedb, false);
        assert.equal(row.rolcreaterole, false);
        assert.equal(row.rolreplication, false);
      }

      const [outgoing] = await creatorSql`
        select count(*)::int as count
        from pg_auth_members
        where member in (${issuer}::regrole, ${provisioner}::regrole)
      `;
      assert.equal(outgoing.count, 0);

      const rows = await creatorSql`
        select m.roleid::regrole::text as roleid,
               m.member::regrole::text as member,
               m.grantor::regrole::text as grantor,
               m.admin_option, m.inherit_option, m.set_option
        from pg_auth_members m
        where m.roleid in (${issuer}::regrole, ${provisioner}::regrole)
        order by roleid
      `;
      assert.equal(rows.length, 2);
      for (const row of rows) {
        assert.equal(row.member, creator);
        assert.equal(row.grantor, bootstrap);
        assert.equal(row.admin_option, true);
        assert.equal(row.inherit_option, false);
        assert.equal(row.set_option, false);
      }

      const [effective] = await creatorSql`
        select pg_has_role(${creator}, ${issuer}, 'MEMBER') as member,
               pg_has_role(${creator}, ${issuer}, 'USAGE') as usage,
               pg_has_role(${creator}, ${issuer}, 'SET') as set_role
      `;
      assert.deepEqual(effective, {
        member: true,
        usage: false,
        set_role: false,
      });

      await assert.rejects(
        creatorSql.unsafe(`set role ${ident(issuer)}`),
        (error) => error.code === "42501",
      );

      await assert.rejects(
        creatorSql.unsafe(`revoke ${ident(bootstrap)} from ${ident(issuer)}`),
        (error) => error.code === "42501",
      );

      const afterWrongDirection = await creatorSql`
        select count(*)::int as count
        from pg_auth_members
        where roleid = ${issuer}::regrole and member = ${creator}::regrole
      `;
      assert.equal(afterWrongDirection[0].count, 1);

      await creatorSql.unsafe(
        `revoke ${ident(issuer)} from ${ident(creator)}`,
      );
      const afterCreatorDirection = await creatorSql`
        select count(*)::int as count
        from pg_auth_members
        where roleid = ${issuer}::regrole and member = ${creator}::regrole
      `;
      assert.equal(afterCreatorDirection[0].count, 1);

      await admin.unsafe(
        `revoke ${ident(provisioner)} from ${ident(creator)}`,
      );
      const afterBootstrapDirection = await admin`
        select count(*)::int as count
        from pg_auth_members
        where roleid = ${provisioner}::regrole and member = ${creator}::regrole
      `;
      assert.equal(afterBootstrapDirection[0].count, 0);

      await assert.rejects(
        executorSql.unsafe(
          `revoke ${ident(issuer)} from ${ident(creator)}`,
        ),
        (error) => error.code === "42501",
      );
    } finally {
      await creatorSql?.end({ timeout: 5 }).catch(() => {});
      await executorSql?.end({ timeout: 5 }).catch(() => {});
      for (const role of [issuer, provisioner, executor, creator]) {
        if (createdRoles.has(role)) {
          await admin.unsafe(`drop role if exists ${ident(role)}`);
        }
      }
      await admin.end({ timeout: 5 });
    }
  },
);
