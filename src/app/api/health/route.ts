import { connection } from "next/server";
import { NextResponse } from "next/server";
import { databaseUrl, getPrisma } from "@/lib/db/prisma";
import { hasLocalBrowser } from "@/lib/testing/environment";

/**
 * Connects and reads the User table, so "database": true is not just "a URL is set". Returns a short, safe state, never
 * the connection string or the driver's message (which can contain the host or user name).
 *   ready          connected and the tables exist
 *   no-tables      connected, but the migrations were not applied (sign-up answers 500 until they are)
 *   unreachable    could not connect: wrong string, host not reachable from here, or SSL needed (?sslmode=require)
 *   not-configured no database URL
 */
async function databaseState(): Promise<{ state: "ready" | "no-tables" | "unreachable" | "not-configured"; code?: string }> {
  if (!databaseUrl()) return { state: "not-configured" };
  try {
    await getPrisma().$queryRaw`SELECT 1 FROM "User" LIMIT 1`;
    return { state: "ready" };
  } catch (error) {
    const code = String((error as { code?: unknown; cause?: { code?: unknown } })?.code ?? (error as { cause?: { code?: unknown } })?.cause?.code ?? "");
    console.error("[health] database check failed", error);
    // P2010 wraps the raw query error; 42P01 is Postgres "relation does not exist"; P2021 is Prisma "table does not exist".
    const missingTable = ["42P01", "P2021"].includes(code) || /does not exist/i.test(error instanceof Error ? error.message : "");
    return { state: missingTable ? "no-tables" : "unreachable", ...(code ? { code } : {}) };
  }
}

/**
 * A setup check for whoever runs the site. It reports only yes or no for each setting, never a value, so it is safe to
 * leave public. Open /api/health to see what the running site can see, without reading server logs.
 */
export async function GET() {
  // Reads the environment of the running server, so it must never be prerendered at build time.
  await connection();
  const key = process.env.PAGESPEED_API_KEY?.trim() ?? "";
  const db = await databaseState();
  return NextResponse.json(
    {
      // A URL is set. databaseStatus says whether it works.
      database: Boolean(databaseUrl()),
      databaseStatus: db,
      appUrl: Boolean(process.env.APP_URL?.trim()),
      email: Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim()),
      audits: {
        // Without a browser the audit runs through PageSpeed Insights and needs the key.
        mode: hasLocalBrowser() ? "local-browser" : "pagespeed",
        keyPresent: key.length > 0,
        // A Google API key starts with "AIza" and is 39 characters. False usually means a copy and paste mistake.
        keyLooksValid: /^AIza[0-9A-Za-z_-]{35}$/.test(key),
        // Names only, never values: variables that look like this one but are spelled differently. A typo in the name
        // (a space, "PAGESPEED_KEY", lower case) is the most common reason the real name is not found.
        similarNames: Object.keys(process.env).filter((name) => /page|speed|google|api.?key/i.test(name) && name !== "PAGESPEED_API_KEY").sort(),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
