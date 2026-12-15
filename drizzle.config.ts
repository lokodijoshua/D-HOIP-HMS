import { defineConfig } from "drizzle-kit";

const args = process.argv.slice(2);
const directDatabaseCommand = args.includes("migrate") || args.includes("push");

if (directDatabaseCommand) {
  throw new Error(
    "Direct drizzle-kit migrate/push is disabled. Use npm run db:migrate (scripts/db/migrate.mjs) for the approved migration runner.",
  );
}

const databaseUrl = process.env.MIGRATION_DATABASE_URL;

if (!databaseUrl) {
  throw new Error(
    "MIGRATION_DATABASE_URL must be configured for Drizzle migrations.",
  );
}

if (process.env.DATABASE_URL && databaseUrl === process.env.DATABASE_URL) {
  throw new Error(
    "MIGRATION_DATABASE_URL must differ from the runtime DATABASE_URL.",
  );
}

export default defineConfig({
  schema: "./src/server/db/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: databaseUrl },
  schemaFilter: ["dhoip"],
  strict: true,
  verbose: true,
});
