export type PostgresConnectionOptions = {
  max: number;
  prepare: false;
  idle_timeout: number;
  max_lifetime: number;
  connect_timeout: number;
};

const DEFAULTS = {
  idleTimeoutSeconds: 20,
  maxLifetimeSeconds: 300,
  connectTimeoutSeconds: 10,
} as const;

function positiveInteger(
  env: Readonly<Record<string, string | undefined>>,
  name: string,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;

  const value = Number(raw);
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(
      `${name} must be an integer between ${minimum} and ${maximum}.`,
    );
  }
  return value;
}

export function buildPostgresConnectionOptions(
  env: Readonly<Record<string, string | undefined>> = process.env,
): PostgresConnectionOptions {
  return {
    max: 1,
    prepare: false,
    idle_timeout: positiveInteger(
      env,
      "DATABASE_IDLE_TIMEOUT_SECONDS",
      DEFAULTS.idleTimeoutSeconds,
      1,
      600,
    ),
    max_lifetime: positiveInteger(
      env,
      "DATABASE_MAX_LIFETIME_SECONDS",
      DEFAULTS.maxLifetimeSeconds,
      30,
      3600,
    ),
    connect_timeout: positiveInteger(
      env,
      "DATABASE_CONNECT_TIMEOUT_SECONDS",
      DEFAULTS.connectTimeoutSeconds,
      1,
      60,
    ),
  };
}
