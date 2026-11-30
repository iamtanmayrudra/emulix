import { NextResponse } from "next/server";
import { readJsonBody, stringField } from "@/lib/auth/http";
import { memberCaller } from "@/lib/api/member";
import { removeSite, renameSite } from "@/lib/sites/store";

type Props = { params: Promise<{ id: string }> };

/** Renames a saved site. */
export async function PATCH(request: Request, { params }: Props) {
  const caller = await memberCaller("PATCH /api/sites/:id", "Sign in to edit a saved site.");
  if (caller.response) return caller.response;
  const { id } = await params;
  const site = renameSite(caller.user.id, id, stringField(await readJsonBody(request), "name"));
  if (!site) return NextResponse.json({ error: "not_found", message: "That saved site was not found, or the name is empty." }, { status: 404 });
  return NextResponse.json({ site });
}

/** Removes a saved site. */
export async function DELETE(_request: Request, { params }: Props) {
  const caller = await memberCaller("DELETE /api/sites/:id", "Sign in to remove a saved site.");
  if (caller.response) return caller.response;
  const { id } = await params;
  if (!removeSite(caller.user.id, id)) {
    return NextResponse.json({ error: "not_found", message: "That saved site was not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
