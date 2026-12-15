#!/usr/bin/env node

import fs from "node:fs";
import postgres from "postgres";
import {
  assertDirectDatabasePrincipal,
  assertDirectSessionDatabaseUrl,
} from "../db/database-connection-policy.mjs";
import {
  buildAttestationPayload,
  safeError,
  sha256Hex,
  signAttestation,
  validateClerkUser,
  validateIssuanceEnv,
  verifyClerkInstanceBinding,
} from "./issuance-core.mjs";
import { assertProvisioningRole } from "./role-preflight.mjs";
import { assertTokenDestinationAvailable, publishTokenFile } from "./token-file.mjs";

const EXPECTED_PRINCIPAL = "dhoip_provisioning_issuer";

function parseArgs(argv) {
  const modes = ["--preflight", "--issue"];
  const found = argv.filter((arg) => modes.includes(arg));
  const unknown = argv.filter((arg) => arg.startsWith("--") && !modes.includes(arg));
  if (found.length !== 1 || unknown.length > 0) {
    throw new Error("Usage: issue-second-admin-receipt.mjs --preflight | --issue");
  }
  return found[0];
}

function sslConfig(env) {
  const mode = env.PGSSLMODE;
  if (mode === "disable") {
    if (env.DHOIP_ALLOW_INSECURE_LOCAL_DB !== "yes") {
      throw new Error(
        "PGSSLMODE=disable requires DHOIP_ALLOW_INSECURE_LOCAL_DB=yes and is for isolated local databases only.",
      );
    }
    return false;
  }
  if (mode === "verify-full" || mode === "verify-ca") {
    return {
      rejectUnauthorized: true,
      ca: env.PGSSLROOTCERT ? fs.readFileSync(env.PGSSLROOTCERT) : undefined,
    };
  }
  throw new Error(
    "PGSSLMODE must be verify-full or verify-ca; encrypted-but-unauthenticated require is not accepted.",
  );
}

async function assertPrincipal(sql) {
  const [row] = await sql`
    select session_user::text as session_user,
           current_user::text as current_user,
           current_setting('is_superuser') as is_superuser,
           (select rolbypassrls from pg_roles where rolname = current_user) as bypass_rls
  `;
  assertDirectDatabasePrincipal(
    {
      sessionUser: row.session_user,
      currentUser: row.current_user,
      isSuperuser: row.is_superuser,
      bypassRls: row.bypass_rls,
    },
    EXPECTED_PRINCIPAL,
    "the issuer connection",
  );
}

async function verifyProductionClerkUser(values, fetchImpl = fetch) {
  const response = await fetchImpl(
    `https://api.clerk.com/v1/users/${encodeURIComponent(values.targetClerkUserId)}`,
    {
      headers: { Authorization: `Bearer ${values.clerkSecret}` },
      signal: AbortSignal.timeout(15_000),
    },
  );
  if (!response.ok) {
    throw new Error("Clerk identity verification failed.");
  }
  const user = await response.json();
  const validation = validateClerkUser(user, values.targetClerkUserId);
  if (!validation.ok) {
    throw new Error(`Clerk identity is not eligible: ${validation.failures.join(" ")}`);
  }
  return validation.value;
}

async function main() {
  const mode = parseArgs(process.argv.slice(2));
  const requireAuthorization = mode === "--issue";
  const inputs = validateIssuanceEnv(process.env, {
    requireAuthorization,
    requireTokenFile: requireAuthorization,
  });

  if (!inputs.ok) {
    process.stdout.write(
      `${JSON.stringify(
        {
          result: "FAIL",
          mode: mode.replace(/^--/, ""),
          checks: inputs.checks,
          message: "Required issuer inputs are missing or invalid; no Clerk or database action was taken.",
        },
        null,
        2,
      )}\n`,
    );
    process.exitCode = 1;
    return;
  }

  const instanceBinding = await verifyClerkInstanceBinding({
    secretKey: inputs.values.clerkSecret,
    publishableKey: inputs.values.publishableKey,
  });
  if (!instanceBinding.ok) {
    throw new Error(
      `Clerk instance binding failed: ${instanceBinding.failures.join(" ")}`,
    );
  }

  const verified = await verifyProductionClerkUser(inputs.values);
  if (inputs.values.tokenFile) {
    assertTokenDestinationAvailable(inputs.values.tokenFile);
  }

  assertDirectSessionDatabaseUrl(
    inputs.values.databaseUrl,
    "PROVISIONING_ISSUER_DATABASE_URL",
  );
  const sql = postgres(inputs.values.databaseUrl, {
    max: 1,
    prepare: false,
    ssl: sslConfig(process.env),
    connect_timeout: 10,
  });

  try {
    await assertPrincipal(sql);
    await assertProvisioningRole(sql, EXPECTED_PRINCIPAL, "the issuer connection");

    if (mode === "--preflight") {
      process.stdout.write(
        `${JSON.stringify(
          {
            result: "PASS",
            mode: "preflight",
            identity: "verified",
            instance: "verified",
            database: "verified",
          },
          null,
          2,
        )}\n`,
      );
      return;
    }

    const payload = buildAttestationPayload({
      ...inputs.values,
      ...verified,
      derivedClerkInstance: instanceBinding.frontendApiHost,
    });
    const mac = signAttestation(payload, inputs.values.attestationKey);
    const [row] = await sql`
      select *
      from dhoip.issue_system_admin_receipt(${payload}, ${mac})
    `;
    if (!row?.out_receipt_id || !row?.out_receipt_token) {
      throw new Error("The issuance function did not return a receipt and token.");
    }
    let tokenPath;
    try {
      tokenPath = publishTokenFile(inputs.values.tokenFile, row.out_receipt_token);
    } catch (publicationError) {
      const tokenHash = sha256Hex(row.out_receipt_token);
      let voided = false;
      try {
        await sql`select dhoip.void_system_admin_receipt(${tokenHash}, 'token publication failed')`;
        voided = true;
      } catch {
        voided = false;
      }
      throw new Error(
        voided
          ? `Token publication failed; receipt ${row.out_receipt_id} was voided.`
          : `Token publication failed; receipt ${row.out_receipt_id} must be voided manually by the issuer with token hash ${tokenHash}.`,
      );
    }
    process.stdout.write(
      `${JSON.stringify(
        {
          result: "PASS",
          mode: "issue",
          receiptId: row.out_receipt_id,
          tokenFile: tokenPath,
          identity: "verified",
          instance: "verified",
        },
        null,
        2,
      )}\n`,
    );
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((error) => {
  process.stderr.write(
    `${JSON.stringify({ result: "FAIL", error: safeError(error) }, null, 2)}\n`,
  );
  process.exitCode = 1;
});
