import { describe, expect, it } from "vitest";
import {
  ADMINISTRATIVE_PERMISSIONS,
  CLINICAL_PERMISSIONS,
  FINANCIAL_PERMISSIONS,
} from "./permissions";

describe("permission classification", () => {
  it("keeps administrative and clinical permission sets disjoint", () => {
    const overlap = ADMINISTRATIVE_PERMISSIONS.filter((permission) =>
      (CLINICAL_PERMISSIONS as readonly string[]).includes(permission),
    );
    expect(overlap).toEqual([]);
  });

  it("keeps financial permissions separate and currently empty", () => {
    expect(FINANCIAL_PERMISSIONS).toEqual([]);
    for (const permission of FINANCIAL_PERMISSIONS) {
      expect(ADMINISTRATIVE_PERMISSIONS).not.toContain(permission);
      expect(CLINICAL_PERMISSIONS).not.toContain(permission);
    }
  });
});
