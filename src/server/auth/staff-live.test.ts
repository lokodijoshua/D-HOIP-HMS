import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { closeDb } from "@/server/db/client";
import { findCurrentEmployee } from "./staff";
import { withAuthenticatedTransaction } from "@/server/db/transaction";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const testAdminUrl = process.env.TEST_DATABASE_ADMIN_URL;
const allowDestructiveDbTests = process.env.ALLOW_DESTRUCTIVE_DB_TESTS === "1";
const live =
  Boolean(testDatabaseUrl && testAdminUrl) &&
  allowDestructiveDbTests &&
  process.env.NODE_ENV !== "production" &&
  testDatabaseUrl !== process.env.DATABASE_URL &&
  testAdminUrl !== testDatabaseUrl;

if (live && testDatabaseUrl) {
  process.env.DATABASE_URL = testDatabaseUrl;
}

const adminClient = live
  ? postgres(testAdminUrl!, { max: 1, prepare: false })
  : undefined;

async function asOwner<T>(fn: (tx: any) => Promise<T>): Promise<T> {
  return adminClient!.begin(async (tx) => {
    await tx.unsafe("set local role dhoip_owner");
    return fn(tx);
  });
}

const ACTIVE_SUBJECT = "user_staff_live_active";
const INACTIVE_SUBJECT = "user_staff_live_inactive";
const UNPROVISIONED_SUBJECT = "user_staff_live_unprovisioned";

async function employeeFor(subject: string) {
  return withAuthenticatedTransaction({ sub: subject }, (tx) =>
    findCurrentEmployee(tx, { sub: subject }),
  );
}

describe.skipIf(!live)("Live staff identity mapping", () => {
  let roleId: string;
  let departmentId: string;

  beforeAll(async () => {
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
      await asOwner(async (tx) => {
        await tx`
          truncate table
            dhoip.staff_write_nonces,
            dhoip.signing_keys,
            dhoip.protected_employees,
            dhoip.employee_departments,
            dhoip.employee_roles,
            dhoip.role_permissions,
            dhoip.employees,
            dhoip.roles,
            dhoip.permissions,
            dhoip.departments
          restart identity cascade
        `;

        const [permission] = await tx`
          insert into dhoip.permissions (key, description)
          values ('test.patient.read', 'Live authorization test permission')
          returning key
        `;

        const [role] = await tx`
          insert into dhoip.roles (key, name, active)
          values ('test-registrar', 'Test Registrar', true)
          returning id
        `;
        roleId = role.id;

        await tx`
          insert into dhoip.role_permissions (role_id, permission_key)
          values (${roleId}, ${permission.key})
        `;

        const [department] = await tx`
          insert into dhoip.departments (code, name, active)
          values ('TEST-REG', 'Test Registry Department', true)
          returning id
        `;
        departmentId = department.id;

        for (const [subject, status] of [
          [ACTIVE_SUBJECT, "active"],
          [INACTIVE_SUBJECT, "inactive"],
        ] as const) {
          const [employee] = await tx`
            insert into dhoip.employees (clerk_user_id, first_name, last_name, status)
            values (${subject}, 'Live', ${status === "active" ? "Active" : "Inactive"}, ${status})
            returning id
          `;

          if (status === "active") {
            await tx`
              insert into dhoip.employee_roles (employee_id, role_id)
              values (${employee.id}, ${roleId})
            `;
            await tx`
              insert into dhoip.employee_departments (employee_id, department_id)
              values (${employee.id}, ${departmentId})
            `;
          }
        }
      });
    } finally {
      if (auditTruncateTrigger) {
        await adminClient!`
          alter table dhoip.provisioning_audit_events
          enable trigger provisioning_audit_events_no_truncate
        `;
      }
    }
  });

  afterAll(async () => {
    await adminClient?.end({ timeout: 5 });
    await closeDb();
  });

  it("maps an active Clerk subject to an active employee with roles and departments", async () => {
    const employee = await employeeFor(ACTIVE_SUBJECT);

    expect(employee).not.toBeNull();
    expect(employee?.displayName).toBe("Live Active");
    expect(employee?.roleKeys).toEqual(["test-registrar"]);
    expect(employee?.permissionKeys).toEqual(["test.patient.read"]);
    expect(employee?.departmentIds).toEqual([departmentId]);
  });

  it("denies an inactive employee", async () => {
    await expect(employeeFor(INACTIVE_SUBJECT)).resolves.toBeNull();
  });

  it("denies an unprovisioned Clerk subject", async () => {
    await expect(employeeFor(UNPROVISIONED_SUBJECT)).resolves.toBeNull();
  });

  it("removes permissions when the assigned role is deactivated", async () => {
    await adminClient!`
      update dhoip.roles set active = false where id = ${roleId}
    `;

    const employee = await employeeFor(ACTIVE_SUBJECT);
    expect(employee).not.toBeNull();
    expect(employee?.roleKeys).toEqual([]);
    expect(employee?.permissionKeys).toEqual([]);
  });
});
