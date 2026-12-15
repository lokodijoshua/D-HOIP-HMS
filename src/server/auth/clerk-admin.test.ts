import { afterEach, describe, expect, it, vi } from "vitest";
import { ClerkVerificationError, verifyClerkUser } from "./clerk-admin";
import {
  decodePublishableKeyHost,
  fetchClerkInstanceEvidence,
  validateClerkInstanceBinding,
} from "./clerk-instance";

function publishableKey(prefix: "pk_live_" | "pk_test_", host: string): string {
  return `${prefix}${Buffer.from(`${host}$`, "utf8").toString("base64")}`;
}

const LIVE_KEY = publishableKey("pk_live_", "clerk.dare2caremedhub.com");
const TEST_KEY = publishableKey("pk_test_", "example-1.clerk.accounts.dev");

const verifiedUser = {
  id: "user_test_admin",
  primaryEmailAddress: {
    id: "idn_primary",
    emailAddress: "admin@example.test",
    verification: { status: "verified" },
  },
  emailAddresses: [
    {
      id: "idn_primary",
      emailAddress: "admin@example.test",
      verification: { status: "verified" },
    },
  ],
  firstName: "Test",
  lastName: "Administrator",
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Clerk publishable-key instance decoding", () => {
  it("decodes a live key to its production frontend API host", () => {
    expect(decodePublishableKeyHost(LIVE_KEY)).toEqual({
      host: "clerk.dare2caremedhub.com",
      environment: "production",
    });
  });

  it("decodes a test key to its development frontend API host", () => {
    expect(decodePublishableKeyHost(TEST_KEY)).toEqual({
      host: "example-1.clerk.accounts.dev",
      environment: "development",
    });
  });

  it("rejects malformed or non-key values", () => {
    expect(decodePublishableKeyHost(undefined)).toBeNull();
    expect(decodePublishableKeyHost("pk_other_x")).toBeNull();
    expect(decodePublishableKeyHost("pk_live_")).toBeNull();
  });
});

describe("Clerk instance binding validation", () => {
  it("accepts a live key whose host belongs to a production instance", () => {
    const result = validateClerkInstanceBinding({
      publishableKey: LIVE_KEY,
      instance: { id: "ins_prod", environmentType: "production" },
      domains: [{ frontend_api_url: "https://clerk.dare2caremedhub.com" }],
    });
    expect(result.ok).toBe(true);
    expect(result.failures).toEqual([]);
    expect(result.instanceId).toBe("ins_prod");
    expect(result.environment).toBe("production");
  });

  it("rejects a host that does not belong to the authenticated instance", () => {
    const result = validateClerkInstanceBinding({
      publishableKey: LIVE_KEY,
      instance: { id: "ins_prod", environmentType: "production" },
      domains: [{ frontend_api_url: "https://other.example.test" }],
    });
    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toMatch(/does not belong/);
  });

  it("rejects a development instance paired with a live key", () => {
    const result = validateClerkInstanceBinding({
      publishableKey: LIVE_KEY,
      instance: { id: "ins_dev", environment_type: "development" },
      domains: [{ frontend_api_url: "https://clerk.dare2caremedhub.com" }],
    });
    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toMatch(/not a production instance/);
  });

  it("rejects a production instance with no frontend API domain", () => {
    const result = validateClerkInstanceBinding({
      publishableKey: LIVE_KEY,
      instance: { id: "ins_prod", environmentType: "production" },
      domains: [],
    });
    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toMatch(/no usable frontend API domain/);
  });
});

describe("verifyClerkUser instance binding", () => {
  it("returns the verified identity when the live instance matches", async () => {
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", LIVE_KEY);
    vi.stubEnv("CLERK_SECRET_KEY", "sk_live_test_placeholder");

    const fetchInstanceEvidence = vi.fn(async () => ({
      instance: { id: "ins_prod", environmentType: "production" },
      domains: [{ frontend_api_url: "https://clerk.dare2caremedhub.com" }],
    }));

    await expect(
      verifyClerkUser("user_test_admin", {
        getUser: async () => verifiedUser,
        fetchInstanceEvidence,
      }),
    ).resolves.toEqual({
      userId: "user_test_admin",
      email: "admin@example.test",
      firstName: "Test",
      lastName: "Administrator",
    });
    expect(fetchInstanceEvidence).toHaveBeenCalledTimes(1);
  });

  it("fails closed when the secret resolves a different instance domain", async () => {
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", LIVE_KEY);
    vi.stubEnv("CLERK_SECRET_KEY", "sk_live_test_placeholder");

    await expect(
      verifyClerkUser("user_test_admin", {
        getUser: async () => verifiedUser,
        fetchInstanceEvidence: async () => ({
          instance: { id: "ins_other", environmentType: "production" },
          domains: [{ frontend_api_url: "https://other.example.test" }],
        }),
      }),
    ).rejects.toBeInstanceOf(ClerkVerificationError);
  });

  it("rejects a user without a verified primary email before instance checks", async () => {
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", LIVE_KEY);
    vi.stubEnv("CLERK_SECRET_KEY", "sk_live_test_placeholder");

    const fetchInstanceEvidence = vi.fn(async () => ({
      instance: { id: "ins_prod", environmentType: "production" },
      domains: [{ frontend_api_url: "https://clerk.dare2caremedhub.com" }],
    }));

    await expect(
      verifyClerkUser("user_test_admin", {
        getUser: async () => ({
          ...verifiedUser,
          primaryEmailAddress: {
            id: "idn_primary",
            emailAddress: "admin@example.test",
            verification: { status: "unverified" },
          },
        }),
        fetchInstanceEvidence,
      }),
    ).rejects.toBeInstanceOf(ClerkVerificationError);
    expect(fetchInstanceEvidence).not.toHaveBeenCalled();
  });

  it("does not require custom domains for a development instance in tests", async () => {
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", TEST_KEY);
    vi.stubEnv("CLERK_SECRET_KEY", "sk_test_test_placeholder");

    const fetchInstanceEvidence = vi.fn(async () => {
      throw new Error("must not be called");
    });

    await expect(
      verifyClerkUser("user_test_admin", {
        getUser: async () => verifiedUser,
        fetchInstanceEvidence,
      }),
    ).resolves.toMatchObject({ userId: "user_test_admin" });
    expect(fetchInstanceEvidence).not.toHaveBeenCalled();
  });

  it("wraps an instance-evidence failure as a verification error", async () => {
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", LIVE_KEY);
    vi.stubEnv("CLERK_SECRET_KEY", "sk_live_test_placeholder");

    await expect(
      verifyClerkUser("user_test_admin", {
        getUser: async () => verifiedUser,
        fetchInstanceEvidence: async () => {
          throw new Error("network failure");
        },
      }),
    ).rejects.toBeInstanceOf(ClerkVerificationError);
  });

  it("rejects a test publishable key when NODE_ENV is production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", TEST_KEY);
    vi.stubEnv("CLERK_SECRET_KEY", "sk_test_test_placeholder");

    const fetchInstanceEvidence = vi.fn(async () => ({
      instance: { id: "ins_dev", environmentType: "development" },
      domains: [],
    }));

    await expect(
      verifyClerkUser("user_test_admin", {
        getUser: async () => verifiedUser,
        fetchInstanceEvidence,
      }),
    ).rejects.toBeInstanceOf(ClerkVerificationError);
    expect(fetchInstanceEvidence).not.toHaveBeenCalled();
  });
});

describe("Clerk Backend API evidence parsing", () => {
  it("reads the snake_case frontend_api_url returned by /v1/domains", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/instance")) {
        return new Response(
          JSON.stringify({ id: "ins_prod", environment_type: "production" }),
          { status: 200 },
        );
      }
      if (url.endsWith("/domains")) {
        return new Response(
          JSON.stringify({
            data: [{ frontend_api_url: "https://clerk.dare2caremedhub.com" }],
          }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 404 });
    });

    const evidence = await fetchClerkInstanceEvidence(
      "sk_live_placeholder",
      fetchMock as unknown as typeof fetch,
    );
    expect(evidence.instance.id).toBe("ins_prod");
    const binding = validateClerkInstanceBinding({
      publishableKey: LIVE_KEY,
      instance: evidence.instance,
      domains: evidence.domains,
    });
    expect(binding.ok).toBe(true);
  });
});
