import { createHmac, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import type { CurrentEmployee } from "@/server/auth/staff";
import type { DbTransaction } from "@/server/db/transaction";

export type StaffWriteOperation =
  | "employee.provision"
  | "employee.update"
  | "employee.set_status"
  | "employee.reactivate"
  | "employee.record_session_revocation"
  | "employee.assign_role"
  | "employee.revoke_role"
  | "employee.assign_department"
  | "employee.revoke_department";

type StaffWriteResult = {
  employeeId?: string;
  action?: "noop" | "deactivated" | "reactivate";
  clerkUserId?: string;
  roleKey?: string;
  departmentId?: string;
  succeeded?: boolean;
};

type PayloadOptions = {
  keyId: string;
  keyHex: string;
  now?: Date;
  nonce?: string;
};

const RESERVED_FIELDS = new Set([
  "version",
  "purpose",
  "operation",
  "key_id",
  "nonce",
  "issued_at",
  "expires_at",
  "actor_employee_id",
  "actor_clerk_sub",
]);

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.trim().length === 0) {
    throw new Error(`${name} is not configured.`);
  }
  return value;
}

function parseKeyHex(keyHex: string): Buffer {
  if (!/^[0-9a-f]{64}$/.test(keyHex)) {
    throw new Error("STAFF_WRITE_SIGNING_KEY must be a 32-byte lowercase hex value.");
  }
  return Buffer.from(keyHex, "hex");
}

export function buildStaffWritePayload(
  actor: Pick<CurrentEmployee, "id" | "clerkUserId">,
  operation: StaffWriteOperation,
  fields: Record<string, unknown>,
  options: PayloadOptions,
): { payload: string; mac: string } {
  for (const key of Object.keys(fields)) {
    if (RESERVED_FIELDS.has(key)) {
      throw new Error(`Reserved staff-write field is not allowed: ${key}.`);
    }
  }
  const now = options.now ?? new Date();
  const payload = JSON.stringify({
    ...fields,
    version: 1,
    purpose: "staff-write",
    operation,
    key_id: options.keyId,
    nonce: options.nonce ?? randomBytes(32).toString("hex"),
    issued_at: now.toISOString(),
    expires_at: new Date(now.getTime() + 120_000).toISOString(),
    actor_employee_id: actor.id,
    actor_clerk_sub: actor.clerkUserId,
  });
  const mac = createHmac("sha256", parseKeyHex(options.keyHex))
    .update(payload, "utf8")
    .digest("hex");
  return { payload, mac };
}

export async function staffWrite(
  tx: DbTransaction,
  actor: CurrentEmployee,
  operation: StaffWriteOperation,
  fields: Record<string, unknown>,
): Promise<StaffWriteResult> {
  const { payload, mac } = buildStaffWritePayload(actor, operation, fields, {
    keyId: requiredEnv("STAFF_WRITE_KEY_ID"),
    keyHex: requiredEnv("STAFF_WRITE_SIGNING_KEY"),
  });
  const result = await tx.execute(
    sql`select dhoip.staff_write(${payload}, ${mac}) as result`,
  );
  const rows = Array.isArray(result)
    ? result
    : Array.isArray((result as { rows?: unknown[] }).rows)
      ? (result as { rows: unknown[] }).rows
      : [];
  const first = rows[0] as { result?: StaffWriteResult } | undefined;
  if (!first?.result) {
    throw new Error("The controlled staff write did not return a result.");
  }
  return first.result;
}
