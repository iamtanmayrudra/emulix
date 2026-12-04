// Container entrypoint: apply database migrations, then start Next.
//
// Why: a fresh Postgres has no tables, so every sign-up and sign-in answers "Something went wrong" (HTTP 500).
// Running `prisma migrate deploy` before the server starts makes a new deployment ready without a manual step.
// It is safe to repeat: Prisma only applies migrations that are not recorded yet.
//
// A failed migration does not stop the server. The site still starts so /api/health can show what is wrong,
// and the reason is printed here in the host's log.
import { spawn, spawnSync } from "node:child_process";

const url = (process.env.DATABASE_URL || process.env.NETLIFY_DB_URL || process.env.NETLIFY_DATABASE_URL || "").trim();

if (!url) {
  console.warn("[start] DATABASE_URL is not set. Accounts will be kept in memory only. See docs/DEPLOY_SERVER.md.");
} else if (process.env.SKIP_DB_MIGRATE === "1") {
  console.log("[start] SKIP_DB_MIGRATE=1, so migrations are not applied.");
} else {
  console.log("[start] Applying database migrations...");
  const result = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    stdio: "inherit",
    // prisma.config.ts reads DATABASE_URL only, so pass the fallback names through under that name.
    env: { ...process.env, DATABASE_URL: url },
  });
  if (result.status === 0) {
    console.log("[start] Database is up to date.");
  } else {
    console.error(
      `[start] Migrations FAILED (exit ${result.status ?? result.signal}). The site will start, but sign-up and sign-in will not work until this is fixed. ` +
        "Check that DATABASE_URL is correct and reachable from this host (add ?sslmode=require if the database needs SSL). Open /api/health for the current state.",
    );
  }
}

const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "0.0.0.0"], { stdio: "inherit" });
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => next.kill(signal));
next.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
