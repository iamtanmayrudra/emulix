"use client";

import { StarIcon } from "@/components/device-lab/icons";
import type { SavedSite } from "@/lib/sites/store";

type Props = {
  sites: SavedSite[];
  currentUrl: string;
  onPick: (url: string) => void;
};

/** A row of saved sites under the address bar. Choosing one fills the address; the tester still starts the test. */
export function SavedSitesBar({ sites, currentUrl, onPick }: Props) {
  if (sites.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
      <span className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-muted">
        <StarIcon className="h-3.5 w-3.5" filled />
        Saved
      </span>
      <ul className="flex min-w-0 flex-wrap gap-2">
        {sites.slice(0, 8).map((site) => {
          const active = site.url === currentUrl.trim();
          return (
            <li key={site.id}>
              <button
                type="button"
                title={site.url}
                aria-pressed={active}
                onClick={() => onPick(site.url)}
                className={`max-w-48 truncate rounded-full border px-3 py-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-accent ${
                  active ? "border-accent bg-accent/10 text-accent" : "border-border hover:border-accent hover:text-accent"
                }`}
              >
                {site.name}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
