import { describe, expect, it } from "vitest";
import {
  StaffPermissionDeniedError,
  canManageDepartment,
  hasActiveDepartment,
  hasPermission,
  requireActiveDepartment,
  requirePermission,
  type CurrentEmployee,
} from "./staff";

function employee(permissionKeys: string[]): CurrentEmployee {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    clerkUserId: "user_test",
    employeeNumber: "DHC-EMP-0001",
    displayName: "Test Employee",
    status: "active",
    roleKeys: ["registrar"],
    permissionKeys,
    departmentIds: [],
    departmentNames: [],
    activeDepartmentIds: [],
  };
}

describe("staff permission checks", () => {
  it("recognizes an assigned permission", () => {
    const current = employee(["patient.search"]);
    expect(hasPermission(current, "patient.search")).toBe(true);
    expect(hasPermission(current, "patient.register")).toBe(false);
    expect(() => requirePermission(current, "patient.search")).not.toThrow();
  });

  it("denies a missing permission", () => {
    const current = employee(["patient.search"]);
    expect(() => requirePermission(current, "patient.register")).toThrow(
      StaffPermissionDeniedError,
    );
  });

  it("scopes department management to active assignments unless globally authorized", () => {
    const scoped: CurrentEmployee = {
      ...employee(["department.manage"]),
      departmentIds: ["dept-active", "dept-inactive"],
      activeDepartmentIds: ["dept-active"],
    };
    expect(canManageDepartment(scoped, "dept-active")).toBe(true);
    expect(canManageDepartment(scoped, "dept-inactive")).toBe(false);
    expect(canManageDepartment(scoped, "dept-unassigned")).toBe(false);

    const global: CurrentEmployee = {
      ...employee(["system.admin"]),
      departmentIds: [],
      activeDepartmentIds: [],
    };
    expect(canManageDepartment(global, "dept-any")).toBe(true);

    const manageAll: CurrentEmployee = {
      ...employee(["department.admin.all"]),
      departmentIds: [],
      activeDepartmentIds: [],
    };
    expect(canManageDepartment(manageAll, "dept-any")).toBe(true);

    const withoutPermission: CurrentEmployee = {
      ...employee([]),
      departmentIds: ["dept-active"],
      activeDepartmentIds: ["dept-active"],
    };
    expect(canManageDepartment(withoutPermission, "dept-active")).toBe(false);
  });

  it("requires an active department for clinical scope", () => {
    const withoutDepartment = employee(["patient.read"]);
    expect(hasActiveDepartment(withoutDepartment)).toBe(false);
    expect(() => requireActiveDepartment(withoutDepartment)).toThrow(
      StaffPermissionDeniedError,
    );

    const withDepartment = {
      ...withoutDepartment,
      departmentIds: ["00000000-0000-4000-8000-000000000010"],
      activeDepartmentIds: ["00000000-0000-4000-8000-000000000010"],
    };
    expect(hasActiveDepartment(withDepartment)).toBe(true);
    expect(() => requireActiveDepartment(withDepartment)).not.toThrow();
  });
});
