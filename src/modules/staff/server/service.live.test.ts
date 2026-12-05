import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import { closeDb } from "@/server/db/client";
import { getCurrentEmployee, StaffPermissionDeniedError } from "@/server/auth/staff";
import {
  StaffAdminConflictError,
  StaffAdminValidationError,
  SessionRevocationRequiredError,
  assignDepartment,
  assignRole,
  getStaffWorkspace,
  provisionEmployee,
  revokeRole,
  retrySessionRevocation,
  setEmployeeStatus,
  updateEmployee,
} from "./service";

const authState = vi.hoisted(() => ({ userId: "user_staff_admin" }));
const verifyMock = vi.hoisted(() => vi.fn());
const revokeSessionsMock = vi.hoisted(() =>
  vi.fn(async (): Promise<{ ok: boolean; revokedCount?: number; reason?: string }> => ({
    ok: true,
    revokedCount: 1,
  })),
);

vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: authState.userId }),
}));

vi.mock("@/server/auth/clerk-admin", () => ({
  verifyClerkUser: verifyMock,
}));

vi.mock("@/server/auth/clerk-sessions", () => ({
  revokeAllClerkSessions: revokeSessionsMock,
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
const ADMIN = "user_staff_admin";
const TARGET = "user_staff_target";
const NEW_USER = "user_staff_new";
const DEPT_ADMIN = "user_staff_dept_admin";
let departmentId = "";
let targetId = "";

describe.skipIf(!live)("Live staff administration", () => {
  beforeAll(async () => {
    await adminClient!`
      truncate table dhoip.employee_audit_events, dhoip.employee_departments,
        dhoip.employee_roles, dhoip.role_permissions, dhoip.employees, dhoip.roles,
        dhoip.permissions, dhoip.departments restart identity cascade
    `;
    await adminClient!`
      insert into dhoip.permissions (key, description) values
        ('employee.manage','Manage employees'),
        ('role.manage','Manage roles'),
        ('system.admin','System administration'),
        ('department.manage','Manage departments'),
        ('patient.read','Read patients'),
        ('department.manage','Manage department')
      on conflict (key) do nothing
    `;
    await adminClient!`
      insert into dhoip.roles (key,name,description,active) values
        ('system_admin','System Administrator','Live admin',true),
        ('registry','Registry Officer','Live registry',true),
        ('doctor','Doctor','Live doctor',true),
        ('department_admin','Department Administrator','Live department admin',true)
      on conflict (key) do update set active=true
    `;
    await adminClient!`
      insert into dhoip.role_permissions (role_id,permission_key)
      select r.id,p.key from dhoip.roles r cross join dhoip.permissions p
      where r.key='system_admin'
      on conflict do nothing
    `;
    await adminClient!`
      insert into dhoip.role_permissions (role_id,permission_key)
      select r.id,p.key from dhoip.roles r join dhoip.permissions p on p.key in ('patient.read')
      where r.key='registry'
      on conflict do nothing
    `;
    const [department] = await adminClient!`insert into dhoip.departments (code,name,active) values ('STAFF-A','Staff Department',true) returning id`;
    departmentId = department!.id;
    const [admin] = await adminClient!`
      insert into dhoip.employees (clerk_user_id,employee_number,first_name,last_name,email,status)
      values (${ADMIN},'ADMIN-1','Staff','Admin','admin@example.test','active') returning id
    `;
    await adminClient!`insert into dhoip.employee_roles (employee_id,role_id) select ${admin!.id}, id from dhoip.roles where key='system_admin'`;
    const [target] = await adminClient!`
      insert into dhoip.employees (clerk_user_id,employee_number,first_name,last_name,email,status)
      values (${TARGET},'TARGET-1','Staff','Target','target@example.test','active') returning id
    `;
    targetId = target!.id;
    await adminClient!`insert into dhoip.employee_roles (employee_id,role_id) select ${targetId}, id from dhoip.roles where key='registry'`;
    const [deptAdmin] = await adminClient!`
      insert into dhoip.employees (clerk_user_id,employee_number,first_name,last_name,email,status)
      values (${DEPT_ADMIN},'DEPT-1','Staff','DeptAdmin','deptadmin@example.test','active') returning id
    `;
    await adminClient!`insert into dhoip.employee_roles (employee_id,role_id) select ${deptAdmin!.id}, id from dhoip.roles where key='department_admin'`;
    await adminClient!`insert into dhoip.employee_departments (employee_id,department_id) values (${deptAdmin!.id},${departmentId})`;
  });

  afterAll(async () => {
    await adminClient?.end({ timeout: 5 });
    await closeDb();
  });

  it("lists staff, roles, departments, and audit context", async () => {
    const workspace = await getStaffWorkspace();
    expect(workspace.employees.length).toBe(3);
    expect(workspace.roles.some((role) => role.key === "system_admin")).toBe(true);
    expect(workspace.departments.some((department) => department.id === departmentId)).toBe(true);
    expect(workspace.currentEmployeeId).not.toBe(targetId);
  });

  it("provisions a verified Clerk identity and rejects a duplicate link", async () => {
    verifyMock.mockResolvedValueOnce({
      userId: NEW_USER,
      email: "new@example.test",
      firstName: "New",
      lastName: "Employee",
    });
    await provisionEmployee({
      clerkUserId: NEW_USER,
      firstName: "New",
      lastName: "Employee",
      employeeNumber: "NEW-1",
      roleKey: "doctor",
      departmentId,
    });
    const workspace = await getStaffWorkspace();
    const created = workspace.employees.find((employee) => employee.clerkUserId === NEW_USER);
    expect(created?.roleKeys).toContain("doctor");
    expect(created?.departmentIds).toContain(departmentId);

    verifyMock.mockResolvedValueOnce({
      userId: NEW_USER,
      email: "new@example.test",
      firstName: "New",
      lastName: "Employee",
    });
    await expect(
      provisionEmployee({
        clerkUserId: NEW_USER,
        firstName: "New",
        lastName: "Employee",
        employeeNumber: "NEW-2",
        roleKey: "doctor",
        departmentId,
      }),
    ).rejects.toBeInstanceOf(StaffAdminConflictError);
  });

  it("requires an active department before a Doctor can be provisioned or assigned", async () => {
    verifyMock.mockResolvedValueOnce({
      userId: "user_no_department",
      email: "nodepartment@example.test",
      firstName: "No",
      lastName: "Department",
    });
    await expect(
      provisionEmployee({
        clerkUserId: "user_no_department",
        firstName: "No",
        lastName: "Department",
        employeeNumber: "NO-DEPT-1",
        roleKey: "doctor",
        departmentId: "",
      }),
    ).rejects.toBeInstanceOf(StaffAdminValidationError);
    await expect(assignRole(targetId, "doctor")).rejects.toBeInstanceOf(
      StaffAdminValidationError,
    );
  });

  it("prevents self role/deactivation changes and protects the last administrator", async () => {
    await expect(assignRole(targetId, "system_admin")).resolves.toBeUndefined();
    await assignDepartment(targetId, departmentId);
    await expect(assignRole(targetId, "doctor")).resolves.toBeUndefined();
    const actor = (await getStaffWorkspace()).employees.find((employee) => employee.clerkUserId === ADMIN);
    await expect(assignRole(actor!.id, "doctor")).rejects.toBeInstanceOf(StaffPermissionDeniedError);
    await expect(setEmployeeStatus(actor!.id, "inactive")).rejects.toBeInstanceOf(StaffPermissionDeniedError);

    await expect(revokeRole(actor!.id, "system_admin")).rejects.toBeInstanceOf(StaffPermissionDeniedError);
    await adminClient!`update dhoip.employee_roles set revoked_at = now() where employee_id = ${targetId} and role_id = (select id from dhoip.roles where key='system_admin')`;
    await expect(setEmployeeStatus(actor!.id, "inactive")).rejects.toBeInstanceOf(StaffPermissionDeniedError);
  });

  it("denies department administrators staff provisioning and role escalation", async () => {
    authState.userId = DEPT_ADMIN;
    await expect(getStaffWorkspace()).rejects.toBeInstanceOf(StaffPermissionDeniedError);
    await expect(
      provisionEmployee({
        clerkUserId: "user_unauthorized",
        firstName: "No",
        lastName: "Access",
        employeeNumber: "NO-1",
        roleKey: "registry",
        departmentId,
      }),
    ).rejects.toBeInstanceOf(StaffPermissionDeniedError);
    authState.userId = ADMIN;
  });

  it("updates, deactivates, and reactivates an employee without deleting records", async () => {
    await updateEmployee(targetId, { firstName: "Updated", lastName: "Target", employeeNumber: "TARGET-2" });
    revokeSessionsMock.mockClear();
    await expect(setEmployeeStatus(targetId, "inactive")).resolves.toEqual({
      sessionRevoked: true,
    });
    let workspace = await getStaffWorkspace();
    expect(workspace.employees.find((employee) => employee.id === targetId)?.status).toBe("inactive");
    await expect(setEmployeeStatus(targetId, "active")).resolves.toEqual({
      sessionRevoked: true,
    });
    workspace = await getStaffWorkspace();
    expect(workspace.employees.find((employee) => employee.id === targetId)?.status).toBe("active");
    expect(revokeSessionsMock).toHaveBeenCalledTimes(2);
  });

  it("keeps deactivation effective and blocks reactivation when Clerk revocation fails", async () => {
    revokeSessionsMock.mockResolvedValueOnce({ ok: false, reason: "clerk_error" });
    await expect(setEmployeeStatus(targetId, "inactive")).resolves.toMatchObject({
      sessionRevoked: false,
      warning: expect.stringMatching(/could not be revoked/i),
    });
    const workspace = await getStaffWorkspace();
    expect(workspace.employees.find((employee) => employee.id === targetId)?.status).toBe("inactive");

    revokeSessionsMock.mockResolvedValueOnce({ ok: false, reason: "clerk_error" });
    await expect(setEmployeeStatus(targetId, "active")).rejects.toBeInstanceOf(
      SessionRevocationRequiredError,
    );
    await expect(retrySessionRevocation(targetId)).resolves.toEqual({
      sessionRevoked: true,
    });
    await expect(setEmployeeStatus(targetId, "active")).resolves.toEqual({
      sessionRevoked: true,
    });
  });
  it("keeps the employee inactive when retry revocation fails", async () => {
    revokeSessionsMock.mockResolvedValueOnce({ ok: false, reason: "clerk_error" });
    await expect(setEmployeeStatus(targetId, "inactive")).resolves.toMatchObject({
      sessionRevoked: false,
    });

    revokeSessionsMock.mockResolvedValueOnce({ ok: false, reason: "clerk_error" });
    await expect(retrySessionRevocation(targetId)).resolves.toMatchObject({
      sessionRevoked: false,
      warning: expect.stringMatching(/failed again/i),
    });
    const workspace = await getStaffWorkspace();
    expect(workspace.employees.find((employee) => employee.id === targetId)?.status).toBe("inactive");

    await expect(setEmployeeStatus(targetId, "active")).resolves.toEqual({
      sessionRevoked: true,
    });
  });
  it("allows a department assignment through the administrative boundary", async () => {
    await assignDepartment(targetId, departmentId);
    const workspace = await getStaffWorkspace();
    expect(workspace.employees.find((employee) => employee.id === targetId)?.departmentIds).toContain(departmentId);
  });
});
