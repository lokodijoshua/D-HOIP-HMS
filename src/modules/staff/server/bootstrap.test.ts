import { afterAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  bootstrapFirstAdmin,
  verifyClerkUser,
} from "../../../../scripts/bootstrap-admin-core.mjs";

const adminUrl = process.env.TEST_DATABASE_ADMIN_URL;
const live =
  Boolean(adminUrl) &&
  process.env.ALLOW_DESTRUCTIVE_DB_TESTS === "1" &&
  process.env.NODE_ENV !== "production";

const adminClient = live ? postgres(adminUrl!, { max: 1, prepare: false }) : undefined;

function clerk(id: string, email = `${id}@example.test`) {
  return { userId: id, email, firstName: "Bootstrap", lastName: "Admin" };
}

describe.skipIf(!live)("first-administrator bootstrap", () => {
  beforeEach(async () => {
    const [auditTruncateTrigger] = await adminClient!`
      select 1 from pg_trigger
      where tgname = 'provisioning_audit_events_no_truncate'
    `;
    if (auditTruncateTrigger) {
      await adminClient!`
        alter table dhoip.provisioning_audit_events
        disable trigger provisioning_audit_events_no_truncate
      `;
    }
    try {
      await adminClient!`
        truncate table dhoip.employee_audit_events, dhoip.employee_departments,
          dhoip.employee_roles, dhoip.role_permissions, dhoip.employees, dhoip.roles,
          dhoip.permissions restart identity cascade
      `;
    } finally {
      if (auditTruncateTrigger) {
        await adminClient!`
          alter table dhoip.provisioning_audit_events
          enable trigger provisioning_audit_events_no_truncate
        `;
      }
    }
    await adminClient!`
      insert into dhoip.permissions (key, description) values
        ('employee.manage','Manage employees'), ('role.manage','Manage roles'),
        ('system.admin','System administration')
      on conflict (key) do nothing
    `;
    await adminClient!`
      insert into dhoip.roles (key,name,description,active)
      values ('system_admin','System Administrator','Bootstrap role',true)
      on conflict (key) do update set active = true
    `;
  });

  afterAll(async () => {
    await adminClient?.end({ timeout: 5 });
  });

  it("verifies a Clerk user and rejects an unverified email", async () => {
    const verified = await verifyClerkUser("user_verified", "secret", async () => new Response(JSON.stringify({
        id: "user_verified",
        primary_email_address_id: "email_1",
        email_addresses: [
          { id: "email_1", email_address: "verified@example.test", verification: { status: "verified" } },
        ],
        first_name: "Verified",
        last_name: "User",
      }), { status: 200 }));
    expect(verified.email).toBe("verified@example.test");

    await expect(
      verifyClerkUser(
        "user_unverified",
        "secret",
        async () =>
          new Response(
            JSON.stringify({
              id: "user_unverified",
              primary_email_address_id: "email_1",
              email_addresses: [
                {
                  id: "email_1",
                  email_address: "unverified@example.test",
                  verification: { status: "unverified" },
                },
              ],
            }),
            { status: 200 },
          ),
      ),
    ).rejects.toThrow(/verified primary email/i);
  });

  it("creates exactly one administrator and refuses replay", async () => {
    await expect(
      bootstrapFirstAdmin(adminClient!, clerk("user_bootstrap_one"), "BOOT-1"),
    ).resolves.toBeTruthy();
    await expect(
      bootstrapFirstAdmin(adminClient!, clerk("user_bootstrap_two"), "BOOT-2"),
    ).rejects.toThrow(/already exists/i);
    const [count] = await adminClient!`
      select count(*)::int as count from dhoip.employee_roles er
      join dhoip.roles r on r.id = er.role_id
      where r.key = 'system_admin' and er.revoked_at is null
    `;
    expect(count.count).toBe(1);
    const [audit] = await adminClient!`
      select count(*)::int as count from dhoip.employee_audit_events where action = 'employee.bootstrap'
    `;
    expect(audit.count).toBe(1);
  });

  it("serializes concurrent bootstrap attempts", async () => {
    const results = await Promise.allSettled([
      bootstrapFirstAdmin(adminClient!, clerk("user_bootstrap_a"), "BOOT-A"),
      bootstrapFirstAdmin(adminClient!, clerk("user_bootstrap_b"), "BOOT-B"),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    const [count] = await adminClient!`
      select count(*)::int as count from dhoip.employees
    `;
    expect(count.count).toBe(1);
  });
});
