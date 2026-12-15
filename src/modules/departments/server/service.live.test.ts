import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import { closeDb } from "@/server/db/client";
import { StaffPermissionDeniedError } from "@/server/auth/staff";
import {
  createDepartment,
  getDepartmentDetail,
  listDepartments,
  setDepartmentActive,
  updateDepartment,
} from "./service";

const authState = vi.hoisted(() => ({ userId: "user_live_dept_admin" }));

vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: authState.userId }),
}));

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const testAdminUrl = process.env.TEST_DATABASE_ADMIN_URL;
const live =
  Boolean(testDatabaseUrl && testAdminUrl) &&
  process.env.ALLOW_DESTRUCTIVE_DB_TESTS === "1" &&
  process.env.NODE_ENV !== "production" &&
  testDatabaseUrl !== process.env.DATABASE_URL &&
  testAdminUrl !== testDatabaseUrl;

if (live && testDatabaseUrl) {
  process.env.DATABASE_URL = testDatabaseUrl;
}

const adminClient = live ? postgres(testAdminUrl!, { max: 1, prepare: false }) : undefined;

async function asOwner<T>(fn: (tx: any) => Promise<T>): Promise<T> {
  return adminClient!.begin(async (tx) => {
    await tx.unsafe("set local role dhoip_owner");
    return fn(tx);
  });
}

const ADMIN = "user_live_dept_admin";
const CREATOR = "user_live_dept_creator";
let departmentA = "";
let departmentB = "";

describe.skipIf(!live)("Live department administration authorization", () => {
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
      await adminClient!`
        truncate table dhoip.department_audit_events,
          dhoip.employee_departments, dhoip.employee_roles, dhoip.role_permissions,
          dhoip.employees, dhoip.roles, dhoip.permissions, dhoip.departments
          restart identity cascade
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
        ('department.manage','Manage assigned departments'),
        ('department.create','Create departments'),
        ('department.admin.all','Manage all departments')
      on conflict (key) do nothing
    `;
    await adminClient!`
      insert into dhoip.roles (key,name,description,active) values
        ('department_admin','Department Administrator','Live scoped admin',true),
        ('department_creator','Department Creator','Live hospital-level creator',true)
      on conflict (key) do update set active=true
    `;
    await adminClient!`
      insert into dhoip.role_permissions (role_id, permission_key)
      select r.id,p.key from dhoip.roles r join dhoip.permissions p on p.key='department.manage'
      where r.key='department_admin'
      on conflict do nothing
    `;
    await adminClient!`
      insert into dhoip.role_permissions (role_id, permission_key)
      select r.id,p.key from dhoip.roles r join dhoip.permissions p on p.key='department.create'
      where r.key='department_creator'
      on conflict do nothing
    `;
    const [a] = await adminClient!`
      insert into dhoip.departments (code,name,active) values ('LIVE-A','Live Department A',true) returning id
    `;
    const [b] = await adminClient!`
      insert into dhoip.departments (code,name,active) values ('LIVE-B','Live Department B',true) returning id
    `;
    departmentA = a!.id;
    departmentB = b!.id;

    await asOwner(async (tx) => {
      const [admin] = await tx`
        insert into dhoip.employees (clerk_user_id,first_name,last_name,status)
        values (${ADMIN},'Live','Admin','active') returning id
      `;
      await tx`
        insert into dhoip.employee_roles (employee_id,role_id)
        select ${admin.id}, id from dhoip.roles where key='department_admin'
      `;
      await tx`
        insert into dhoip.employee_departments (employee_id,department_id)
        values (${admin.id},${departmentA})
      `;

      const [creator] = await tx`
        insert into dhoip.employees (clerk_user_id,first_name,last_name,status)
        values (${CREATOR},'Live','Creator','active') returning id
      `;
      await tx`
        insert into dhoip.employee_roles (employee_id,role_id)
        select ${creator.id}, id from dhoip.roles where key='department_creator'
      `;
    });
  });

  afterAll(async () => {
    await adminClient?.end({ timeout: 5 });
    await closeDb();
  });

  it("lists only the assigned department and denies cross-department access", async () => {
    const departments = await listDepartments();
    expect(departments.map((department) => department.id)).toEqual([departmentA]);

    const detail = await getDepartmentDetail(departmentA);
    expect(detail?.id).toBe(departmentA);
    expect(detail?.roster.length).toBe(1);

    await expect(getDepartmentDetail(departmentB)).rejects.toBeInstanceOf(
      StaffPermissionDeniedError,
    );
  });

  it("updates and deactivates its own department only", async () => {
    const updated = await updateDepartment(departmentA, {
      code: "LIVE-A",
      name: "Live Department A Updated",
      description: "Updated",
    });
    expect(updated.name).toBe("Live Department A Updated");

    await expect(
      updateDepartment(departmentB, {
        code: "LIVE-B",
        name: "Unauthorized",
        description: "",
      }),
    ).rejects.toBeInstanceOf(StaffPermissionDeniedError);

    const inactive = await setDepartmentActive(departmentA, false);
    expect(inactive.active).toBe(false);

    // After deactivation the active-department RLS scope no longer includes this
    // department, so the application must deny explicitly instead of issuing an
    // UPDATE that RLS silently filters to zero rows.
    await expect(
      updateDepartment(departmentA, {
        code: "LIVE-A",
        name: "Live Department A After Deactivation",
        description: "",
      }),
    ).rejects.toBeInstanceOf(StaffPermissionDeniedError);
  });

  it("allows a hospital-level creator to add a department without self-elevation", async () => {
    authState.userId = CREATOR;
    const created = await createDepartment({
      code: "LIVE-C",
      name: "Live Department C",
      description: "Created by hospital-level permission",
    });
    expect(created.code).toBe("LIVE-C");

    await expect(
      createDepartment({ code: "LIVE-A", name: "Duplicate", description: "" }),
    ).rejects.toMatchObject({ cause: { code: "23505" } });
    authState.userId = ADMIN;
  });
});
