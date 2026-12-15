export const TRANSACTION_POOLER_PORT = 6543;

const POSTGRES_PROTOCOL = new Set(["postgres:", "postgresql:"]);

export function parseDatabaseConnectionUrl(value) {
  if (typeof value !== "string" || value.trim().length === 0) return null;
  try {
    const url = new URL(value);
    if (!POSTGRES_PROTOCOL.has(url.protocol)) return null;
    return url;
  } catch {
    return null;
  }
}

export function isTransactionPoolingUrl(value) {
  const url = parseDatabaseConnectionUrl(value);
  if (!url) return false;

  const port = url.port ? Number(url.port) : 5432;
  if (port === TRANSACTION_POOLER_PORT) return true;

  const pgbouncer = (url.searchParams.get("pgbouncer") ?? "").toLowerCase();
  if (pgbouncer === "true" || pgbouncer === "1") return true;

  const poolMode = (
    url.searchParams.get("pool_mode") ??
    url.searchParams.get("supavisor_pool_mode") ??
    ""
  ).toLowerCase();
  return poolMode === "transaction";
}

export function assertDirectSessionDatabaseUrl(value, label) {
  const url = parseDatabaseConnectionUrl(value);
  if (!url) {
    throw new Error(`${label} must be a valid PostgreSQL connection URL.`);
  }
  for (const override of ["host", "hostaddr", "port"]) {
    if (url.searchParams.has(override)) {
      throw new Error(
        `${label} must not override host or port through query parameters.`,
      );
    }
  }
  if (url.searchParams.getAll("sslmode").length > 1) {
    throw new Error(`${label} must not specify sslmode more than once.`);
  }
  if (isTransactionPoolingUrl(value)) {
    throw new Error(
      `${label} must use a direct PostgreSQL or session-mode connection; transaction-mode pooling is not accepted.`,
    );
  }
  return url;
}

function isLoopbackHost(hostname) {
  return ["127.0.0.1", "localhost", "[::1]", "::1"].includes(
    hostname.toLowerCase(),
  );
}

export function assertSecureMigrationDatabaseUrl(value, label) {
  const url = assertDirectSessionDatabaseUrl(value, label);
  if (isLoopbackHost(url.hostname)) return url;

  const sslmode = (url.searchParams.get("sslmode") ?? "").toLowerCase();
  if (!["verify-ca", "verify-full"].includes(sslmode)) {
    throw new Error(
      `${label} must include sslmode=verify-ca or verify-full for a non-loopback host.`,
    );
  }
  return url;
}

export function evaluateDirectDatabasePrincipal(
  { sessionUser, currentUser, isSuperuser, bypassRls },
  expectedPrincipal,
) {
  const failures = [];
  if (sessionUser !== expectedPrincipal) {
    failures.push(
      `session_user must be ${expectedPrincipal}; authenticator and role-switched identities are not accepted.`,
    );
  }
  if (currentUser !== expectedPrincipal) {
    failures.push(`current_user must be ${expectedPrincipal}.`);
  }
  if (isSuperuser !== "off" && isSuperuser !== false) {
    failures.push("The connection must not be superuser.");
  }
  if (bypassRls !== false) {
    failures.push("The connection must not have BYPASSRLS.");
  }
  return { ok: failures.length === 0, failures };
}

export function assertDirectDatabasePrincipal(row, expectedPrincipal, label) {
  const result = evaluateDirectDatabasePrincipal(row, expectedPrincipal);
  if (!result.ok) {
    throw new Error(`Unexpected database principal for ${label}: ${result.failures.join(" ")}`);
  }
}
