#!/usr/bin/env node

import fs from "node:fs";
import postgres from "postgres";
import {
  assertDirectDatabasePrincipal,
  assertDirectSessionDatabaseUrl,
} from "../db/database-connection-policy.mjs";
import {
  evaluateProvisionerPreflight,
  isValidReceiptToken,
  safeError,
  sha256Hex,
  validateProvisionerEnv,
} from "./provisioning-core.mjs";
import { assertProvisioningRole } from "./role-preflight.mjs";

const EXPECTED_PRINCIPAL = "dhoip_provisioner";

function parseArgs(argv) {
  const modes = ["--preflight", "--apply"];
  const found = argv.filter((arg) => modes.includes(arg));
  const unknown = argv.filter((arg) => arg.startsWith("--") && !modes.includes(arg));
  if (found.length !== 1 || unknown.length > 0) {
    throw new Error("Usage: provision-second-admin.mjs --preflight | --apply");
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
    "the provisioner connection",
  );
}

function readTokenHash(tokenFile) {
  const token = fs.readFileSync(tokenFile, "utf8").trim();
  if (!isValidReceiptToken(token)) {
    throw new Error("The receipt token file does not contain a valid one-time token.");
  }
  return sha256Hex(token);
}

async function main() {
  const mode = parseArgs(process.argv.slice(2));
  const requireAuthorization = mode === "--apply";
  const inputs = validateProvisionerEnv(process.env, { requireAuthorization });

  if (!inputs.ok) {
    process.stdout.write(
      `${JSON.stringify(
        {
          result: "FAIL",
          mode: mode.replace(/^--/, ""),
          checks: inputs.checks,
          message: "Required provisioner inputs are missing or invalid; no database action was taken.",
        },
        null,
        2,
      )}\n`,
    );
    process.exitCode = 1;
    return;
  }

  const tokenHash = readTokenHash(inputs.values.tokenFile);
  assertDirectSessionDatabaseUrl(
    inputs.values.databaseUrl,
    "PROVISIONER_DATABASE_URL",
  );
  const sql = postgres(inputs.values.databaseUrl, {
    max: 1,
    prepare: false,
    ssl: sslConfig(process.env),
    connect_timeout: 10,
  });

  try {
    await assertPrincipal(sql);
    await assertProvisioningRole(
      sql,
      EXPECTED_PRINCIPAL,
      "the provisioner connection",
    );

    if (mode === "--preflight") {
      const [status] = await sql`
        select *
        from dhoip.provisioning_receipt_status(${tokenHash})
      `;
      const gate = evaluateProvisionerPreflight({
        status,
        receiptId: inputs.values.expectedReceiptId,
        employeeNumber: inputs.values.expectedEmployeeNumber,
      });
      if (!gate.ok) {
        process.stdout.write(
          `${JSON.stringify(
            {
              result: "FAIL",
              mode: "preflight",
              found: Boolean(status?.out_found),
              state: gate.state,
              message: gate.failures.join(" "),
            },
            null,
            2,
          )}\n`,
        );
        process.exitCode = 1;
        return;
      }
      process.stdout.write(
        `${JSON.stringify(
          {
            result: "PASS",
            mode: "preflight",
            found: true,
            state: gate.state,
            receiptId: gate.receiptId,
          },
          null,
          2,
        )}\n`,
      );
      return;
    }

    const row = await sql.begin(async (tx) => {
      const [status] = await tx`
        select *
        from dhoip.provisioning_receipt_status(${tokenHash})
      `;
      const gate = evaluateProvisionerPreflight({
        status,
        receiptId: inputs.values.expectedReceiptId,
        employeeNumber: inputs.values.expectedEmployeeNumber,
      });
      if (!gate.ok) {
        throw new Error(`Receipt preflight failed: ${gate.failures.join(" ")}`);
      }
      const [provisioned] = await tx`
        select *
        from dhoip.provision_system_admin(${tokenHash})
      `;
      return provisioned;
    });
    if (!row?.out_employee_id || !row?.out_audit_event_id) {
      throw new Error("The provisioning function did not return an employee and audit event.");
    }
    try {
      fs.unlinkSync(inputs.values.tokenFile);
    } catch {
      // Consumption succeeded; retain the success result if cleanup cannot run.
    }
    process.stdout.write(
      `${JSON.stringify(
        {
          result: "PASS",
          mode: "apply",
          employeeId: row.out_employee_id,
          auditEventId: row.out_audit_event_id,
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
