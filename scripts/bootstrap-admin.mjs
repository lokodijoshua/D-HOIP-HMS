import postgres from "postgres";
import { bootstrapFirstAdmin, verifyClerkUser } from "./bootstrap-admin-core.mjs";

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required.`);
  }
  return value;
}

async function main() {
  const databaseUrl = required("BOOTSTRAP_DATABASE_URL");
  const clerkUserId = required("BOOTSTRAP_CLERK_USER_ID");
  const clerkSecret = required("CLERK_SECRET_KEY");
  const employeeNumber = required("BOOTSTRAP_EMPLOYEE_NUMBER");
  if (!/^user_[A-Za-z0-9_-]+$/.test(clerkUserId)) {
    throw new Error("BOOTSTRAP_CLERK_USER_ID is not a valid Clerk user identifier.");
  }

  const clerk = await verifyClerkUser(clerkUserId, clerkSecret);
  const sql = postgres(databaseUrl, { max: 1, prepare: false });
  try {
    await bootstrapFirstAdmin(sql, clerk, employeeNumber);
    process.stdout.write("First administrator provisioned.\n");
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Bootstrap failed."}\n`);
  process.exitCode = 1;
});
