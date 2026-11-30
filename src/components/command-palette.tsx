"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { normalizeSiteUrl, toolLink } from "@/lib/sites/normalize";
import type { SavedSite } from "@/lib/sites/store";

export type PaletteLink = { href: string; label: string };

type Command = { id: string; group: string; label: string; hint?: string; href: string };

/** What someone typed that looks like an address, with https:// added when they left it off. Null for ordinary words. */
function typedAddress(query: string): string | null {
  const value = query.trim();
  if (!value || /\s/.test(value) || !value.includes(".")) return null;
  return normalizeSiteUrl(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);
}

/**
 * Ctrl+K (Cmd+K on a Mac) or the search button opens a box that jumps to any page, starts a test or audit on a saved site,
 * and turns a typed address into "Test" and "Audit" shortcuts. Nothing runs from here: every result is a link to the
 * page that does the work, so the usual checks and limits still apply.
 */
export function CommandPalette({ open, onClose, links }: { open: boolean; onClose: () => void; links: PaletteLink[] }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [sites, setSites] = useState<SavedSite[]>([]);

  // Saved sites are fetched each time the palette opens, so one saved a moment ago is there.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch("/api/sites", { cache: "no-store" })
      .then(async (response) => (response.ok ? ((await response.json()) as { sites: SavedSite[] }).sites : []))
      .catch(() => [] as SavedSite[])
      .then((list) => {
        if (!cancelled) setSites(list);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const commands = useMemo(() => {
    const all: Command[] = [];
    const address = typedAddress(query);
    if (address) {
      all.push({ id: "typed-test", group: "Address", label: `Test ${address}`, hint: "Open in a live device browser", href: toolLink("test", address) });
      all.push({ id: "typed-audit", group: "Address", label: `Audit ${address}`, hint: "Run a Lighthouse audit", href: toolLink("optimize", address) });
    }
    for (const link of links) all.push({ id: `page:${link.href}`, group: "Go to", label: link.label, href: link.href });
    for (const site of sites) {
      all.push({ id: `test:${site.id}`, group: "Saved sites", label: `Test ${site.name}`, hint: site.url, href: toolLink("test", site.url) });
      all.push({ id: `audit:${site.id}`, group: "Saved sites", label: `Audit ${site.name}`, hint: site.url, href: toolLink("optimize", site.url) });
    }
    const needle = query.trim().toLowerCase();
    if (!needle) return all.filter((command) => command.group !== "Address");
    return all.filter((command) => command.group === "Address" || `${command.label} ${command.hint ?? ""}`.toLowerCase().includes(needle));
  }, [links, sites, query]);

  const selected = Math.min(active, Math.max(0, commands.length - 1));

  // Keep the highlighted row in view while arrowing through a long list.
  useEffect(() => {
    if (!open) return;
    document.getElementById(`${listId}-${selected}`)?.scrollIntoView({ block: "nearest" });
  }, [open, listId, selected]);

  if (!open) return null;

  function close() {
    setQuery("");
    setActive(0);
    onClose();
  }

  function run(command: Command | undefined) {
    if (!command) return;
    close();
    router.push(command.href);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((selected + 1) % Math.max(1, commands.length));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((selected - 1 + commands.length) % Math.max(1, commands.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(commands[selected]);
    } else if (event.key === "Tab") {
      // The input is the only stop in the dialog, so Tab stays where it is.
      event.preventDefault();
      inputRef.current?.focus();
    }
  }

  let lastGroup = "";
  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-black/50 p-4 pt-[12vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label="Search and jump to" onKeyDown={onKeyDown} className="w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-surface text-foreground shadow-2xl">
        <input
          ref={inputRef}
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={commands.length > 0 ? `${listId}-${selected}` : undefined}
          aria-label="Search pages and saved sites, or type an address"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          placeholder="Jump to a page, a saved site, or type an address…"
          className="w-full border-b border-border bg-transparent px-4 py-3.5 text-sm outline-none"
        />
        <ul id={listId} role="listbox" aria-label="Results" className="max-h-80 overflow-y-auto p-2">
          {commands.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">Nothing matches “{query.trim()}”.</li>}
          {commands.map((command, index) => {
            const heading = command.group !== lastGroup ? command.group : null;
            lastGroup = command.group;
            return (
              <li key={command.id} role="presentation">
                {heading && <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted">{heading}</p>}
                <div
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === selected}
                  onMouseMove={() => setActive(index)}
                  onClick={() => run(command)}
                  className={`flex cursor-pointer items-baseline justify-between gap-3 rounded-lg px-3 py-2 text-sm ${index === selected ? "bg-accent/10 text-accent" : ""}`}
                >
                  <span className="min-w-0 truncate font-medium">{command.label}</span>
                  {command.hint && <span className="hidden min-w-0 max-w-[45%] truncate text-xs text-muted sm:block">{command.hint}</span>}
                </div>
              </li>
            );
          })}
        </ul>
        <p className="flex justify-between gap-3 border-t border-border bg-background px-4 py-2 text-xs text-muted">
          <span>↑↓ to move · Enter to open</span>
          <span>Esc to close</span>
        </p>
      </div>
    </div>
  );
}
