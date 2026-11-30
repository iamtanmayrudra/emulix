import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/runtime";
import { platformGate } from "@/lib/org/runtime";
import type { UserRecord } from "@/lib/auth/store";

type Caller = { user: UserRecord; response?: undefined } | { user?: undefined; response: NextResponse };

/**
 * The signed-in member making an API request, or the response to send instead. A super admin and a member without a seat
 * are refused, because these routes hold a member's own work. `detail` is what the denial log records.
 */
export async function memberCaller(detail: string, signedOutMessage = "Sign in to continue."): Promise<Caller> {
  const user = await getCurrentUser();
  if (!user) {
    return { response: NextResponse.json({ error: "unauthorized", message: signedOutMessage }, { status: 401 }) };
  }
  const blocked = await platformGate(user, detail);
  if (blocked) return { response: blocked };
  return { user };
}

export const NO_STORE = { "Cache-Control": "private, no-store" } as const;
