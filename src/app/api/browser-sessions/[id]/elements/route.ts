import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/auth/http";
import { getCurrentUser } from "@/lib/auth/runtime";
import { effectiveSubscription, platformGate } from "@/lib/org/runtime";
import { BrowserSessionFailure, getElementDetails, getElements } from "@/lib/testing/browser-sessions";
import { planForUser } from "@/lib/testing/jobs";

type Props = { params: Promise<{ id: string }> };

const NO_STORE = { "Cache-Control": "private, no-store" };

function numberParam(value: string | null): number {
  return value === null || value.trim() === "" ? Number.NaN : Number(value);
}

/**
 * The live page's DOM, for the DevTools Elements tab. Elements is part of DevTools, a Pro feature, so the plan is checked
 * here on every request. With no query it returns the tree. With `?path=0.1.3` it returns that element's details, and with
 * `?x=0.4&y=0.2` the details of the element at that point of the screen, which is how "Select an element" picks one.
 * Read-only: nothing here can change the page.
 */
export async function GET(request: Request, { params }: Props) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "unauthorized", message: "Sign in to use DevTools." }, { status: 401 });
  }
  const blocked = await platformGate(user, "GET /api/browser-sessions/:id/elements");
  if (blocked) return blocked;

  if (planForUser(effectiveSubscription(user)) !== "pro") {
    return NextResponse.json(
      { error: "plan_required", message: "DevTools is available on Pro. Upgrade to inspect the page's elements.", upgradeUrl: "/checkout" },
      { status: 403, headers: NO_STORE },
    );
  }

  const { id } = await params;
  const query = new URL(request.url).searchParams;
  try {
    const path = query.get("path");
    if (path !== null) {
      return NextResponse.json({ element: await getElementDetails(user.id, id, { path }) }, { headers: NO_STORE });
    }
    if (query.has("x") || query.has("y")) {
      const element = await getElementDetails(user.id, id, { x: numberParam(query.get("x")), y: numberParam(query.get("y")) });
      return NextResponse.json({ element }, { headers: NO_STORE });
    }
    const snapshot = await getElements(user.id, id);
    // A short fingerprint of the tree. The tab sends the one it has as ?known=, and a page that has not changed answers
    // with a few bytes instead of the whole tree, which on a large page is hundreds of kilobytes every few seconds.
    const hash = createHash("sha1").update(JSON.stringify(snapshot)).digest("hex").slice(0, 16);
    if (query.get("known") === hash) return NextResponse.json({ unchanged: true, hash }, { headers: NO_STORE });
    return NextResponse.json({ snapshot, hash }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof BrowserSessionFailure) {
      const status = error.code === "not_found" ? 404 : error.code === "invalid_input" ? 400 : 409;
      return NextResponse.json({ error: error.code, message: error.message }, { status });
    }
    return errorResponse(error);
  }
}
