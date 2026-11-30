import { NextResponse } from "next/server";
import { rateLimited, readJsonBody } from "@/lib/auth/http";
import { memberCaller, NO_STORE } from "@/lib/api/member";
import { listBugs, saveBug } from "@/lib/bugs/store";

const MAX_BODY_BYTES = 6_000_000;

/** The signed-in user's saved bugs, newest first. Screenshots are left out; open a bug to get its image. */
export async function GET() {
  const caller = await memberCaller("GET /api/bugs", "Sign in to see your saved bugs.");
  if (caller.response) return caller.response;
  return NextResponse.json({ bugs: listBugs(caller.user.id) }, { headers: NO_STORE });
}

/** Saves a bug capture, with the tester's title and notes, to the account. */
export async function POST(request: Request) {
  const caller = await memberCaller("POST /api/bugs", "Sign in to save a bug.");
  if (caller.response) return caller.response;

  const limited = rateLimited(`bug-save:${caller.user.id}`, 60, 60 * 60 * 1000);
  if (limited) return limited;

  // A capture is a screenshot of at most about 4 MB plus text. Refuse a far larger body before reading it.
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "too_large", message: "That capture is too large to save." }, { status: 413 });
  }

  const body = await readJsonBody(request);
  const result = saveBug(caller.user.id, { capture: body.capture, title: body.title, description: body.description });
  if (!result.ok) {
    return NextResponse.json({ error: result.code, message: result.reason }, { status: result.code === "limit_reached" ? 409 : 400 });
  }
  return NextResponse.json({ bug: result.bug }, { status: 201 });
}
