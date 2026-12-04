import { NextResponse } from "next/server";
import { getRateLimiter } from "./rate-limit";
import { EmailDeliveryError } from "../email/types";
import { AuthFailure, type AuthErrorCode } from "./service";

const STATUS_BY_CODE: Record<AuthErrorCode, number> = {
  invalid_input: 400,
  weak_password: 400,
  invalid_token: 400,
  invalid_credentials: 401,
  account_locked: 429,
};

export type DatabaseHint = "db_not_configured" | "db_no_tables" | "db_unreachable";

/**
 * Names the likely database problem behind an unexpected error, or null when it does not look like one. The hint is a
 * fixed word, never the driver's message (which can hold a host or user name), so it is safe to send to the browser. It
 * lets whoever runs the site read the cause in the Network tab without access to the server log.
 */
export function databaseHint(error: unknown): DatabaseHint | null {
  const parts: string[] = [];
  for (let current: unknown = error, depth = 0; current && depth < 4; depth++) {
    const e = current as { code?: unknown; message?: unknown; cause?: unknown };
    if (e.code) parts.push(String(e.code));
    if (typeof e.message === "string") parts.push(e.message);
    current = e.cause;
  }
  const text = parts.join(" ");
  if (/DATABASE_URL is not set/i.test(text)) return "db_not_configured";
  if (/(42P01|P2021)|relation .* does not exist|table .* does not exist/i.test(text)) return "db_no_tables";
  if (/(P1000|P1001|P1002|P1017|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ECONNRESET|28P01|28000)|password authentication|SSL|self[- ]signed|no pg_hba|Can't reach database|terminating connection|timeout/i.test(text)) {
    return "db_unreachable";
  }
  return null;
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await request.json();
    return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function stringField(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  return typeof value === "string" ? value : "";
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof AuthFailure) {
    return NextResponse.json(
      { error: error.code, message: error.message },
      { status: STATUS_BY_CODE[error.code] },
    );
  }
  // The provider refused or could not be reached. The details are in the server log and the email log, never in the response.
  if (error instanceof EmailDeliveryError) {
    return NextResponse.json(
      { error: "email_failed", message: "Unable to send email. Try again in a few minutes." },
      { status: 502 },
    );
  }
  console.error("[auth] unexpected error", error);
  const hint = databaseHint(error);
  return NextResponse.json(
    { error: "server_error", message: "Something went wrong. Try again.", ...(hint ? { hint } : {}) },
    { status: 500 },
  );
}

/** Returns a 429 response when the key is over its limit; null when the request may continue. */
export function rateLimited(key: string, limit: number, windowMs: number): NextResponse | null {
  if (getRateLimiter().consume(key, limit, windowMs)) return null;
  return NextResponse.json(
    { error: "rate_limited", message: "Too many requests. Wait a few minutes and try again." },
    { status: 429 },
  );
}
