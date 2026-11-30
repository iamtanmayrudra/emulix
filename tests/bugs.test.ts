import { describe, expect, it } from "vitest";
import { MAX_SAVED_BUGS, countOpenBugs, deleteBug, getBug, listBugs, sanitizeCapture, saveBug, updateBug } from "../src/lib/bugs/store";
import type { BugCapture } from "../src/lib/testing/bug-report";

let counter = 0;
const newUser = () => `bugs-user-${(counter += 1)}-${Math.random().toString(36).slice(2, 8)}`;

function capture(overrides: Partial<BugCapture> = {}): BugCapture {
  return {
    capturedAt: "2026-11-12T09:30:45.123Z",
    pageUrl: "https://example.com/cart",
    pageTitle: "Cart",
    device: { name: "iPhone 15 Pro", viewport: { width: 393, height: 852 }, landscape: false, engine: "webkit" },
    userAgent: "Mozilla/5.0",
    consoleMessages: [{ type: "error", text: "Uncaught TypeError" }],
    pageErrors: ["boom"],
    failedRequests: [{ url: "https://example.com/api", reason: "net::ERR_FAILED" }],
    httpErrors: [{ url: "https://example.com/x.png", status: 404 }],
    screenshot: "data:image/png;base64,AAAA",
    ...overrides,
  };
}

describe("reading a capture sent by the browser", () => {
  it("keeps a well-formed capture as it is", () => {
    expect(sanitizeCapture(capture())).toEqual(capture());
  });

  it("rejects anything that is not recognisably a capture", () => {
    expect(sanitizeCapture(null)).toBeNull();
    expect(sanitizeCapture("hello")).toBeNull();
    expect(sanitizeCapture({})).toBeNull();
    expect(sanitizeCapture({ ...capture(), device: null })).toBeNull();
    expect(sanitizeCapture({ ...capture(), pageUrl: "" })).toBeNull();
  });

  it("drops a screenshot that is not a PNG data URL, or is too large", () => {
    expect(sanitizeCapture(capture({ screenshot: "https://evil.example/x.png" }))?.screenshot).toBe("");
    expect(sanitizeCapture(capture({ screenshot: "data:text/html;base64,PHNjcmlwdD4=" }))?.screenshot).toBe("");
    expect(sanitizeCapture(capture({ screenshot: `data:image/png;base64,${"A".repeat(4_000_001)}` }))?.screenshot).toBe("");
  });

  it("caps evidence rows and text lengths, and skips malformed rows", () => {
    const many = Array.from({ length: 80 }, (_, index) => ({ type: "error", text: `e${index}` }));
    const result = sanitizeCapture({ ...capture(), consoleMessages: [...many, null, 5, { type: "error" }], pageErrors: ["x".repeat(5_000), 7] });
    expect(result?.consoleMessages).toHaveLength(50);
    expect(result?.consoleMessages.at(-1)?.text).toBe("e79");
    expect(result?.pageErrors).toEqual(["x".repeat(2_000)]);
  });

  it("does not carry over fields it does not know", () => {
    const result = sanitizeCapture({ ...capture(), admin: true, device: { ...capture().device, secret: "x" } }) as unknown as Record<string, unknown>;
    expect(result.admin).toBeUndefined();
    expect((result.device as Record<string, unknown>).secret).toBeUndefined();
  });
});

describe("saved bugs", () => {
  it("saves with the tester's notes, lists a summary without the screenshot, and opens the full capture", () => {
    const userId = newUser();
    const saved = saveBug(userId, { capture: capture(), title: "  Pay button dead ", description: "Tap Pay." });
    if (!saved.ok) throw new Error("expected the bug to save");
    expect(saved.bug).toMatchObject({ title: "Pay button dead", description: "Tap Pay.", status: "open", deviceName: "iPhone 15 Pro" });
    expect(saved.bug.counts).toEqual({ console: 1, pageErrors: 1, failedRequests: 1, httpErrors: 1 });
    expect(JSON.stringify(listBugs(userId))).not.toContain("base64");
    expect(getBug(userId, saved.bug.id)?.capture.screenshot).toContain("base64");
  });

  it("falls back to a device title when none is given", () => {
    const saved = saveBug(newUser(), { capture: capture() });
    expect(saved.ok && saved.bug.title).toBe("Bug on iPhone 15 Pro");
  });

  it("refuses a capture it cannot read", () => {
    expect(saveBug(newUser(), { capture: { nope: true } })).toMatchObject({ ok: false, code: "invalid_capture" });
  });

  it("stops at the limit", () => {
    const userId = newUser();
    for (let index = 0; index < MAX_SAVED_BUGS; index += 1) saveBug(userId, { capture: capture() });
    expect(saveBug(userId, { capture: capture() })).toMatchObject({ ok: false, code: "limit_reached" });
  });

  it("marks bugs resolved and open again, and counts the open ones", () => {
    const userId = newUser();
    const saved = saveBug(userId, { capture: capture() });
    if (!saved.ok) throw new Error("expected the bug to save");
    saveBug(userId, { capture: capture() });
    expect(countOpenBugs(userId)).toBe(2);

    const resolved = updateBug(userId, saved.bug.id, { status: "resolved" });
    expect(resolved?.status).toBe("resolved");
    expect(resolved?.resolvedAt).not.toBeNull();
    expect(countOpenBugs(userId)).toBe(1);

    const reopened = updateBug(userId, saved.bug.id, { status: "open" });
    expect(reopened?.resolvedAt).toBeNull();
    expect(countOpenBugs(userId)).toBe(2);
  });

  it("edits the notes, ignores bad values, and keeps the title non-empty", () => {
    const userId = newUser();
    const saved = saveBug(userId, { capture: capture(), title: "Old" });
    if (!saved.ok) throw new Error("expected the bug to save");
    expect(updateBug(userId, saved.bug.id, { title: "New", description: "More detail", status: "bogus" })).toMatchObject({ title: "New", description: "More detail", status: "open" });
    expect(updateBug(userId, saved.bug.id, { title: "   ", description: 5 })?.title).toBe("New");
  });

  it("keeps each user's bugs apart", () => {
    const alice = newUser();
    const bob = newUser();
    const saved = saveBug(alice, { capture: capture() });
    if (!saved.ok) throw new Error("expected the bug to save");
    expect(listBugs(bob)).toEqual([]);
    expect(getBug(bob, saved.bug.id)).toBeNull();
    expect(updateBug(bob, saved.bug.id, { status: "resolved" })).toBeNull();
    expect(deleteBug(bob, saved.bug.id)).toBe(false);
    expect(deleteBug(alice, saved.bug.id)).toBe(true);
    expect(listBugs(alice)).toEqual([]);
  });
});
