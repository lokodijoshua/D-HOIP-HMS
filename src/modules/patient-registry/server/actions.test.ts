import { afterEach, describe, expect, it, vi } from "vitest";

const accessState = vi.hoisted(() => ({
  getAccess: vi.fn(() => {
    throw new Error("Patient registry access must not initialize.");
  }),
}));

vi.mock("./access", () => ({
  getPatientRegistryAccess: accessState.getAccess,
}));

import { registerPatientAction, searchPatientsAction } from "./actions";

afterEach(() => {
  vi.unstubAllEnvs();
  accessState.getAccess.mockClear();
});

describe("patient registration action input boundary", () => {
  it("requires a submission key before service initialization", async () => {
    const result = await registerPatientAction(
      { familyName: "Yusuf" },
      {},
    );

    expect(result.status).toBe("invalid");
    if (result.status === "invalid") {
      expect(result.errors.submissionKey).toMatch(/submission key/i);
    }
    expect(accessState.getAccess).not.toHaveBeenCalled();
  });

  it("maps a registered result without exposing the full record", async () => {
    const register = vi.fn().mockResolvedValue({
      status: "registered",
      patient: {
        id: "00000000-0000-4000-8000-000000000001",
        hospitalId: "D2C-2026-000001",
        identity: {
          familyName: "Yusuf",
          givenName: "Amina",
          middleName: "",
          preferredName: "",
          nameStatus: "complete",
          sex: "female",
          dateOfBirth: "1990-05-12",
          dobPrecision: "exact",
          estimatedAge: null,
        },
        contact: {
          primaryPhone: "+2348031234567",
          secondaryPhone: "",
          email: "",
        },
        address: {
          line1: "5 Allen Avenue",
          line2: "",
          city: "Lagos",
          state: "Lagos",
          postalCode: "",
          country: "Nigeria",
        },
        nextOfKin: {
          fullName: "Ibrahim Yusuf",
          relationship: "Spouse",
          phone: "+2348031234568",
        },
        identityStatus: "pending",
        registration: {
          registeredAt: "2026-06-15T10:00:00.000Z",
          registeredBy: "Development Database Registrar",
          source: "database",
          duplicateReview: null,
        },
      },
    });
    accessState.getAccess.mockReturnValueOnce({ service: { register } } as never);

    const result = await registerPatientAction(
      { familyName: "Yusuf" },
      { submissionKey: "submission-1" },
    );

    expect(result).toEqual({
      status: "registered",
      patient: {
        id: "00000000-0000-4000-8000-000000000001",
        hospitalId: "D2C-2026-000001",
        familyName: "Yusuf",
        givenName: "Amina",
        identityStatus: "pending",
      },
    });
    expect(register).toHaveBeenCalledWith(
      { familyName: "Yusuf" },
      expect.objectContaining({ submissionKey: "submission-1" }),
    );
  });
});
