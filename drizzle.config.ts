import { defineConfig } from "drizzle-kit";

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
