import { createHash, createHmac, randomBytes } from "node:crypto";
import { isTransactionPoolingUrl } from "../db/database-connection-policy.mjs";

const CLERK_USER_ID_PATTERN = /^user_[A-Za-z0-9_-]{1,128}$/;
const CLERK_INSTANCE_ID_PATTERN = /^ins_[A-Za-z0-9_-]{1,128}$/;
const EMPLOYEE_NUMBER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/;
const INSTANCE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9.-]{2,253}$/;
const PLACEHOLDER_PATTERN =
  /^(todo|tbd|required|changeme|placeholder|none|null|n\/a|replace[-_ ].*|x{3,}|<.*>)$/i;
const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CLERK_API_BASE = "https://api.clerk.com/v1";

const SENSITIVE_VALUE_PATTERNS = Object.freeze([
  /postgres(?:ql)?:\/\//i,
  /\buser_[A-Za-z0-9_-]+/,
  /\borg_[A-Za-z0-9_-]+/,
  /\bsess_[A-Za-z0-9_-]+/,
  /\bsk_(?:live|test)_[A-Za-z0-9]+/,
  /\bsk-[A-Za-z0-9_-]+/,
  /\bbearer\s+[A-Za-z0-9._-]+/i,
  /\bauthorization\s*:\s*basic\s+[A-Za-z0-9+/=]+/i,
  /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/,
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/,
]);

export function isNonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function isPlaceholder(value) {
  return typeof value === "string" && PLACEHOLDER_PATTERN.test(value.trim());
}

export function isValidClerkUserId(value) {
  return typeof value === "string" && CLERK_USER_ID_PATTERN.test(value);
}

export function isValidClerkInstanceId(value) {
  return typeof value === "string" && CLERK_INSTANCE_ID_PATTERN.test(value);
}

export function isValidEmployeeNumber(value) {
  return typeof value === "string" && EMPLOYEE_NUMBER_PATTERN.test(value);
}

export function isValidInstance(value) {
  return typeof value === "string" && INSTANCE_PATTERN.test(value);
}

export function isSha256Hex(value) {
  return typeof value === "string" && SHA256_HEX_PATTERN.test(value);
}

export function sha256Hex(value) {
  return createHash("sha256").update(String(value), "utf8").digest("hex");
}

export function containsSensitiveValue(value) {
  const text = String(value ?? "");
  if (text.length === 0) return false;
  return SENSITIVE_VALUE_PATTERNS.some((pattern) => pattern.test(text));
}

export function redact(value) {
  return String(value ?? "")
    .replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted-connection-string]")
    .replace(/password\s*=\s*\S+/gi, "password=[redacted]")
    .replace(/authorization\s*:\s*basic\s+[A-Za-z0-9+/=]+/gi, "authorization: basic [redacted]")
    .replace(/bearer\s+[A-Za-z0-9._-]+/gi, "bearer [redacted-token]")
    .replace(/\bsk_(?:live|test)_[A-Za-z0-9]+/g, "[redacted-secret-key]")
    .replace(/\bsk-[A-Za-z0-9_-]+/g, "[redacted-secret-key]")
    .replace(/\borg_[A-Za-z0-9_-]+/g, "[redacted-org-id]")
    .replace(/\bsess_[A-Za-z0-9_-]+/g, "[redacted-session-id]")
    .replace(/\buser_[A-Za-z0-9_-]+/g, "[redacted-clerk-user-id]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[redacted-token]")
    .replace(
      /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
      "[redacted-email]",
    );
}

export function safeError(error) {
  return {
    name: typeof error?.name === "string" ? error.name : "Error",
    code: typeof error?.code === "string" ? error.code : undefined,
    message: redact(error?.message ?? "Operation failed."),
  };
}

export function decodePublishableKeyInstance(publishableKey) {
  if (typeof publishableKey !== "string" || !publishableKey.startsWith("pk_live_")) {
    return null;
  }
  const encoded = publishableKey.slice("pk_live_".length);
  if (encoded.length === 0) return null;
  let decoded;
  try {
    decoded = Buffer.from(encoded, "base64").toString("utf8");
  } catch {
    return null;
  }
  const host = decoded.split("$")[0]?.trim() ?? "";
  return isValidInstance(host) ? host : null;
}

function normalizeFrontendApiHost(value) {
  if (typeof value !== "string" || value.trim().length === 0) return null;
  const candidate = value.includes("://") ? value : `https://${value}`;
  try {
    const host = new URL(candidate).hostname.toLowerCase().replace(/\.$/, "");
    return isValidInstance(host) ? host : null;
  } catch {
    return null;
  }
}

export function validateClerkInstanceBinding({
  publishableKey,
  instance,
  domains,
}) {
  const failures = [];
  const frontendApiHost = decodePublishableKeyInstance(publishableKey);
  if (!frontendApiHost) {
    failures.push("The publishable key does not contain a valid live instance host.");
  }

  const instanceId =
    typeof instance?.id === "string" ? instance.id.trim() : "";
  const environment =
    instance?.environmentType ?? instance?.environment_type ?? "";
  if (!isValidClerkInstanceId(instanceId)) {
    failures.push("The authenticated Clerk instance identifier is missing or malformed.");
  }
  if (environment !== "production") {
    failures.push("The authenticated Clerk instance is not a production instance.");
  }

  const domainHosts = (Array.isArray(domains) ? domains : [])
    .map((domain) =>
      normalizeFrontendApiHost(
        domain?.frontendApiUrl ?? domain?.frontend_api_url,
      ),
    )
    .filter(Boolean);

  if (domainHosts.length === 0) {
    failures.push("The authenticated Clerk instance has no usable frontend API domain.");
  } else if (
    frontendApiHost &&
    !domainHosts.includes(frontendApiHost)
  ) {
    failures.push(
      "The publishable-key instance host does not belong to the authenticated Clerk instance.",
    );
  }

  return {
    ok: failures.length === 0,
    failures,
    frontendApiHost: frontendApiHost ?? null,
    instanceId: instanceId || null,
    environment: environment || null,
  };
}

async function fetchClerkInstanceEvidence(secretKey, fetchImpl = fetch) {
  if (!isNonEmpty(secretKey)) {
    throw new Error("The Clerk production secret key is not configured.");
  }
  const headers = { Authorization: `Bearer ${secretKey}` };
  const request = async (path) => {
    const response = await fetchImpl(`${CLERK_API_BASE}${path}`, {
      headers,
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      throw new Error(`Clerk instance verification failed with HTTP ${response.status}.`);
    }
    return response.json();
  };

  const instance = await request("/instance");
  const domainsResponse = await request("/domains");
  return {
    instance,
    domains: Array.isArray(domainsResponse?.data) ? domainsResponse.data : [],
  };
}

export async function verifyClerkInstanceBinding({
  secretKey,
  publishableKey,
  fetchImpl = fetch,
}) {
  const evidence = await fetchClerkInstanceEvidence(secretKey, fetchImpl);
  return validateClerkInstanceBinding({
    publishableKey,
    instance: evidence.instance,
    domains: evidence.domains,
  });
}

export function validateClerkUser(user, expectedUserId) {
  const failures = [];
  if (!user || typeof user !== "object") {
    return { ok: false, failures: ["Clerk user is missing."] };
  }
  if (user.id !== expectedUserId) {
    failures.push("Clerk user ID does not match the requested identity.");
  }
  if (!isValidClerkUserId(user.id)) {
    failures.push("Clerk user ID is malformed.");
  }
  for (const field of ["banned", "locked", "deprovisioned"]) {
    if (typeof user[field] !== "boolean") {
      failures.push(`Clerk user ${field} state is missing or malformed.`);
    } else if (user[field]) {
      failures.push(`Clerk user is ${field}.`);
    }
  }

  const emails = Array.isArray(user.email_addresses) ? user.email_addresses : [];
  const primaryMatches = emails.filter(
    (email) => email && email.id === user.primary_email_address_id,
  );
  if (primaryMatches.length !== 1) {
    failures.push("Clerk user primary email is missing or ambiguous.");
  }
  const primary = primaryMatches.length === 1 ? primaryMatches[0] : undefined;
  const email = String(primary?.email_address ?? "").trim().toLowerCase();
  if (!email) failures.push("Clerk user primary email is empty.");
  if (primary?.verification?.status !== "verified") {
    failures.push("Clerk user primary email is not verified.");
  }

  const firstName = String(user.first_name ?? "").trim();
  const lastName = String(user.last_name ?? "").trim();
  if (!firstName && !lastName) {
    failures.push("Clerk user has no display name.");
  }

  return {
    ok: failures.length === 0,
    failures,
    value: { userId: user.id, email, firstName, lastName },
  };
}

export function parsePostgresUrl(value) {
  if (!isNonEmpty(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

export function validateIssuanceEnv(env = process.env, options = {}) {
  const { requireAuthorization = false, requireTokenFile = false } = options;
  const publishableKey = env.CLERK_PRODUCTION_PUBLISHABLE_KEY;
  const derivedClerkInstance = decodePublishableKeyInstance(publishableKey);
  const expectedClerkInstance = env.DHOIP_EXPECTED_CLERK_INSTANCE;
  const ttl = Number(env.DHOIP_RECEIPT_TTL_SECONDS);
  const databaseUrl = env.PROVISIONING_ISSUER_DATABASE_URL;

  const values = {
    databaseUrl,
    clerkSecret: env.CLERK_PRODUCTION_SECRET_KEY,
    publishableKey,
    derivedClerkInstance,
    expectedClerkInstance: expectedClerkInstance || null,
    targetClerkUserId: env.DHOIP_TARGET_CLERK_USER_ID,
    employeeNumber: env.DHOIP_EMPLOYEE_NUMBER,
    approvalReference: env.DHOIP_APPROVAL_REFERENCE,
    deploymentInstance: env.DHOIP_TARGET_DEPLOYMENT_INSTANCE,
    attestationKeyId: env.DHOIP_PROVISIONING_ATTESTATION_KEY_ID,
    attestationKey: env.DHOIP_PROVISIONING_ATTESTATION_KEY,
    ttlSeconds: ttl,
    tokenFile: env.DHOIP_RECEIPT_TOKEN_FILE,
    executionAuthorized: env.DHOIP_EXECUTION_AUTHORIZED === "yes",
  };

  const checks = {
    databaseUrlPresent: isNonEmpty(databaseUrl),
    databaseUrlProtocolValid: parsePostgresUrl(databaseUrl) !== null,
    databaseUrlNotTransactionPooled: !isTransactionPoolingUrl(databaseUrl),
    clerkSecretPresent: isNonEmpty(values.clerkSecret),
    clerkSecretLive: /^sk_live_/.test(values.clerkSecret ?? ""),
    publishableKeyPresent: isNonEmpty(publishableKey),
    publishableKeyLive: /^pk_live_/.test(publishableKey ?? ""),
    clerkInstanceDerived: derivedClerkInstance !== null,
    expectedClerkInstancePresent: isNonEmpty(expectedClerkInstance),
    clerkInstanceMatchesExpected:
      isNonEmpty(expectedClerkInstance) && expectedClerkInstance === derivedClerkInstance,
    attestationKeyIdPresent: isNonEmpty(values.attestationKeyId),
    attestationKeyIdFormat: UUID_PATTERN.test(values.attestationKeyId ?? ""),
    attestationKeyValid: /^[0-9a-f]{64}$/.test(values.attestationKey ?? ""),
    targetClerkUserIdPresent: isNonEmpty(values.targetClerkUserId),
    targetClerkUserIdFormat: isValidClerkUserId(values.targetClerkUserId),
    employeeNumberPresent: isNonEmpty(values.employeeNumber),
    employeeNumberFormat: isValidEmployeeNumber(values.employeeNumber),
    approvalReferencePresent: isNonEmpty(values.approvalReference),
    approvalReferenceNotPlaceholder:
      isNonEmpty(values.approvalReference) && !isPlaceholder(values.approvalReference),
    approvalReferenceNoSensitiveValue: !containsSensitiveValue(values.approvalReference),
    deploymentInstancePresent: isNonEmpty(values.deploymentInstance),
    ttlValid: Number.isInteger(ttl) && ttl >= 60 && ttl <= 900,
    tokenFilePresent: !requireTokenFile || isNonEmpty(values.tokenFile),
    executionAuthorized: !requireAuthorization || values.executionAuthorized,
  };

  return {
    ok: Object.values(checks).every(Boolean),
    checks,
    values,
  };
}

export function buildAttestationPayload(values, options = {}) {
  const now = options.now ?? new Date();
  const ttlSeconds = options.ttlSeconds ?? values.ttlSeconds;
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
  return JSON.stringify({
    version: 1,
    purpose: "provisioning-attestation",
    operation: "employee.system_admin.provision",
    target_clerk_user_id: values.userId ?? values.targetClerkUserId,
    target_email: values.email,
    first_name: values.firstName,
    last_name: values.lastName,
    clerk_instance: values.derivedClerkInstance,
    deployment_instance: values.deploymentInstance,
    environment: "production",
    employee_number: values.employeeNumber,
    approval_reference: values.approvalReference,
    key_id: values.attestationKeyId,
    issued_at: now.toISOString(),
    expires_at: expiresAt.toISOString(),
    nonce: options.nonce ?? randomBytes(32).toString("hex"),
  });
}

export function signAttestation(payload, keyHex) {
  if (!/^[0-9a-f]{64}$/.test(keyHex ?? "")) {
    throw new Error("The provisioning attestation key must be 32-byte lowercase hex.");
  }
  return createHmac("sha256", Buffer.from(keyHex, "hex"))
    .update(payload, "utf8")
    .digest("hex");
}
