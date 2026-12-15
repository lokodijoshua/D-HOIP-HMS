import assert from "node:assert/strict";
import test from "node:test";
import {
  MIGRATION_ROLE,
  OWNER_ROLE,
  PLATFORM_ADMIN_ROLE,
  PLATFORM_BOOTSTRAP_GRANTOR,
  validateOwnerGraph,
} from "./migration-owner-graph.mjs";

const appOwner = {
  member: MIGRATION_ROLE,
  granted_role: OWNER_ROLE,
  grantor: PLATFORM_ADMIN_ROLE,
  admin_option: false,
  inherit_option: false,
  set_option: true,
};

const platformOwner = {
  member: PLATFORM_ADMIN_ROLE,
  granted_role: OWNER_ROLE,
  grantor: PLATFORM_BOOTSTRAP_GRANTOR,
  admin_option: true,
  inherit_option: false,
  set_option: false,
};

const platformMigrator = {
  ...platformOwner,
  granted_role: MIGRATION_ROLE,
};

function graph(overrides = {}) {
  return {
    ownerMembers: [appOwner],
    incomingMigratorMembers: [],
    ownerUpwardMemberships: [],
    ...overrides,
  };
}

test("accepts the application owner membership alone", () => {
  assert.deepEqual(validateOwnerGraph(graph()), {
    platformOwner: false,
    platformMigrator: false,
  });
});

test("accepts the exact Supabase bootstrap memberships", () => {
  assert.deepEqual(
    validateOwnerGraph(
      graph({
        ownerMembers: [platformOwner, appOwner],
        incomingMigratorMembers: [platformMigrator],
      }),
    ),
    {
      platformOwner: true,
      platformMigrator: true,
    },
  );
});

test("rejects a bootstrap owner membership with SET true", () => {
  assert.throws(
    () =>
      validateOwnerGraph(
        graph({ ownerMembers: [{ ...platformOwner, set_option: true }, appOwner] }),
      ),
    /unexpected memberships/i,
  );
});

test("rejects a bootstrap owner membership with INHERIT true", () => {
  assert.throws(
    () =>
      validateOwnerGraph(
        graph({ ownerMembers: [{ ...platformOwner, inherit_option: true }, appOwner] }),
      ),
    /unexpected memberships/i,
  );
});

test("rejects a bootstrap owner membership with ADMIN false", () => {
  assert.throws(
    () =>
      validateOwnerGraph(
        graph({ ownerMembers: [{ ...platformOwner, admin_option: false }, appOwner] }),
      ),
    /unexpected memberships/i,
  );
});

test("rejects a bootstrap membership with a different grantor", () => {
  assert.throws(
    () =>
      validateOwnerGraph(
        graph({
          ownerMembers: [{ ...platformOwner, grantor: "another_admin" }, appOwner],
        }),
      ),
    /unexpected memberships/i,
  );
});

test("rejects an unexpected owner member", () => {
  assert.throws(
    () =>
      validateOwnerGraph(
        graph({
          ownerMembers: [
            appOwner,
            {
              member: "another_role",
              granted_role: OWNER_ROLE,
              grantor: "postgres",
              admin_option: false,
              inherit_option: false,
              set_option: true,
            },
          ],
        }),
      ),
    /unexpected memberships/i,
  );
});

test("rejects an unexpected migrator member", () => {
  assert.throws(
    () =>
      validateOwnerGraph(
        graph({
          incomingMigratorMembers: [
            {
              member: "another_role",
              granted_role: MIGRATION_ROLE,
              grantor: "postgres",
              admin_option: true,
              inherit_option: false,
              set_option: false,
            },
          ],
        }),
      ),
    /Unexpected members of/i,
  );
});

test("rejects an upward owner membership", () => {
  assert.throws(
    () =>
      validateOwnerGraph(
        graph({ ownerUpwardMemberships: [{ granted_role: "parent_role" }] }),
      ),
    /must not be a member of any role/i,
  );
});

test("rejects an unexpected application grantor", () => {
  assert.throws(
    () =>
      validateOwnerGraph(
        graph({ ownerMembers: [{ ...appOwner, grantor: "another_admin" }] }),
      ),
    /exactly one approved/i,
  );
});

test("rejects ADMIN on the application owner membership", () => {
  assert.throws(
    () =>
      validateOwnerGraph(
        graph({ ownerMembers: [{ ...appOwner, admin_option: true }] }),
      ),
    /exactly one approved/i,
  );
});

test("rejects INHERIT on the application owner membership", () => {
  assert.throws(
    () =>
      validateOwnerGraph(
        graph({ ownerMembers: [{ ...appOwner, inherit_option: true }] }),
      ),
    /exactly one approved/i,
  );
});

test("rejects a missing application SET option", () => {
  assert.throws(
    () =>
      validateOwnerGraph(
        graph({ ownerMembers: [{ ...appOwner, set_option: false }] }),
      ),
    /exactly one approved/i,
  );
});

test("rejects duplicate exact bootstrap owner records", () => {
  assert.throws(
    () =>
      validateOwnerGraph(
        graph({ ownerMembers: [platformOwner, { ...platformOwner }, appOwner] }),
      ),
    /more than one exact Supabase bootstrap/i,
  );
});

test("rejects duplicate exact bootstrap migrator records", () => {
  assert.throws(
    () =>
      validateOwnerGraph(
        graph({
          ownerMembers: [platformOwner, appOwner],
          incomingMigratorMembers: [platformMigrator, { ...platformMigrator }],
        }),
      ),
    /more than one exact Supabase bootstrap/i,
  );
});
