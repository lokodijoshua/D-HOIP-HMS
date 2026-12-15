const CLERK_API_BASE = "https://api.clerk.com/v1";
const INSTANCE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9.-]{2,253}$/;

export type PublishableKeyHost = {
  host: string;
  environment: "production" | "development";
};

export type ClerkInstanceEvidence = {
  id?: string | null;
  environmentType?: string | null;
  environment_type?: string | null;
};

export type ClerkDomainEvidence = {
  frontendApiUrl?: string | null;
  frontend_api_url?: string | null;
};

export type ClerkInstanceBindingResult = {
  ok: boolean;
  failures: string[];
  frontendApiHost: string | null;
  instanceId: string | null;
  environment: string | null;
};

function normalizeFrontendApiHost(value: unknown): string | null {
  if (typeof value !== "string" || value.trim().length === 0) {
    return null;
  }
  const candidate = value.includes("://") ? value : `https://${value}`;
  try {
    const host = new URL(candidate).hostname.toLowerCase().replace(/\.$/, "");
    return INSTANCE_PATTERN.test(host) ? host : null;
  } catch {
    return null;
  }
}

export function decodePublishableKeyHost(
  publishableKey: string | null | undefined,
): PublishableKeyHost | null {
  if (typeof publishableKey !== "string") {
    return null;
  }
  const prefix = publishableKey.startsWith("pk_live_")
    ? "pk_live_"
    : publishableKey.startsWith("pk_test_")
      ? "pk_test_"
      : null;
  if (!prefix) {
    return null;
  }
  const encoded = publishableKey.slice(prefix.length);
  if (encoded.length === 0) {
    return null;
  }
  let decoded: string;
  try {
    decoded = Buffer.from(encoded, "base64").toString("utf8");
  } catch {
    return null;
  }
  const host = (decoded.split("$")[0] ?? "")
    .trim()
    .toLowerCase()
    .replace(/\.$/, "");
  if (!INSTANCE_PATTERN.test(host)) {
    return null;
  }
  return {
    host,
    environment: prefix === "pk_live_" ? "production" : "development",
  };
}

export function validateClerkInstanceBinding({
  publishableKey,
  instance,
  domains,
}: {
  publishableKey: string | null | undefined;
  instance: ClerkInstanceEvidence | null | undefined;
  domains: ClerkDomainEvidence[];
}): ClerkInstanceBindingResult {
  const failures: string[] = [];
  const decoded = decodePublishableKeyHost(publishableKey);
  if (!decoded) {
    failures.push("The configured Clerk publishable key is malformed.");
  }

  const instanceId =
    typeof instance?.id === "string" ? instance.id.trim() : "";
  const environmentValue =
    typeof instance?.environmentType === "string"
      ? instance.environmentType
      : instance?.environment_type;
  const environment =
    typeof environmentValue === "string" ? environmentValue.trim() : "";
  if (!/^ins_[A-Za-z0-9_-]{1,128}$/.test(instanceId)) {
    failures.push("The authenticated Clerk instance identifier is missing or malformed.");
  }
  if (decoded && environment !== decoded.environment) {
    failures.push(
      `The authenticated Clerk instance is not a ${decoded.environment} instance.`,
    );
  }

  const domainHosts = (Array.isArray(domains) ? domains : [])
    .map((domain) =>
      normalizeFrontendApiHost(
        domain?.frontendApiUrl ?? domain?.frontend_api_url,
      ),
    )
    .filter((host): host is string => Boolean(host));

  if (decoded?.environment === "production") {
    if (domainHosts.length === 0) {
      failures.push("The authenticated Clerk instance has no usable frontend API domain.");
    } else if (!domainHosts.includes(decoded.host)) {
      failures.push(
        "The publishable-key instance host does not belong to the authenticated Clerk instance.",
      );
    }
  } else if (decoded?.environment === "development") {
    if (domainHosts.length > 0 && !domainHosts.includes(decoded.host)) {
      failures.push(
        "The publishable-key instance host does not belong to the authenticated Clerk instance.",
      );
    } else if (!decoded.host.endsWith(".clerk.accounts.dev")) {
      failures.push(
        "The development publishable key is not a Clerk development instance host.",
      );
    }
  }

  return {
    ok: failures.length === 0,
    failures,
    frontendApiHost: decoded?.host ?? null,
    instanceId: instanceId || null,
    environment: environment || null,
  };
}

export async function fetchClerkInstanceEvidence(
  secretKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ instance: ClerkInstanceEvidence; domains: ClerkDomainEvidence[] }> {
  if (typeof secretKey !== "string" || secretKey.trim().length === 0) {
    throw new Error("The Clerk secret key is not configured.");
  }
  const headers = { Authorization: `Bearer ${secretKey}` };
  const request = async (path: string) => {
    const response = await fetchImpl(`${CLERK_API_BASE}${path}`, {
      headers,
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      throw new Error(`Clerk instance verification failed with HTTP ${response.status}.`);
    }
    return response.json();
  };

  const instance = (await request("/instance")) as ClerkInstanceEvidence;
  const domainsResponse = (await request("/domains")) as { data?: ClerkDomainEvidence[] };
  return {
    instance,
    domains: Array.isArray(domainsResponse?.data) ? domainsResponse.data : [],
  };
}
