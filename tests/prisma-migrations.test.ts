import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PrismaPGlite } from "pglite-prisma-adapter";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "../src/generated/prisma/client";
import { DevelopmentMailer } from "../src/lib/auth/mailer";
import { PrismaAuthStore } from "../src/lib/auth/prisma-store";
import { AuthFailure, createAuthService } from "../src/lib/auth/service";

/**
 * Runs every SQL file in prisma/migrations in order on a real Postgres (PGlite), the way `prisma migrate deploy` does on
 * a fresh database, then signs up and signs in through the real auth service. This is the case that failed on a new host
 * when the tables did not exist.
 */
const DIR = "prisma/migrations";

let pg: PGlite;
let prisma: PrismaClient;

beforeAll(async () => {
  pg = new PGlite();
  for (const folder of readdirSync(DIR, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()) {
    await pg.exec(readFileSync(`${DIR}/${folder}/migration.sql`, "utf8"));
  }
  prisma = new PrismaClient({ adapter: new PrismaPGlite(pg) });
});

afterAll(async () => {
  await prisma.$disconnect();
  await pg.close();
});

function service() {
  return createAuthService({
    store: new PrismaAuthStore(prisma),
    mailer: new DevelopmentMailer({ log: false }),
    appUrl: () => "http://test.local",
  });
}

describe("Prisma migrations on a fresh database", () => {
  it("name every migration folder <timestamp>_<slug>", () => {
    for (const entry of readdirSync(DIR, { withFileTypes: true }).filter((e) => e.isDirectory())) {
      expect(entry.name).toMatch(/^\d+_[a-z0-9_-]+$/);
    }
  });

  it("create tables that accept a sign-up and a sign-in", async () => {
    const auth = service();
    await auth.signUp({ email: "ana@example.com", name: "Ana", password: "correct horse battery" });
    const result = await auth.login({ email: "ana@example.com", password: "correct horse battery" });
    expect(result.user.email).toBe("ana@example.com");
    expect(result.user.subscription).toBeUndefined();
  });

  it("refuse a wrong password", async () => {
    await expect(service().login({ email: "ana@example.com", password: "not the password" })).rejects.toBeInstanceOf(AuthFailure);
  });
});
