import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEVICE_PROFILES } from "../src/lib/mock-data";
import { BrowserSessionFailure, updateBrowserSession } from "../src/lib/testing/browser-sessions";
import { NETWORK_PROFILES, canRotateProfile, emulationParams, isNetworkId, supportsThrottling } from "../src/lib/testing/network";

describe("network presets", () => {
  it("lists every preset once, with no throttling first", () => {
    expect(NETWORK_PROFILES[0].id).toBe("online");
    expect(new Set(NETWORK_PROFILES.map((profile) => profile.id)).size).toBe(NETWORK_PROFILES.length);
  });

  it("recognises preset names and nothing else", () => {
    expect(isNetworkId("slow-3g")).toBe(true);
    expect(isNetworkId("dial-up")).toBe(false);
    expect(isNetworkId(3)).toBe(false);
    expect(isNetworkId(undefined)).toBe(false);
  });

  it("turns a preset into Chromium emulation values, in bytes per second", () => {
    expect(emulationParams("online")).toEqual({ offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    expect(emulationParams("slow-3g")).toEqual({ offline: false, latency: 400, downloadThroughput: 50_000, uploadThroughput: 50_000 });
    expect(emulationParams("offline").offline).toBe(true);
  });

  it("gets slower down the list", () => {
    const speeds = (["fast-4g", "fast-3g", "slow-3g"] as const).map((id) => emulationParams(id).downloadThroughput);
    expect(speeds).toEqual([...speeds].sort((a, b) => b - a));
  });

  it("lets phones and tablets rotate, but not desktops", () => {
    expect(canRotateProfile("iphone-14")).toBe(true);
    expect(canRotateProfile("ipad-air")).toBe(true);
    expect(canRotateProfile("desktop-1280")).toBe(false);
    expect(canRotateProfile("mac-safari-26")).toBe(false);
    expect(canRotateProfile("nope")).toBe(false);
  });

  it("can throttle Chromium devices but not Mac Safari", () => {
    expect(supportsThrottling("iphone-14")).toBe(true);
    expect(supportsThrottling("desktop-1280")).toBe(true);
    for (const profile of DEVICE_PROFILES.filter((item) => item.engine && item.engine !== "chromium")) {
      expect(supportsThrottling(profile.id)).toBe(false);
    }
    expect(supportsThrottling("nope")).toBe(false);
  });
});

/** A live session with a stand-in browser, registered where the real ones live. */
function fakeSession(profileId: string, userId: string, withCdp = true) {
  const profile = DEVICE_PROFILES.find((item) => item.id === profileId)!;
  const setViewportSize = vi.fn(async () => undefined);
  const send = vi.fn(async () => undefined);
  const session = {
    id: `settings-${Math.random().toString(36).slice(2, 10)}`,
    userId,
    profile,
    landscape: false,
    requestedUrl: "https://example.com/",
    currentUrl: "https://example.com/",
    title: "",
    viewport: { width: profile.width, height: profile.height },
    network: "online",
    viewportChanged: false,
    cdp: withCdp ? { send } : null,
    status: "live",
    createdAt: Date.now(),
    lastActivityAt: Date.now(),
    queue: Promise.resolve(),
    page: { setViewportSize },
  };
  const store = globalThis as typeof globalThis & { __emulixBrowserSessions?: Map<string, unknown> };
  store.__emulixBrowserSessions ??= new Map();
  store.__emulixBrowserSessions.set(session.id, session);
  return { session, setViewportSize, send };
}

async function failureOf(promise: Promise<unknown>): Promise<BrowserSessionFailure> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof BrowserSessionFailure) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

describe("rotating and throttling a live session", () => {
  let userId: string;
  beforeEach(() => {
    userId = `settings-user-${Math.random().toString(36).slice(2, 8)}`;
  });

  it("turns a phone on its side: the viewport swaps, and the screencast restarts at the new size", async () => {
    const { session, setViewportSize, send } = fakeSession("iphone-14", userId);
    const result = await updateBrowserSession(userId, session.id, "pro", { landscape: true });
    expect(setViewportSize).toHaveBeenCalledWith({ width: 844, height: 390 });
    expect(send).toHaveBeenCalledWith("Page.stopScreencast");
    expect(send).toHaveBeenCalledWith("Page.startScreencast", expect.objectContaining({ maxWidth: 844, maxHeight: 390 }));
    expect(result).toMatchObject({ landscape: true, viewport: { width: 844, height: 390 } });
  });

  it("turns it back to portrait", async () => {
    const { session, setViewportSize } = fakeSession("iphone-14", userId);
    await updateBrowserSession(userId, session.id, "pro", { landscape: true });
    const back = await updateBrowserSession(userId, session.id, "pro", { landscape: false });
    expect(setViewportSize).toHaveBeenLastCalledWith({ width: 390, height: 844 });
    expect(back).toMatchObject({ landscape: false, viewport: { width: 390, height: 844 } });
  });

  it("does nothing when the device is already in that orientation", async () => {
    const { session, setViewportSize } = fakeSession("iphone-14", userId);
    await updateBrowserSession(userId, session.id, "pro", { landscape: false });
    expect(setViewportSize).not.toHaveBeenCalled();
  });

  it("holds the network to a preset, and lifts the limit again", async () => {
    const { session, send } = fakeSession("pixel-7", userId);
    const slow = await updateBrowserSession(userId, session.id, "pro", { network: "slow-3g" });
    expect(send).toHaveBeenCalledWith("Network.enable");
    expect(send).toHaveBeenCalledWith("Network.emulateNetworkConditions", emulationParams("slow-3g"));
    expect(slow.network).toBe("slow-3g");

    const open = await updateBrowserSession(userId, session.id, "pro", { network: "online" });
    expect(send).toHaveBeenLastCalledWith("Network.emulateNetworkConditions", emulationParams("online"));
    expect(open.network).toBe("online");
  });

  it("applies a rotation and a network together", async () => {
    const { session } = fakeSession("pixel-7", userId);
    const result = await updateBrowserSession(userId, session.id, "pro", { landscape: true, network: "offline" });
    expect(result).toMatchObject({ landscape: true, network: "offline" });
  });

  it("refuses both on a Free account, and changes nothing", async () => {
    const { session, setViewportSize, send } = fakeSession("iphone-14", userId);
    expect((await failureOf(updateBrowserSession(userId, session.id, "free", { landscape: true }))).code).toBe("plan_required");
    expect((await failureOf(updateBrowserSession(userId, session.id, "free", { network: "fast-3g" }))).code).toBe("plan_required");
    expect(setViewportSize).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(session.landscape).toBe(false);
    expect(session.network).toBe("online");
  });

  it("lets a Free account turn back to portrait or lift a limit, which are not the Pro features", async () => {
    const { session } = fakeSession("iphone-14", userId);
    await expect(updateBrowserSession(userId, session.id, "free", { landscape: false, network: "online" })).resolves.toMatchObject({ landscape: false, network: "online" });
  });

  it("will not rotate a desktop", async () => {
    const { session } = fakeSession("desktop-1280", userId);
    expect((await failureOf(updateBrowserSession(userId, session.id, "pro", { landscape: true }))).code).toBe("invalid_input");
  });

  it("will not throttle Mac Safari", async () => {
    const { session } = fakeSession("mac-safari-26", userId, false);
    expect((await failureOf(updateBrowserSession(userId, session.id, "pro", { network: "slow-3g" }))).code).toBe("unsupported");
  });

  it("rejects an unknown network, an empty change, and a session that is not the caller's", async () => {
    const { session } = fakeSession("iphone-14", userId);
    expect((await failureOf(updateBrowserSession(userId, session.id, "pro", { network: "dial-up" as never }))).code).toBe("invalid_input");
    expect((await failureOf(updateBrowserSession(userId, session.id, "pro", {}))).code).toBe("invalid_input");
    expect((await failureOf(updateBrowserSession("someone-else", session.id, "pro", { landscape: true }))).code).toBe("not_found");
    expect((await failureOf(updateBrowserSession(userId, "missing", "pro", { landscape: true }))).code).toBe("not_found");
  });

  it("reports a page that does not respond, and leaves the session as it was", async () => {
    const { session, setViewportSize } = fakeSession("iphone-14", userId);
    setViewportSize.mockRejectedValueOnce(new Error("page closed"));
    expect((await failureOf(updateBrowserSession(userId, session.id, "pro", { landscape: true }))).code).toBe("input_failed");
    expect(session.landscape).toBe(false);
    // The next change still runs: a failure does not jam the session's queue.
    await expect(updateBrowserSession(userId, session.id, "pro", { landscape: true })).resolves.toMatchObject({ landscape: true });
  });
});
