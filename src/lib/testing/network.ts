import { DEVICE_PROFILES } from "@/lib/mock-data";

/**
 * Network conditions a live session can be held to, and which devices can rotate or be throttled. Safe to import in the
 * browser: it holds data only. The server applies the conditions in browser-sessions.ts.
 */

export type NetworkId = "online" | "fast-4g" | "fast-3g" | "slow-3g" | "offline";

export type NetworkProfile = {
  id: NetworkId;
  label: string;
  /** What the preset does, in a few words. */
  detail: string;
  /** Kilobits per second. Zero when the preset does not limit the speed. */
  downloadKbps: number;
  uploadKbps: number;
  /** Added delay for every request, in milliseconds. */
  latencyMs: number;
  offline: boolean;
};

export const NETWORK_PROFILES: NetworkProfile[] = [
  { id: "online", label: "No throttling", detail: "Full speed", downloadKbps: 0, uploadKbps: 0, latencyMs: 0, offline: false },
  { id: "fast-4g", label: "Fast 4G", detail: "9 Mbps, 60 ms", downloadKbps: 9_000, uploadKbps: 1_500, latencyMs: 60, offline: false },
  { id: "fast-3g", label: "Fast 3G", detail: "1.6 Mbps, 150 ms", downloadKbps: 1_600, uploadKbps: 750, latencyMs: 150, offline: false },
  { id: "slow-3g", label: "Slow 3G", detail: "400 Kbps, 400 ms", downloadKbps: 400, uploadKbps: 400, latencyMs: 400, offline: false },
  { id: "offline", label: "Offline", detail: "No connection", downloadKbps: 0, uploadKbps: 0, latencyMs: 0, offline: true },
];

export const DEFAULT_NETWORK: NetworkId = "online";

export function isNetworkId(value: unknown): value is NetworkId {
  return typeof value === "string" && NETWORK_PROFILES.some((profile) => profile.id === value);
}

export function networkProfile(id: NetworkId): NetworkProfile {
  return NETWORK_PROFILES.find((profile) => profile.id === id) ?? NETWORK_PROFILES[0];
}

/** The arguments Chromium's `Network.emulateNetworkConditions` takes. Throughput is in bytes per second, and -1 means no limit. */
export function emulationParams(id: NetworkId) {
  const profile = networkProfile(id);
  const bytesPerSecond = (kbps: number) => (kbps > 0 ? Math.round((kbps * 1000) / 8) : -1);
  return {
    offline: profile.offline,
    latency: profile.latencyMs,
    downloadThroughput: bytesPerSecond(profile.downloadKbps),
    uploadThroughput: bytesPerSecond(profile.uploadKbps),
  };
}

/** Phones and tablets can be turned on their side. Laptops and desktops cannot. */
export function canRotateProfile(profileId: string): boolean {
  const profile = DEVICE_PROFILES.find((item) => item.id === profileId);
  return profile !== undefined && profile.kind !== "desktop";
}

/**
 * Throttling uses Chromium's network emulation, which WebKit has no equivalent of. The Mac Safari versions run on WebKit, so
 * they cannot be throttled.
 */
export function supportsThrottling(profileId: string): boolean {
  const profile = DEVICE_PROFILES.find((item) => item.id === profileId);
  return profile !== undefined && (profile.engine ?? "chromium") === "chromium";
}
