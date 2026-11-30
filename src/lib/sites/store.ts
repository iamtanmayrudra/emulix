import { parseTargetUrl } from "@/lib/testing/url-guard";
import { defaultSiteName, normalizeSiteUrl } from "./normalize";

/**
 * The addresses a user has saved to test again. Development storage is in memory and lost on restart, like the other
 * stores in this app. Swap it for the database when the rest moves over.
 */

export type SavedSite = {
  id: string;
  /** The normalized address, without a fragment. */
  url: string;
  name: string;
  createdAt: string;
};

export const MAX_SAVED_SITES = 50;
export const MAX_SITE_NAME_LENGTH = 60;

export type AddSiteResult =
  | { ok: true; site: SavedSite; created: boolean }
  | { ok: false; reason: string; code: "invalid_url" | "limit_reached" };

const globalForSites = globalThis as typeof globalThis & { __emulixSavedSites?: Map<string, SavedSite[]> };

function sitesByUser(): Map<string, SavedSite[]> {
  globalForSites.__emulixSavedSites ??= new Map();
  return globalForSites.__emulixSavedSites;
}

/** The user's saved sites, newest first. */
export function listSites(userId: string): SavedSite[] {
  return (sitesByUser().get(userId) ?? []).map((site) => ({ ...site }));
}

/**
 * Saves an address. Saving one that is already saved returns the existing entry, so a double click is harmless.
 * The same syntax rules apply as for a test run: private and local addresses cannot be saved.
 */
export function addSite(userId: string, input: { url: string; name?: string }): AddSiteResult {
  const check = parseTargetUrl(input.url);
  if (!check.ok) return { ok: false, code: "invalid_url", reason: check.reason };
  const url = normalizeSiteUrl(check.url.href);
  if (!url) return { ok: false, code: "invalid_url", reason: "Enter a full address, including https://." };

  const mine = sitesByUser().get(userId) ?? [];
  const existing = mine.find((site) => site.url === url);
  if (existing) return { ok: true, site: { ...existing }, created: false };
  if (mine.length >= MAX_SAVED_SITES) {
    return { ok: false, code: "limit_reached", reason: `You can save up to ${MAX_SAVED_SITES} sites. Remove one to add another.` };
  }

  const name = input.name?.trim().slice(0, MAX_SITE_NAME_LENGTH) || defaultSiteName(url);
  const site: SavedSite = { id: crypto.randomUUID(), url, name, createdAt: new Date().toISOString() };
  sitesByUser().set(userId, [site, ...mine]);
  return { ok: true, site: { ...site }, created: true };
}

/** Renames a saved site. Returns null when it is not the user's. */
export function renameSite(userId: string, id: string, name: string): SavedSite | null {
  const site = sitesByUser().get(userId)?.find((entry) => entry.id === id);
  const trimmed = name.trim().slice(0, MAX_SITE_NAME_LENGTH);
  if (!site || !trimmed) return null;
  site.name = trimmed;
  return { ...site };
}

/** Removes a saved site. Returns false when it is not the user's or does not exist. */
export function removeSite(userId: string, id: string): boolean {
  const mine = sitesByUser().get(userId);
  if (!mine?.some((site) => site.id === id)) return false;
  sitesByUser().set(userId, mine.filter((site) => site.id !== id));
  return true;
}
