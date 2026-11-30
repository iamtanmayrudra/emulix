import { describe, expect, it } from "vitest";
import { defaultSiteName, normalizeSiteUrl, prefillUrl, toolLink } from "../src/lib/sites/normalize";
import { MAX_SAVED_SITES, addSite, listSites, removeSite, renameSite } from "../src/lib/sites/store";

let counter = 0;
const newUser = () => `sites-user-${(counter += 1)}-${Math.random().toString(36).slice(2, 8)}`;

describe("normalizing addresses", () => {
  it("drops the fragment and keeps the rest", () => {
    expect(normalizeSiteUrl("https://example.com/#top")).toBe("https://example.com/");
    expect(normalizeSiteUrl("  https://example.com/a?b=1#c ")).toBe("https://example.com/a?b=1");
  });

  it("refuses anything that is not http or https", () => {
    expect(normalizeSiteUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeSiteUrl("ftp://example.com")).toBeNull();
    expect(normalizeSiteUrl("not a url")).toBeNull();
    expect(normalizeSiteUrl("")).toBeNull();
  });

  it("names a site after its host without www", () => {
    expect(defaultSiteName("https://www.example.com/pricing")).toBe("example.com");
  });

  it("only accepts a plain address as a page prefill", () => {
    expect(prefillUrl("https://example.com/x#y")).toBe("https://example.com/x");
    expect(prefillUrl("javascript:alert(1)")).toBeNull();
    expect(prefillUrl(null)).toBeNull();
  });

  it("builds shortcut links with the address encoded", () => {
    expect(toolLink("test", "https://example.com/a?b=1&c=2", "iphone-14")).toBe("/test?url=https%3A%2F%2Fexample.com%2Fa%3Fb%3D1%26c%3D2&device=iphone-14");
    expect(toolLink("optimize", "https://example.com/")).toBe("/optimize?url=https%3A%2F%2Fexample.com%2F");
  });
});

describe("saved sites", () => {
  it("saves an address with a default name and lists it newest first", () => {
    const userId = newUser();
    const first = addSite(userId, { url: "https://www.example.com/" });
    const second = addSite(userId, { url: "https://example.org/", name: "  Docs  " });
    expect(first.ok && first.created && first.site.name).toBe("example.com");
    expect(second.ok && second.site.name).toBe("Docs");
    expect(listSites(userId).map((site) => site.url)).toEqual(["https://example.org/", "https://www.example.com/"]);
  });

  it("treats the same address as one site, ignoring the fragment", () => {
    const userId = newUser();
    addSite(userId, { url: "https://example.com/" });
    const again = addSite(userId, { url: "https://example.com/#pricing" });
    expect(again.ok && again.created).toBe(false);
    expect(listSites(userId)).toHaveLength(1);
  });

  it("refuses local, private and non-web addresses, as a test run does", () => {
    const userId = newUser();
    for (const url of ["http://localhost:3000", "https://intranet.local/", "ftp://example.com", "nonsense", ""]) {
      const result = addSite(userId, { url });
      expect(result.ok).toBe(false);
    }
    expect(listSites(userId)).toEqual([]);
  });

  it("stops at the limit", () => {
    const userId = newUser();
    for (let index = 0; index < MAX_SAVED_SITES; index += 1) addSite(userId, { url: `https://site${index}.example.com/` });
    const result = addSite(userId, { url: "https://one-more.example.com/" });
    expect(result).toMatchObject({ ok: false, code: "limit_reached" });
  });

  it("keeps each user's sites apart", () => {
    const alice = newUser();
    const bob = newUser();
    const saved = addSite(alice, { url: "https://example.com/" });
    expect(listSites(bob)).toEqual([]);
    if (!saved.ok) throw new Error("expected the site to save");
    expect(removeSite(bob, saved.site.id)).toBe(false);
    expect(renameSite(bob, saved.site.id, "Mine")).toBeNull();
    expect(listSites(alice)).toHaveLength(1);
  });

  it("renames and removes", () => {
    const userId = newUser();
    const saved = addSite(userId, { url: "https://example.com/" });
    if (!saved.ok) throw new Error("expected the site to save");
    expect(renameSite(userId, saved.site.id, "Shop")?.name).toBe("Shop");
    expect(renameSite(userId, saved.site.id, "   ")).toBeNull();
    expect(removeSite(userId, saved.site.id)).toBe(true);
    expect(removeSite(userId, saved.site.id)).toBe(false);
    expect(listSites(userId)).toEqual([]);
  });
});
