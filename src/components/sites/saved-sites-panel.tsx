"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { StarIcon } from "@/components/device-lab/icons";
import { useSavedSites } from "@/components/sites/use-saved-sites";
import { toolLink } from "@/lib/sites/normalize";

const LINK =
  "rounded-lg border border-border px-2.5 py-1 text-xs font-semibold hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent";

/** The dashboard's saved sites: one click to test or audit a page, and a way to add or remove them. */
export function SavedSitesPanel() {
  const saved = useSavedSites();
  const [address, setAddress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!address.trim()) return;
    setBusy(true);
    setError(null);
    const failure = await saved.save(address.trim());
    setBusy(false);
    if (failure) setError(failure);
    else setAddress("");
  }

  async function remove(id: string) {
    setError(await saved.remove(id));
  }

  return (
    <section aria-labelledby="saved-sites" className="min-w-0 rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <h2 id="saved-sites" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <StarIcon className="h-5 w-5 text-accent" filled />
        Saved sites
      </h2>

      <form onSubmit={(event) => void add(event)} className="mt-4 flex gap-2" noValidate>
        <label className="min-w-0 flex-1">
          <span className="sr-only">Address to save</span>
          <input
            type="url"
            inputMode="url"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            placeholder="https://example.com"
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
          />
        </label>
        <button type="submit" disabled={busy || !address.trim()} className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground hover:opacity-90 disabled:opacity-60">
          {busy ? "Saving…" : "Save"}
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-danger">
          {error}
        </p>
      )}

      {!saved.loaded ? (
        <p className="mt-4 text-sm text-muted">Loading…</p>
      ) : saved.sites.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted">
          Save the pages you test often. You can also use the star in the Website testing address bar.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-border">
          {saved.sites.map((site) => (
            <li key={site.id} className="flex flex-wrap items-center gap-2 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{site.name}</p>
                <p className="truncate text-xs text-muted">{site.url}</p>
              </div>
              <Link href={toolLink("test", site.url)} className={LINK}>
                Test
              </Link>
              <Link href={toolLink("optimize", site.url)} className={LINK}>
                Audit
              </Link>
              <button type="button" onClick={() => void remove(site.id)} aria-label={`Remove ${site.name}`} className="rounded-lg px-2 py-1 text-sm text-muted hover:text-danger focus-visible:outline-2 focus-visible:outline-accent">
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
