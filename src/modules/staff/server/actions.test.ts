import { beforeEach, describe, expect, it, vi } from "vitest";
import { StaffPermissionDeniedError } from "@/server/auth/staff";
import {
  SessionRevocationRequiredError,
  StaffAdminConflictError,
} from "./service";

const mocks = vi.hoisted(() => ({
  setEmployeeStatus: vi.fn(),
  retrySessionRevocation: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

vi.mock("./service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./service")>();
  return {
    ...actual,
    setEmployeeStatus: mocks.setEmployeeStatus,
    retrySessionRevocation: mocks.retrySessionRevocation,
  };
});

import {
  retrySessionRevocationAction,
  setEmployeeStatusAction,
} from "./actions";

const EMPLOYEE_ID = "11111111-1111-4111-8111-111111111111";

describe("staff status actions", () => {
  beforeEach(() => {
    mocks.setEmployeeStatus.mockReset();
    mocks.retrySessionRevocation.mockReset();
  });

  it("reports deactivation and successful Clerk session revocation separately", async () => {
    mocks.setEmployeeStatus.mockResolvedValue({ sessionRevoked: true });

    await expect(setEmployeeStatusAction(EMPLOYEE_ID, "inactive")).resolves.toEqual({
      status: "ok",
      message: "Employee deactivated; Clerk sessions were revoked.",
    });
  });

  it("does not claim session revocation when Clerk fails", async () => {
    mocks.setEmployeeStatus.mockResolvedValue({
      sessionRevoked: false,
      warning: "Clerk sessions could not be revoked.",
    });

    await expect(setEmployeeStatusAction(EMPLOYEE_ID, "inactive")).resolves.toEqual({
      status: "ok",
      message: "Employee deactivated; Clerk sessions were not revoked.",
      warning: "Clerk sessions could not be revoked.",
    });
  });

  it("maps blocked reactivation to an actionable conflict", async () => {
    mocks.setEmployeeStatus.mockRejectedValue(new SessionRevocationRequiredError());

    await expect(setEmployeeStatusAction(EMPLOYEE_ID, "active")).resolves.toEqual({
      status: "conflict",
      message:
        "Employee remains inactive because Clerk sessions could not be revoked. Use Retry session revocation before reactivating.",
    });
  });

  it("reports retry success", async () => {
    mocks.retrySessionRevocation.mockResolvedValue({ sessionRevoked: true });

    await expect(retrySessionRevocationAction(EMPLOYEE_ID)).resolves.toEqual({
      status: "ok",
      message: "Clerk sessions revoked.",
    });
  });

  it("does not report retry success when revocation fails again", async () => {
    mocks.retrySessionRevocation.mockResolvedValue({
      sessionRevoked: false,
      warning: "Clerk session revocation failed again.",
    });

    await expect(retrySessionRevocationAction(EMPLOYEE_ID)).resolves.toEqual({
      status: "error",
      message: "Clerk session revocation failed again.",
    });
  });

  it("preserves authorization denial", async () => {
    mocks.setEmployeeStatus.mockRejectedValue(
      new StaffPermissionDeniedError("employee.manage"),
    );

    await expect(setEmployeeStatusAction(EMPLOYEE_ID, "inactive")).resolves.toEqual({
      status: "denied",
      message: "You do not have permission to perform this staff action.",
    });
  });

  it("preserves conflict handling", async () => {
    mocks.retrySessionRevocation.mockRejectedValue(
      new StaffAdminConflictError("Session revocation is not required."),
    );

    await expect(retrySessionRevocationAction(EMPLOYEE_ID)).resolves.toEqual({
      status: "conflict",
      message: "Session revocation is not required.",
    });
  });
});
