import { clerkClient } from "@clerk/nextjs/server";
import { isClerkConfigured } from "./clerk-config";
import {
  decodePublishableKeyHost,
  fetchClerkInstanceEvidence,
  validateClerkInstanceBinding,
  type ClerkDomainEvidence,
  type ClerkInstanceEvidence,
} from "./clerk-instance";

export type VerifiedClerkUser = {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
};

type ClerkEmailAddressLike = {
  id?: string;
  emailAddress?: string | null;
  verification?: { status?: string | null } | null;
};

type ClerkUserLike = {
  id: string;
  primaryEmailAddress?: ClerkEmailAddressLike | null;
  emailAddresses?: ClerkEmailAddressLike[];
  firstName?: string | null;
  lastName?: string | null;
};

export type ClerkAdminDependencies = {
  getUser?: (userId: string) => Promise<ClerkUserLike>;
  fetchInstanceEvidence?: (
    secretKey: string,
  ) => Promise<{ instance: ClerkInstanceEvidence; domains: ClerkDomainEvidence[] }>;
};

export class ClerkVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClerkVerificationError";
  }
}

async function assertClerkInstanceBinding(
  dependencies: ClerkAdminDependencies,
): Promise<void> {
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const secretKey = process.env.CLERK_SECRET_KEY;
  const decoded = decodePublishableKeyHost(publishableKey);

  if (!decoded) {
    throw new ClerkVerificationError(
      "The configured Clerk publishable key is missing or malformed.",
    );
  }
  if (!secretKey) {
    throw new ClerkVerificationError("The Clerk secret key is not configured.");
  }
  if (process.env.NODE_ENV === "production" && decoded.environment !== "production") {
    throw new ClerkVerificationError(
      "Production requires a live Clerk publishable key.",
    );
  }

  // Development instances use the Clerk-hosted accounts.dev domain and may not
  // expose custom domains; production must prove the key belongs to the
  // authenticated instance's frontend API domain.
  if (decoded.environment !== "production") {
    return;
  }

  let evidence: Awaited<ReturnType<typeof fetchClerkInstanceEvidence>>;
  try {
    evidence = await (dependencies.fetchInstanceEvidence ?? fetchClerkInstanceEvidence)(
      secretKey,
    );
  } catch {
    throw new ClerkVerificationError(
      "The configured Clerk instance could not be verified.",
    );
  }
  const binding = validateClerkInstanceBinding({
    publishableKey,
    instance: evidence.instance,
    domains: evidence.domains,
  });
  if (!binding.ok) {
    throw new ClerkVerificationError(
      `The Clerk identity could not be bound to the configured Production instance. ${binding.failures.join(" ")}`,
    );
  }
}

export async function verifyClerkUser(
  userId: string,
  dependencies: ClerkAdminDependencies = {},
): Promise<VerifiedClerkUser> {
  if (!isClerkConfigured()) {
    throw new ClerkVerificationError("Clerk is not configured.");
  }

  let user: ClerkUserLike;
  try {
    if (dependencies.getUser) {
      user = await dependencies.getUser(userId);
    } else {
      const client = await clerkClient();
      user = await client.users.getUser(userId);
    }
  } catch {
    throw new ClerkVerificationError("The Clerk user could not be verified.");
  }

  if (!user || user.id !== userId) {
    throw new ClerkVerificationError("The Clerk user could not be verified.");
  }

  const primaryEmail = user.primaryEmailAddress;
  const primary =
    primaryEmail?.emailAddress ?? user.emailAddresses?.[0]?.emailAddress ?? "";
  const email = primary.trim().toLowerCase();
  if (!email || !primaryEmail || primaryEmail.verification?.status !== "verified") {
    throw new ClerkVerificationError("The Clerk user has no verified primary email address.");
  }

  await assertClerkInstanceBinding(dependencies);

  return {
    userId: user.id,
    email,
    firstName: user.firstName ?? "",
    lastName: user.lastName ?? "",
  };
}
