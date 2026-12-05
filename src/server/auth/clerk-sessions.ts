import { clerkClient } from "@clerk/nextjs/server";
import { isClerkConfigured } from "./clerk-config";

export type ClerkSessionRevocationResult =
  | { ok: true; revokedCount: number }
  | { ok: false; reason: "not_configured" | "clerk_error" };

export async function revokeAllClerkSessions(
  clerkUserId: string,
): Promise<ClerkSessionRevocationResult> {
  if (!isClerkConfigured()) {
    return { ok: false, reason: "not_configured" };
  }

  try {
    const client = await clerkClient();
    let offset = 0;
    let revokedCount = 0;
    const revokedIds = new Set<string>();

    for (let page = 0; page < 50; page += 1) {
      const response = await client.sessions.getSessionList({
        userId: clerkUserId,
        limit: 100,
        offset,
      });
      const sessions = response.data ?? [];

      let revocableCount = 0;
      for (const session of sessions) {
        if (
          !revokedIds.has(session.id) &&
          (session.status === "active" || session.status === "pending")
        ) {
          await client.sessions.revokeSession(session.id);
          revokedIds.add(session.id);
          revocableCount += 1;
          revokedCount += 1;
        }
      }

      offset += sessions.length - revocableCount;
      const total = response.totalCount ?? offset + sessions.length;
      if (sessions.length === 0 || offset >= total) {
        break;
      }
    }

    return { ok: true, revokedCount };
  } catch {
    return { ok: false, reason: "clerk_error" };
  }
}
