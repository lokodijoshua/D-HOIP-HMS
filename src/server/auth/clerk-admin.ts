import { clerkClient } from "@clerk/nextjs/server";
import { isClerkConfigured } from "./clerk-config";

export type VerifiedClerkUser = {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
};

export class ClerkVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClerkVerificationError";
  }
}

export async function verifyClerkUser(userId: string): Promise<VerifiedClerkUser> {
  if (!isClerkConfigured()) {
    throw new ClerkVerificationError("Clerk is not configured.");
  }

  const client = await clerkClient();
  let user;
  try {
    user = await client.users.getUser(userId);
  } catch {
    throw new ClerkVerificationError("The Clerk user could not be verified.");
  }

  if (!user || user.id !== userId) {
    throw new ClerkVerificationError("The Clerk user could not be verified.");
  }

  const primaryEmail = user.primaryEmailAddress;
  const primary = primaryEmail?.emailAddress ?? user.emailAddresses[0]?.emailAddress ?? "";
  const email = primary.trim().toLowerCase();
  if (!email || !primaryEmail || primaryEmail.verification?.status !== "verified") {
    throw new ClerkVerificationError("The Clerk user has no verified primary email address.");
  }

  return {
    userId: user.id,
    email,
    firstName: user.firstName ?? "",
    lastName: user.lastName ?? "",
  };
}
