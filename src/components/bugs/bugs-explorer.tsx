"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import type { BugStatus, BugSummary, SavedBug } from "@/lib/bugs/store";
import { toolLink } from "@/lib/sites/normalize";
import { bugFileStem, buildBugReport } from "@/lib/testing/bug-report";

type Filter = "all" | BugStatus;

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "open", label: "Open" },
  { id: "resolved", label: "Resolved" },
];

const BUTTON =
  "rounded-xl border border-border px-3.5 py-2 text-sm font-semibold transition hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60";

function formatWhen(iso: string): string {
  return `${iso.slice(0, 16).replace("T", " ")} UTC`;
}

function evidenceTotal(bug: BugSummary): number {
  const { counts } = bug;
  return counts.console + counts.pageErrors + counts.failedRequests + counts.httpErrors;
}

function StatusChip({ status }: { status: BugStatus }) {
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${
        status === "open" ? "bg-danger/10 text-danger" : "bg-success/10 text-success"
      }`}
    >
      {status === "open" ? "Open" : "Resolved"}
    </span>
  );
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function Panel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onKeyDown={(event) => event.key === "Escape" && onClose()}>
      <button type="button" aria-label="Close bug" className="absolute inset-0" onClick={onClose} />
      <aside role="dialog" aria-modal="true" aria-label={title} className="relative flex h-full w-full max-w-2xl flex-col overflow-y-auto border-l border-border bg-surface shadow-2xl">
        {children}
      </aside>
    </div>
  );
}

function EvidenceList({ title, lines }: { title: string; lines: string[] }) {
  return (
    <section>
      <h3 className="text-sm font-semibold uppercase tracking-wider text-muted">
        {title} ({lines.length})
      </h3>
      {lines.length === 0 ? (
        <p className="mt-2 text-sm text-muted">None recorded.</p>
      ) : (
        <ul className="mt-2 space-y-1 rounded-xl bg-background p-3 font-mono text-xs">
          {lines.map((line, index) => (
            <li key={index} className="break-all">
              {line}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function BugDetail({ bug, onClose, onChange, onDelete }: { bug: SavedBug; onClose: () => void; onChange: (summary: BugSummary) => void; onDelete: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(bug.title);
  const [description, setDescription] = useState(bug.description);
  const [current, setCurrent] = useState(bug);
  const { capture } = current;
  const stem = bugFileStem(capture);

  async function patch(body: Record<string, string>) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/bugs/${bug.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = (await response.json().catch(() => ({}))) as { bug?: BugSummary; message?: string };
      const updated = data.bug;
      if (!response.ok || !updated) {
        setError(data.message ?? "The change could not be saved. Try again.");
        return false;
      }
      setCurrent((value) => ({ ...value, title: updated.title, description: updated.description, status: updated.status, resolvedAt: updated.resolvedAt }));
      onChange(updated);
      return true;
    } catch {
      setError("Network error. Check your connection and try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit() {
    if (await patch({ title, description })) setEditing(false);
  }

  function downloadReport() {
    const report = buildBugReport(capture, current.title, current.description, capture.screenshot ? `${stem}.png` : undefined);
    saveBlob(new Blob([report], { type: "text/markdown;charset=utf-8" }), `${stem}.md`);
  }

  async function downloadScreenshot() {
    saveBlob(await (await fetch(capture.screenshot)).blob(), `${stem}.png`);
  }

  return (
    <Panel title="Bug details" onClose={onClose}>
      <header className="sticky top-0 z-10 flex items-start gap-3 border-b border-border bg-surface/95 p-5 backdrop-blur">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            Saved bug <StatusChip status={current.status} />
          </p>
          <h2 className="mt-1 break-words text-lg font-semibold leading-snug">{current.title}</h2>
          <p className="mt-1 text-sm text-muted">
            {capture.device.name} · saved {formatWhen(current.savedAt)}
          </p>
        </div>
        <button type="button" autoFocus onClick={onClose} aria-label="Close" className="rounded-lg border border-border px-2.5 py-1 text-lg leading-none text-muted hover:text-foreground">
          ×
        </button>
      </header>

      <div className="space-y-6 p-5">
        {error && (
          <p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
            {error}
          </p>
        )}

        {editing ? (
          <div className="space-y-3 text-sm">
            <label className="block font-medium">
              Title
              <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2" />
            </label>
            <label className="block font-medium">
              Notes
              <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} rows={5} className="mt-1 w-full resize-y rounded-lg border border-border bg-background px-3 py-2" />
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => void saveEdit()} disabled={busy || !title.trim()} className="rounded-xl bg-accent px-3.5 py-2 text-sm font-semibold text-accent-foreground hover:opacity-90 disabled:opacity-60">
                {busy ? "Saving…" : "Save changes"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setTitle(current.title);
                  setDescription(current.description);
                }}
                className={BUTTON}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <p className="whitespace-pre-wrap text-sm">{current.description || <span className="text-muted">No description.</span>}</p>
        )}

        {capture.screenshot ? (
          <div className="flex justify-center rounded-xl border border-border bg-background p-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- a data URL from our own capture */}
            <img src={capture.screenshot} alt={`Screenshot of ${capture.pageTitle || capture.pageUrl} on ${capture.device.name}`} className="max-h-[50vh] w-auto max-w-full object-contain" />
          </div>
        ) : (
          <p className="rounded-xl bg-background px-4 py-3 text-sm text-muted">This capture has no screenshot.</p>
        )}

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div className="col-span-2">
            <dt className="text-xs text-muted">Page</dt>
            <dd className="break-all font-medium">{capture.pageUrl}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Viewport</dt>
            <dd className="font-medium">
              {capture.device.viewport.width} × {capture.device.viewport.height}
              {capture.device.landscape ? " (landscape)" : ""}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Engine</dt>
            <dd className="font-medium">{capture.device.engine}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Captured</dt>
            <dd className="font-medium">{formatWhen(capture.capturedAt)}</dd>
          </div>
          {current.resolvedAt && (
            <div>
              <dt className="text-xs text-muted">Resolved</dt>
              <dd className="font-medium">{formatWhen(current.resolvedAt)}</dd>
            </div>
          )}
        </dl>

        <EvidenceList title="Console errors and warnings" lines={capture.consoleMessages.map((entry) => `[${entry.type}] ${entry.text}`)} />
        <EvidenceList title="Uncaught page errors" lines={capture.pageErrors} />
        <EvidenceList title="Failed requests" lines={capture.failedRequests.map((entry) => `${entry.url} (${entry.reason})`)} />
        <EvidenceList title="HTTP errors" lines={capture.httpErrors.map((entry) => `${entry.status} ${entry.url}`)} />

        <div className="flex flex-wrap gap-3 border-t border-border pt-4">
          <button
            type="button"
            onClick={() => void patch({ status: current.status === "open" ? "resolved" : "open" })}
            disabled={busy}
            className="rounded-xl bg-accent px-3.5 py-2 text-sm font-semibold text-accent-foreground hover:opacity-90 disabled:opacity-60"
          >
            {current.status === "open" ? "Mark resolved" : "Reopen"}
          </button>
          {!editing && (
            <button type="button" onClick={() => setEditing(true)} className={BUTTON}>
              Edit notes
            </button>
          )}
          <button type="button" onClick={downloadReport} className={BUTTON}>
            Download report
          </button>
          {capture.screenshot && (
            <button type="button" onClick={() => void downloadScreenshot()} className={BUTTON}>
              Download screenshot
            </button>
          )}
          <Link href={toolLink("test", capture.pageUrl)} className={BUTTON}>
            Test this page again
          </Link>
          <button type="button" onClick={onDelete} className="rounded-xl border border-danger/40 px-3.5 py-2 text-sm font-semibold text-danger transition hover:bg-danger/10">
            Delete
          </button>
        </div>
      </div>
    </Panel>
  );
}

/** The Bugs page: bugs saved from live sessions, with filters, search, a detail panel and downloads. */
export function BugsExplorer({ initial }: { initial: BugSummary[] }) {
  const [bugs, setBugs] = useState(initial);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [opened, setOpened] = useState<SavedBug | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openCount = bugs.filter((bug) => bug.status === "open").length;
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return bugs.filter((bug) => {
      if (filter !== "all" && bug.status !== filter) return false;
      return !needle || `${bug.title} ${bug.description} ${bug.pageUrl} ${bug.deviceName}`.toLowerCase().includes(needle);
    });
  }, [bugs, filter, query]);

  async function open(id: string) {
    setLoadingId(id);
    setError(null);
    try {
      const response = await fetch(`/api/bugs/${id}`, { cache: "no-store" });
      const data = (await response.json().catch(() => ({}))) as { bug?: SavedBug; message?: string };
      if (!response.ok || !data.bug) {
        setError(data.message ?? "That bug could not be opened.");
        if (response.status === 404) setBugs((list) => list.filter((bug) => bug.id !== id));
        return;
      }
      setOpened(data.bug);
    } catch {
      setError("Network error. Check your connection and try again.");
    } finally {
      setLoadingId(null);
    }
  }

  async function remove(id: string) {
    setError(null);
    try {
      const response = await fetch(`/api/bugs/${id}`, { method: "DELETE" });
      if (!response.ok && response.status !== 404) {
        setError("The bug could not be deleted. Try again.");
        return;
      }
      setBugs((list) => list.filter((bug) => bug.id !== id));
      setOpened(null);
      setConfirmId(null);
    } catch {
      setError("Network error. Check your connection and try again.");
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Bugs</h1>
          <p className="mt-1 text-sm text-muted">
            Bugs you saved from a live session.{" "}
            {bugs.length > 0 ? `${openCount} open, ${bugs.length - openCount} resolved.` : "Capture a bug while testing and choose Save to account."}
          </p>
        </div>
        <Link href="/test" className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground hover:opacity-90">
          Start testing
        </Link>
      </header>

      {error && (
        <p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      {bugs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface p-10 text-center">
          <p className="font-medium">No saved bugs yet</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            In a live session, open the session menu and choose Capture a bug. It grabs a screenshot plus the page&apos;s errors, and you can keep it here.
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label="Filter by status" className="flex rounded-xl border border-border bg-surface p-1">
              {FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={filter === item.id}
                  onClick={() => setFilter(item.id)}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent ${filter === item.id ? "bg-accent text-accent-foreground" : "text-muted hover:text-foreground"}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <label className="min-w-48 flex-1">
              <span className="sr-only">Search bugs</span>
              <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by title, page or device" className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm" />
            </label>
          </div>

          {shown.length === 0 ? (
            <p className="rounded-2xl border border-border bg-surface p-6 text-center text-sm text-muted">No bugs match.</p>
          ) : (
            <ul className="grid gap-3">
              {shown.map((bug) => (
                <li key={bug.id} className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
                  <div className="flex flex-wrap items-start gap-3">
                    <button type="button" onClick={() => void open(bug.id)} disabled={loadingId === bug.id} className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-accent">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{bug.title}</span>
                        <StatusChip status={bug.status} />
                      </span>
                      <span className="mt-1 block break-all text-sm text-muted">{bug.pageUrl}</span>
                      <span className="mt-1 block text-xs text-muted">
                        {bug.deviceName} · {formatWhen(bug.savedAt)} · {evidenceTotal(bug)} {evidenceTotal(bug) === 1 ? "error" : "errors"} caught
                      </span>
                    </button>
                    {confirmId === bug.id ? (
                      <span className="flex items-center gap-2 text-sm">
                        <button type="button" onClick={() => void remove(bug.id)} className="rounded-lg bg-danger px-3 py-1.5 font-semibold text-white">
                          Delete
                        </button>
                        <button type="button" onClick={() => setConfirmId(null)} className="rounded-lg border border-border px-3 py-1.5">
                          Keep
                        </button>
                      </span>
                    ) : (
                      <button type="button" onClick={() => setConfirmId(bug.id)} aria-label={`Delete ${bug.title}`} className="rounded-lg border border-border px-3 py-1.5 text-sm text-muted hover:border-danger hover:text-danger">
                        Delete
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {opened && (
        <BugDetail
          key={opened.id}
          bug={opened}
          onClose={() => setOpened(null)}
          onChange={(summary) => setBugs((list) => list.map((bug) => (bug.id === summary.id ? { ...bug, ...summary } : bug)))}
          onDelete={() => void remove(opened.id)}
        />
      )}
    </div>
  );
}
