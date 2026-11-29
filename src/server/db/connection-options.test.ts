import { describe, expect, it } from "vitest";
import { buildPostgresConnectionOptions } from "./connection-options";

describe("PostgreSQL connection options", () => {
  it("uses serverless-safe defaults without enabling prepared statements", () => {
    expect(buildPostgresConnectionOptions({})).toEqual({
      max: 1,
      prepare: false,
      idle_timeout: 20,
      max_lifetime: 300,
      connect_timeout: 10,
    });
  });

  it("allows explicitly configured lifecycle values within bounds", () => {
    expect(
      buildPostgresConnectionOptions({
        DATABASE_IDLE_TIMEOUT_SECONDS: "30",
        DATABASE_MAX_LIFETIME_SECONDS: "600",
        DATABASE_CONNECT_TIMEOUT_SECONDS: "15",
      }),
    ).toEqual({
      max: 1,
      prepare: false,
      idle_timeout: 30,
      max_lifetime: 600,
      connect_timeout: 15,
    });
  });

  it.each([
    ["DATABASE_IDLE_TIMEOUT_SECONDS", "0"],
    ["DATABASE_IDLE_TIMEOUT_SECONDS", "1.5"],
    ["DATABASE_MAX_LIFETIME_SECONDS", "29"],
    ["DATABASE_CONNECT_TIMEOUT_SECONDS", "61"],
    ["DATABASE_IDLE_TIMEOUT_SECONDS", "not-a-number"],
  ])("fails closed for invalid %s=%s", (name, value) => {
    expect(() => buildPostgresConnectionOptions({ [name]: value })).toThrow(name);
  });
});
