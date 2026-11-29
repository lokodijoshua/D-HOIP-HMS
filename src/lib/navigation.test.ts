import { describe, expect, it } from "vitest";
import { visibleNavigationGroups } from "./navigation";

function labels(permissionKeys: string[]) {
  return visibleNavigationGroups(permissionKeys).flatMap((group) =>
    group.items.map((item) => item.label),
  );
}

describe("permission-aware navigation", () => {
  it("does not show administrative links to registry-only staff", () => {
    const items = labels(["patient.search", "patient.read", "patient.register"]);
    expect(items).toContain("Patient search");
    expect(items).toContain("Register patient");
    expect(items).not.toContain("Doctor workspace");
    expect(items).not.toContain("Departments");
    expect(items).not.toContain("Staff provisioning");
  });

  it("shows clinical links to doctors without administrative links", () => {
    const items = labels(["encounter.read", "encounter.create"]);
    expect(items).toContain("Doctor workspace");
    expect(items).not.toContain("Staff provisioning");
    expect(items).not.toContain("Register patient");
  });

  it("shows department and staff links only to authorized administrators", () => {
    const items = labels(["department.manage", "employee.manage", "role.manage"]);
    expect(items).toContain("Departments");
    expect(items).toContain("Staff provisioning");
    expect(items).not.toContain("Doctor workspace");
  });
});
