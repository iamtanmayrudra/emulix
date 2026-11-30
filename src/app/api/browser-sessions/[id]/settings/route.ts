import { NextResponse } from "next/server";
import { errorResponse, rateLimited, readJsonBody } from "@/lib/auth/http";
import { getCurrentUser } from "@/lib/auth/runtime";
import { effectiveSubscription, platformGate } from "@/lib/org/runtime";
import { BrowserSessionFailure, updateBrowserSession, type SessionChange } from "@/lib/testing/browser-sessions";
import { planForUser } from "@/lib/testing/jobs";
import { isNetworkId } from "@/lib/testing/network";

type Props = { params: Promise<{ id: string }> };

const MAX_CHANGES_PER_HOUR = 600;

const STATUS_BY_CODE: Record<BrowserSessionFailure["code"], number> = {
  invalid_url: 400,
  unknown_profile: 400,
  plan_required: 403,
  concurrency_limit: 429,
  unsafe_target: 400,
  invalid_input: 400,
  launch_failed: 503,
  not_found: 404,
  input_failed: 409,
  capture_failed: 409,
  unsupported: 400,
};

/**
 * Rotates the live device and sets its network conditions. Both are Pro features, so the plan is checked here on every
 * request. Send `landscape` (true or false), `network` (one of the preset names), or both.
 */
export async function POST(request: Request, { params }: Props) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "unauthorized", message: "Sign in to change this browser." }, { status: 401 });
  }
  const blocked = await platformGate(user, "POST /api/browser-sessions/:id/settings");
  if (blocked) return blocked;

  const limited = rateLimited(`browser-settings:${user.id}`, MAX_CHANGES_PER_HOUR, 60 * 60 * 1000);
  if (limited) return limited;

  const body = await readJsonBody(request);
  const change: SessionChange = {};
  if (body.landscape !== undefined) {
    if (typeof body.landscape !== "boolean") {
      return NextResponse.json({ error: "invalid_input", message: "Rotation must be true or false." }, { status: 400 });
    }
    change.landscape = body.landscape;
  }
  if (body.network !== undefined) {
    if (!isNetworkId(body.network)) {
      return NextResponse.json({ error: "invalid_input", message: "Choose one of the listed networks." }, { status: 400 });
    }
    change.network = body.network;
  }

  const { id } = await params;
  try {
    const session = await updateBrowserSession(user.id, id, planForUser(effectiveSubscription(user)), change);
    return NextResponse.json({ session }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof BrowserSessionFailure) {
      return NextResponse.json(
        { error: error.code, message: error.message, ...(error.code === "plan_required" ? { upgradeUrl: "/checkout" } : {}) },
        { status: STATUS_BY_CODE[error.code] },
      );
    }
    return errorResponse(error);
  }
}
