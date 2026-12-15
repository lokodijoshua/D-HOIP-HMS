import { describe, expect, it } from "vitest";
import type { CurrentEmployee } from "@/server/auth/staff";
import { buildStaffWritePayload } from "./staff-write";

const actor = {
  id: "11111111-1111-4111-8111-111111111111",
  clerkUserId: "user_trusted_actor",
} as CurrentEmployee;

const options = {
  keyId: "22222222-2222-4222-8222-222222222222",
  keyHex: "a".repeat(64),
  now: new Date("2026-01-01T00:00:00.000Z"),
  nonce: "b".repeat(64),
};

describe("staff-write payload construction", () => {
  it("keeps the authenticated actor authoritative", () => {
    const { payload } = buildStaffWritePayload(
      actor,
      "employee.update",
      { target_employee_id: "33333333-3333-4333-8333-333333333333" },
      options,
    );
    const parsed = JSON.parse(payload);
    expect(parsed.actor_employee_id).toBe(actor.id);
    expect(parsed.actor_clerk_sub).toBe(actor.clerkUserId);
    expect(parsed.operation).toBe("employee.update");
    expect(parsed.expires_at).toBe("2026-01-01T00:02:00.000Z");
  });

  it("rejects caller attempts to override trusted fields", () => {
    expect(() =>
      buildStaffWritePayload(
        actor,
        "employee.update",
        { actor_clerk_sub: "user_attacker" },
        options,
      ),
    ).toThrow(/reserved/i);
    expect(() =>
      buildStaffWritePayload(
        actor,
        "employee.update",
        { operation: "employee.set_status" },
        options,
      ),
    ).toThrow(/reserved/i);
  });
});
