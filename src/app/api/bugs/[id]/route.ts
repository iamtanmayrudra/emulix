import { NextResponse } from "next/server";
import { readJsonBody } from "@/lib/auth/http";
import { memberCaller, NO_STORE } from "@/lib/api/member";
import { deleteBug, getBug, updateBug } from "@/lib/bugs/store";

type Props = { params: Promise<{ id: string }> };

const NOT_FOUND = { error: "not_found", message: "That bug was not found." };

/** One saved bug with its full capture, screenshot included. */
export async function GET(_request: Request, { params }: Props) {
  const caller = await memberCaller("GET /api/bugs/:id", "Sign in to open a saved bug.");
  if (caller.response) return caller.response;
  const { id } = await params;
  const bug = getBug(caller.user.id, id);
  if (!bug) return NextResponse.json(NOT_FOUND, { status: 404 });
  return NextResponse.json({ bug }, { headers: NO_STORE });
}

/** Marks a bug open or resolved, or edits its title and notes. */
export async function PATCH(request: Request, { params }: Props) {
  const caller = await memberCaller("PATCH /api/bugs/:id", "Sign in to edit a saved bug.");
  if (caller.response) return caller.response;
  const { id } = await params;
  const body = await readJsonBody(request);
  const bug = updateBug(caller.user.id, id, { status: body.status, title: body.title, description: body.description });
  if (!bug) return NextResponse.json(NOT_FOUND, { status: 404 });
  return NextResponse.json({ bug });
}

/** Deletes a saved bug. */
export async function DELETE(_request: Request, { params }: Props) {
  const caller = await memberCaller("DELETE /api/bugs/:id", "Sign in to delete a saved bug.");
  if (caller.response) return caller.response;
  const { id } = await params;
  if (!deleteBug(caller.user.id, id)) return NextResponse.json(NOT_FOUND, { status: 404 });
  return NextResponse.json({ ok: true });
}
