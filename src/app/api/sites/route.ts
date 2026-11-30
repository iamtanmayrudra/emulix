import { NextResponse } from "next/server";
import { rateLimited, readJsonBody, stringField } from "@/lib/auth/http";
import { memberCaller, NO_STORE } from "@/lib/api/member";
import { addSite, listSites } from "@/lib/sites/store";

/** The signed-in user's saved sites, newest first. */
export async function GET() {
  const caller = await memberCaller("GET /api/sites", "Sign in to see your saved sites.");
  if (caller.response) return caller.response;
  return NextResponse.json({ sites: listSites(caller.user.id) }, { headers: NO_STORE });
}

/** Saves an address. Saving one that is already saved returns it unchanged. */
export async function POST(request: Request) {
  const caller = await memberCaller("POST /api/sites", "Sign in to save a site.");
  if (caller.response) return caller.response;

  const limited = rateLimited(`sites:${caller.user.id}`, 120, 60 * 60 * 1000);
  if (limited) return limited;

  const body = await readJsonBody(request);
  const result = addSite(caller.user.id, { url: stringField(body, "url"), name: stringField(body, "name") });
  if (!result.ok) {
    return NextResponse.json({ error: result.code, message: result.reason }, { status: result.code === "limit_reached" ? 409 : 400 });
  }
  return NextResponse.json({ site: result.site, created: result.created }, { status: result.created ? 201 : 200 });
}
