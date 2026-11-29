import { describe, expect, it } from "vitest";
import {
  StaffPermissionDeniedError,
  hasPermission,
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
});
