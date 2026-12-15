const RUNTIME_ROLE_PATTERN = /^dhoip_app(?:[._-]|$)/;
const FORBIDDEN_RUNTIME_ROLES = new Set([
  "postgres",
  "service_role",
  "supabase_admin",
  "supabase_etl_admin",
  "supabase_read_only_user",
]);
const SECURE_SSLMODES = new Set(["require", "verify-ca", "verify-full"]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isNonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function parsePostgresUrl(value) {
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

function timeoutIsValid(value, minimum, maximum) {
  if (!isNonEmpty(value)) return true;
  const number = Number(value);
  return Number.isInteger(number) && number >= minimum && number <= maximum;
}

export function inspectProductionEnv(env = process.env, options = {}) {
  const allowTestKeys = options.allowTestKeys === true;
  const publishable = env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const secret = env.CLERK_SECRET_KEY;
  const databaseUrl = parsePostgresUrl(env.DATABASE_URL);
  const username = databaseUrl?.username ?? "";
  const sslmode = databaseUrl?.searchParams.get("sslmode") ?? "";

  const publishableLive = allowTestKeys
    ? /^pk_(live|test)_/.test(publishable ?? "")
    : /^pk_live_/.test(publishable ?? "");
  const secretLive = allowTestKeys
    ? /^sk_(live|test)_/.test(secret ?? "")
    : /^sk_live_/.test(secret ?? "");
  const publishableIsLive = /^pk_live_/.test(publishable ?? "");
  const secretIsLive = /^sk_live_/.test(secret ?? "");

  const checks = {
    nodeEnvProduction: env.NODE_ENV === "production",
    clerkPublishablePresent: isNonEmpty(publishable),
    clerkPublishableLive: publishableLive,
    clerkSecretPresent: isNonEmpty(secret),
    clerkSecretLive: secretLive,
    clerkKeysConsistent: publishableIsLive === secretIsLive,
    databaseUrlPresent: isNonEmpty(env.DATABASE_URL),
    databaseUrlProtocolValid: databaseUrl !== null,
    databaseUrlHostPresent: isNonEmpty(databaseUrl?.hostname),
    databaseUrlDatabasePresent: isNonEmpty(
      databaseUrl?.pathname?.replace(/^\//, ""),
    ),
    databaseUrlPasswordPresent: isNonEmpty(databaseUrl?.password),
    databaseUrlRuntimeRole: RUNTIME_ROLE_PATTERN.test(username),
    databaseUrlNotPrivilegedRole:
      isNonEmpty(username) && !FORBIDDEN_RUNTIME_ROLES.has(username),
    databaseUrlSslRequired: SECURE_SSLMODES.has(sslmode),
    databaseUrlNotMigrationUrl:
      !isNonEmpty(env.MIGRATION_DATABASE_URL) ||
      env.MIGRATION_DATABASE_URL !== env.DATABASE_URL,
    idleTimeoutValid: timeoutIsValid(env.DATABASE_IDLE_TIMEOUT_SECONDS, 1, 600),
    maxLifetimeValid: timeoutIsValid(
      env.DATABASE_MAX_LIFETIME_SECONDS,
      30,
      3600,
    ),
    connectTimeoutValid: timeoutIsValid(
      env.DATABASE_CONNECT_TIMEOUT_SECONDS,
      1,
      60,
    ),
    staffWriteKeyIdPresent: isNonEmpty(env.STAFF_WRITE_KEY_ID),
    staffWriteKeyIdFormat: UUID_PATTERN.test(env.STAFF_WRITE_KEY_ID ?? ""),
    staffWriteSigningKeyValid: /^[0-9a-f]{64}$/.test(
      env.STAFF_WRITE_SIGNING_KEY ?? "",
    ),
    provisioningSecretsAbsent: [
      "MIGRATION_DATABASE_URL",
      "PROVISIONING_ISSUER_DATABASE_URL",
      "PROVISIONER_DATABASE_URL",
      "BOOTSTRAP_DATABASE_URL",
      "BOOTSTRAP_CLERK_USER_ID",
      "BOOTSTRAP_EMPLOYEE_NUMBER",
      "CLERK_PRODUCTION_PUBLISHABLE_KEY",
      "CLERK_PRODUCTION_SECRET_KEY",
      "DHOIP_PROVISIONING_ATTESTATION_KEY_ID",
      "DHOIP_PROVISIONING_ATTESTATION_KEY",
      "DHOIP_PROVISIONING_PII_KEY_ID",
      "DHOIP_PROVISIONING_PII_KEY",
      "DHOIP_PROVISIONING_TOKEN_FILE",
      "DHOIP_RECEIPT_TOKEN_FILE",
      "DHOIP_TARGET_CLERK_USER_ID",
      "DHOIP_EMPLOYEE_NUMBER",
      "DHOIP_APPROVAL_REFERENCE",
      "DHOIP_TARGET_DEPLOYMENT_INSTANCE",
      "DHOIP_EXPECTED_CLERK_INSTANCE",
      "DHOIP_RECEIPT_TTL_SECONDS",
      "DHOIP_EXECUTION_AUTHORIZED",
      "DHOIP_ALLOW_INSECURE_LOCAL_DB",
      "TEST_DATABASE_URL",
      "TEST_DATABASE_ADMIN_URL",
      "TEST_DATABASE_ISSUER_URL",
      "TEST_DATABASE_PROVISIONER_URL",
      "PGPASSWORD",
    ].every((key) => !isNonEmpty(env[key])),
    destructiveTestFlagsDisabled: [
      "ALLOW_DESTRUCTIVE_DB_TESTS",
      "STAGE_B_LIVE_TESTS",
    ].every((key) => !isNonEmpty(env[key]) || env[key].trim() === "0"),
  };

  return {
    ok: Object.values(checks).every(Boolean),
    checks,
  };
}
