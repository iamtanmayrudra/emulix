import { describe, expect, it } from "vitest";
import { databaseHint } from "@/lib/auth/http";

describe("databaseHint", () => {
  it("recognises a missing table, however the driver wraps it", () => {
    expect(databaseHint({ code: "P2021", message: "The table `public.User` does not exist" })).toBe("db_no_tables");
    expect(databaseHint(new Error("query failed", { cause: { code: "42P01", message: 'relation "User" does not exist' } }))).toBe("db_no_tables");
  });

  it("recognises an unreachable or refused database", () => {
    expect(databaseHint(new Error("connect ECONNREFUSED 127.0.0.1:5432"))).toBe("db_unreachable");
    expect(databaseHint({ code: "P1001", message: "Can't reach database server" })).toBe("db_unreachable");
    expect(databaseHint(new Error("password authentication failed for user x"))).toBe("db_unreachable");
    expect(databaseHint(new Error("self-signed certificate in certificate chain"))).toBe("db_unreachable");
  });

  it("recognises a missing connection string", () => {
    expect(databaseHint(new Error("DATABASE_URL is not set."))).toBe("db_not_configured");
  });

  it("returns null for anything else, and never repeats the driver message", () => {
    expect(databaseHint(new Error("boom"))).toBeNull();
    expect(databaseHint(null)).toBeNull();
  });
});
