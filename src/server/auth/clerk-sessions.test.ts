import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  sessions: [] as Array<{ id: string; status: string }>,
  revoke: vi.fn(async (_id: string) => ({})),
  list: vi.fn(
    async (_args: { offset: number; limit: number }) => ({
      data: [] as Array<{ id: string; status: string }>,
      totalCount: 0,
    }),
  ),
}));

vi.mock("@clerk/nextjs/server", () => ({
  clerkClient: async () => ({
    sessions: {
      getSessionList: state.list,
      revokeSession: state.revoke,
    },
  }),
}));

vi.mock("./clerk-config", () => ({ isClerkConfigured: () => true }));

import { revokeAllClerkSessions } from "./clerk-sessions";

describe("Clerk session revocation", () => {
  it("revokes active and pending sessions and ignores ended sessions", async () => {
    state.list.mockResolvedValue({
      data: [
        { id: "sess_active", status: "active" },
        { id: "sess_pending", status: "pending" },
        { id: "sess_ended", status: "ended" },
      ],
      totalCount: 3,
    });
    state.revoke.mockClear();

    await expect(revokeAllClerkSessions("user_1")).resolves.toEqual({
      ok: true,
      revokedCount: 2,
    });
    expect(state.revoke).toHaveBeenCalledTimes(2);
    expect(state.revoke).toHaveBeenNthCalledWith(1, "sess_active");
    expect(state.revoke).toHaveBeenNthCalledWith(2, "sess_pending");
  });

  it("continues after a revoked page without skipping later sessions", async () => {
    const sessions = Array.from({ length: 101 }, (_, index) => ({
      id: `sess_${index}`,
      status: "active",
    }));
    state.revoke.mockImplementation(async (id: string) => {
      const index = sessions.findIndex((session) => session.id === id);
      if (index >= 0) sessions.splice(index, 1);
      return {};
    });
    state.list.mockImplementation(async ({ offset, limit }: { offset: number; limit: number }) => ({
      data: sessions.slice(offset, offset + limit),
      totalCount: sessions.length,
    }));
    state.revoke.mockClear();

    await expect(revokeAllClerkSessions("user_3")).resolves.toEqual({
      ok: true,
      revokedCount: 101,
    });
    expect(state.revoke).toHaveBeenCalledTimes(101);
    expect(sessions).toHaveLength(0);
  });
  it("reports a safe failure when Clerk cannot list or revoke sessions", async () => {
    state.list.mockRejectedValueOnce(new Error("provider detail must not escape"));
    await expect(revokeAllClerkSessions("user_2")).resolves.toEqual({
      ok: false,
      reason: "clerk_error",
    });
  });
});
