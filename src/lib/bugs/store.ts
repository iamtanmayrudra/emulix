import { MAX_BUG_DESCRIPTION_LENGTH, MAX_BUG_TITLE_LENGTH, type BugCapture } from "@/lib/testing/bug-report";

/**
 * Bugs a tester saved from a live session. Development storage is in memory and lost on restart, like the other stores.
 * The capture arrives from the browser, so it is rebuilt field by field with a cap on every length instead of being kept as sent.
 */

export type BugStatus = "open" | "resolved";

export type SavedBug = {
  id: string;
  title: string;
  description: string;
  status: BugStatus;
  savedAt: string;
  resolvedAt: string | null;
  capture: BugCapture;
};

/** What the list shows. The screenshot, which is large, is fetched only when a bug is opened. */
export type BugSummary = {
  id: string;
  title: string;
  description: string;
  status: BugStatus;
  savedAt: string;
  resolvedAt: string | null;
  pageUrl: string;
  pageTitle: string;
  deviceName: string;
  counts: { console: number; pageErrors: number; failedRequests: number; httpErrors: number };
};

export const MAX_SAVED_BUGS = 30;
/** A full-resolution phone screenshot is well under this. Larger ones are kept without the image. */
export const MAX_SCREENSHOT_LENGTH = 4_000_000;
const MAX_EVIDENCE_ROWS = 50;
const MAX_TEXT = 2_000;

const globalForBugs = globalThis as typeof globalThis & { __emulixSavedBugs?: Map<string, SavedBug[]> };

function bugsByUser(): Map<string, SavedBug[]> {
  globalForBugs.__emulixSavedBugs ??= new Map();
  return globalForBugs.__emulixSavedBugs;
}

function text(value: unknown, max = MAX_TEXT): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function rows<T>(value: unknown, pick: (row: Record<string, unknown>) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  const out: T[] = [];
  for (const row of value) {
    if (typeof row !== "object" || row === null) continue;
    const picked = pick(row as Record<string, unknown>);
    if (picked) out.push(picked);
  }
  // Keep the newest rows. Malformed ones were skipped first, so they never use up the allowance.
  return out.slice(-MAX_EVIDENCE_ROWS);
}

/** Rebuilds a capture from untrusted input. Null when it is not recognisably a capture. */
export function sanitizeCapture(raw: unknown): BugCapture | null {
  if (typeof raw !== "object" || raw === null) return null;
  const input = raw as Record<string, unknown>;
  const device = typeof input.device === "object" && input.device !== null ? (input.device as Record<string, unknown>) : null;
  const viewport = device && typeof device.viewport === "object" && device.viewport !== null ? (device.viewport as Record<string, unknown>) : null;
  const pageUrl = text(input.pageUrl, 2048);
  if (!device || !viewport || !pageUrl) return null;

  const dimension = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(10_000, Math.round(value))) : 0);
  const screenshot = typeof input.screenshot === "string" && /^data:image\/png;base64,[A-Za-z0-9+/=]*$/.test(input.screenshot) && input.screenshot.length <= MAX_SCREENSHOT_LENGTH ? input.screenshot : "";
  const capturedAt = typeof input.capturedAt === "string" && !Number.isNaN(Date.parse(input.capturedAt)) ? new Date(input.capturedAt).toISOString() : new Date().toISOString();

  return {
    capturedAt,
    pageUrl,
    pageTitle: text(input.pageTitle, 300),
    device: {
      name: text(device.name, 120) || "Unknown device",
      viewport: { width: dimension(viewport.width), height: dimension(viewport.height) },
      landscape: device.landscape === true,
      engine: text(device.engine, 40) || "chromium",
    },
    userAgent: text(input.userAgent, 500),
    consoleMessages: rows(input.consoleMessages, (row) => (typeof row.text === "string" ? { type: text(row.type, 20) || "error", text: text(row.text) } : null)),
    pageErrors: Array.isArray(input.pageErrors) ? input.pageErrors.filter((entry): entry is string => typeof entry === "string").slice(-MAX_EVIDENCE_ROWS).map((entry) => entry.slice(0, MAX_TEXT)) : [],
    failedRequests: rows(input.failedRequests, (row) => (typeof row.url === "string" ? { url: text(row.url, 2048), reason: text(row.reason, 200) } : null)),
    httpErrors: rows(input.httpErrors, (row) => (typeof row.url === "string" && typeof row.status === "number" ? { url: text(row.url, 2048), status: Math.round(row.status) } : null)),
    screenshot,
  };
}

function summarize(bug: SavedBug): BugSummary {
  const { capture } = bug;
  return {
    id: bug.id,
    title: bug.title,
    description: bug.description,
    status: bug.status,
    savedAt: bug.savedAt,
    resolvedAt: bug.resolvedAt,
    pageUrl: capture.pageUrl,
    pageTitle: capture.pageTitle,
    deviceName: capture.device.name,
    counts: {
      console: capture.consoleMessages.length,
      pageErrors: capture.pageErrors.length,
      failedRequests: capture.failedRequests.length,
      httpErrors: capture.httpErrors.length,
    },
  };
}

export type SaveBugResult = { ok: true; bug: BugSummary } | { ok: false; code: "invalid_capture" | "limit_reached"; reason: string };

/** Saves a capture with the tester's notes. A blank title falls back to the device name, as the Markdown report does. */
export function saveBug(userId: string, input: { capture: unknown; title?: unknown; description?: unknown }): SaveBugResult {
  const capture = sanitizeCapture(input.capture);
  if (!capture) return { ok: false, code: "invalid_capture", reason: "That capture could not be read. Capture the page again." };

  const mine = bugsByUser().get(userId) ?? [];
  if (mine.length >= MAX_SAVED_BUGS) {
    return { ok: false, code: "limit_reached", reason: `You can keep up to ${MAX_SAVED_BUGS} saved bugs. Delete one to save another.` };
  }

  const bug: SavedBug = {
    id: crypto.randomUUID(),
    title: text(input.title, MAX_BUG_TITLE_LENGTH).trim() || `Bug on ${capture.device.name}`,
    description: text(input.description, MAX_BUG_DESCRIPTION_LENGTH).trim(),
    status: "open",
    savedAt: new Date().toISOString(),
    resolvedAt: null,
    capture,
  };
  bugsByUser().set(userId, [bug, ...mine]);
  return { ok: true, bug: summarize(bug) };
}

/** The user's saved bugs, newest first, without screenshots. */
export function listBugs(userId: string): BugSummary[] {
  return (bugsByUser().get(userId) ?? []).map(summarize);
}

/** One saved bug with its full capture, or null when it is not the user's. */
export function getBug(userId: string, id: string): SavedBug | null {
  const bug = bugsByUser().get(userId)?.find((entry) => entry.id === id);
  return bug ? { ...bug, capture: { ...bug.capture } } : null;
}

export function countOpenBugs(userId: string): number {
  return (bugsByUser().get(userId) ?? []).filter((bug) => bug.status === "open").length;
}

export type BugPatch = { status?: unknown; title?: unknown; description?: unknown };

/** Marks a bug open or resolved, or edits its notes. Unknown or invalid fields are ignored. Null when it is not the user's. */
export function updateBug(userId: string, id: string, patch: BugPatch): BugSummary | null {
  const bug = bugsByUser().get(userId)?.find((entry) => entry.id === id);
  if (!bug) return null;
  if (patch.status === "open" || patch.status === "resolved") {
    if (patch.status !== bug.status) {
      bug.status = patch.status;
      bug.resolvedAt = patch.status === "resolved" ? new Date().toISOString() : null;
    }
  }
  if (typeof patch.title === "string" && patch.title.trim()) bug.title = patch.title.trim().slice(0, MAX_BUG_TITLE_LENGTH);
  if (typeof patch.description === "string") bug.description = patch.description.trim().slice(0, MAX_BUG_DESCRIPTION_LENGTH);
  return summarize(bug);
}

export function deleteBug(userId: string, id: string): boolean {
  const mine = bugsByUser().get(userId);
  if (!mine?.some((bug) => bug.id === id)) return false;
  bugsByUser().set(userId, mine.filter((bug) => bug.id !== id));
  return true;
}
