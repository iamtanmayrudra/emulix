"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { normalizeSiteUrl } from "@/lib/sites/normalize";
import type { SavedSite } from "@/lib/sites/store";

export type SavedSites = {
  sites: SavedSite[];
  /** True once the first load has finished, so a screen can tell "none saved" from "not loaded yet". */
  loaded: boolean;
  /** The saved entry for an address, ignoring any #fragment. */
  find: (address: string) => SavedSite | undefined;
  /** Saves an address. Resolves to an error message, or null when it worked. */
  save: (address: string) => Promise<string | null>;
  remove: (id: string) => Promise<string | null>;
};

/** The signed-in user's saved sites, with save and remove. Loads once when the component mounts. */
export function useSavedSites(): SavedSites {
  const [sites, setSites] = useState<SavedSite[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/sites", { cache: "no-store" })
      .then(async (response) => (response.ok ? ((await response.json()) as { sites: SavedSite[] }).sites : []))
      .catch(() => [] as SavedSite[])
      .then((list) => {
        if (cancelled) return;
        setSites(list);
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const byUrl = useMemo(() => new Map(sites.map((site) => [site.url, site])), [sites]);

  const find = useCallback(
    (address: string) => {
      const key = normalizeSiteUrl(address);
      return key ? byUrl.get(key) : undefined;
    },
    [byUrl],
  );

  const save = useCallback(async (address: string) => {
    try {
      const response = await fetch("/api/sites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: address }),
      });
      const data = (await response.json().catch(() => ({}))) as { site?: SavedSite; message?: string };
      const saved = data.site;
      if (!response.ok || !saved) return data.message ?? "The site could not be saved. Try again.";
      setSites((list) => (list.some((site) => site.id === saved.id) ? list : [saved, ...list]));
      return null;
    } catch {
      return "Network error. Check your connection and try again.";
    }
  }, []);

  const remove = useCallback(async (id: string) => {
    try {
      const response = await fetch(`/api/sites/${id}`, { method: "DELETE" });
      if (!response.ok && response.status !== 404) return "The site could not be removed. Try again.";
      setSites((list) => list.filter((site) => site.id !== id));
      return null;
    } catch {
      return "Network error. Check your connection and try again.";
    }
  }, []);

  return { sites, loaded, find, save, remove };
}
