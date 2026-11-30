"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  ancestorPaths,
  isVoidTag,
  visibleRows,
  type BoxSides,
  type ElementDetails,
  type ElementNode,
  type ElementRow,
  type ElementsSnapshot,
  type ViewportRect,
} from "@/lib/testing/elements";
import { Disclosure, FilterInput, ToolbarButton, ToolbarDivider, toolbarClass } from "./devtools-parts";

const POLL_INTERVAL_MS = 4000;
const INDENT_PX = 14;

type Props = {
  sessionId: string | null;
  /** The Elements tab is showing. The page is only read while it is. */
  active: boolean;
  /** Shown instead of the tree, for example before a test has started. */
  emptyMessage: string | null;
  /** "Select an element" is on: the next click on the device picks an element instead of reaching the page. */
  inspecting: boolean;
  onInspectingChange: (on: boolean) => void;
  /** Where to draw the highlight over the live picture, or null to remove it. */
  onHighlight: (rect: ViewportRect | null) => void;
  /** An element picked on the device. A new `seq` is a new pick. */
  picked: { seq: number; element: ElementDetails } | null;
  /** The server refused because the account is not on Pro (for example, the subscription ended). */
  onPlanRequired: (message: string) => void;
};

type Reply<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

async function request<T>(sessionId: string, query: string): Promise<Reply<T>> {
  try {
    const response = await fetch(`/api/browser-sessions/${sessionId}/elements${query}`, { cache: "no-store" });
    const data = (await response.json().catch(() => ({}))) as T & { message?: string };
    if (response.ok) return { ok: true, data };
    return { ok: false, status: response.status, message: data.message ?? "The page could not be read." };
  } catch {
    return { ok: false, status: 0, message: "Network error. Check your connection." };
  }
}

function InspectIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 2.5h6M2.5 2.5v6M13.5 6V2.5H10M2.5 13.5H6" />
      <path d="M7.5 7.5l6 2.2-2.5 1-1 2.5z" />
    </svg>
  );
}

function RefreshIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13 8a5 5 0 1 1-1.6-3.7M13 2.5V5h-2.5" />
    </svg>
  );
}

/** The opening tag with coloured parts, as Chrome draws it. */
function OpenTag({ node }: { node: Extract<ElementNode, { kind: "element" }> }) {
  return (
    <>
      <span className="text-[var(--dt-tag)]">&lt;{node.tag}</span>
      {node.attrs.map(([name, value]) => (
        <span key={name}>
          {" "}
          <span className="text-[var(--dt-attr-name)]">{name}</span>
          {value !== "" && (
            <>
              <span className="text-[var(--dt-text-2)]">=</span>
              <span className="text-[var(--dt-attr-value)]">&quot;{value}&quot;</span>
            </>
          )}
        </span>
      ))}
      <span className="text-[var(--dt-tag)]">&gt;</span>
    </>
  );
}

function RowContent({ row }: { row: ElementRow }) {
  const { node } = row;
  if (node.kind === "text") return <span className="break-all text-[var(--dt-text)]">&quot;{node.text}&quot;</span>;
  if (node.kind === "comment") return <span className="break-all text-[var(--dt-comment)]">&lt;!-- {node.text} --&gt;</span>;
  if (row.closing) return <span className="text-[var(--dt-tag)]">&lt;/{node.tag}&gt;</span>;
  const empty = node.children.length === 0 && node.hiddenChildren === 0;
  return (
    <span className="break-all">
      <OpenTag node={node} />
      {/* A closed element shows an ellipsis and its closing tag on the same line, and an empty one just closes. */}
      {row.expandable && !row.open && <span className="text-[var(--dt-text-2)]">…</span>}
      {((row.expandable && !row.open) || (empty && !isVoidTag(node.tag))) && <span className="text-[var(--dt-tag)]">&lt;/{node.tag}&gt;</span>}
      {row.open && node.hiddenChildren > 0 && <span className="ml-1 text-[var(--dt-text-2)]">… {node.hiddenChildren} more not shown</span>}
    </span>
  );
}

const sideNumbers = (sides: BoxSides) => [sides.top, sides.right, sides.bottom, sides.left].map((value) => (value === 0 ? "–" : String(Math.round(value * 10) / 10)));

/** One ring of the box model: its four numbers around whatever sits inside it. */
function Layer({ label, sides, color, children }: { label: string; sides: BoxSides; color: string; children: ReactNode }) {
  const [top, right, bottom, left] = sideNumbers(sides);
  return (
    <div className="relative px-9 py-5 text-center text-[10px]" style={{ background: color, color: "#202124" }}>
      <span className="absolute left-1.5 top-0.5 text-[9px] opacity-70">{label}</span>
      <span className="absolute left-1/2 top-0.5 -translate-x-1/2">{top}</span>
      <span className="absolute right-1.5 top-1/2 -translate-y-1/2">{right}</span>
      <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2">{bottom}</span>
      <span className="absolute left-1.5 top-1/2 -translate-y-1/2">{left}</span>
      {children}
    </div>
  );
}

/** The box model as nested boxes, with the numbers in each layer, like Chrome's. */
function BoxModel({ box, size }: { box: ElementDetails["box"]; size: { width: number; height: number } }) {
  return (
    <div role="img" aria-label={`Box model: ${box.content.width} by ${box.content.height} content, ${size.width} by ${size.height} in total`} className="font-mono">
      <Layer label="margin" sides={box.margin} color="#f9cc9d">
        <Layer label="border" sides={box.border} color="#fddd9b">
          <Layer label="padding" sides={box.padding} color="#c3d08b">
            <div className="px-2 py-1.5 text-[10px]" style={{ background: "#8cb6c0", color: "#202124" }}>
              {box.content.width} × {box.content.height}
            </div>
          </Layer>
        </Layer>
      </Layer>
    </div>
  );
}

function Details({ element }: { element: ElementDetails }) {
  const [copied, setCopied] = useState(false);

  async function copyHtml() {
    try {
      await navigator.clipboard.writeText(element.html);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // The clipboard can be blocked. The markup stays selectable in the box below.
    }
  }

  const heading = "mb-1 mt-3 text-[10px] font-semibold uppercase tracking-wide text-[var(--dt-text-2)]";
  return (
    <div className="space-y-0 p-2">
      <p className="dt-mono break-all text-[var(--dt-tag)]">
        &lt;{element.tag}&gt; <span className="text-[var(--dt-text-2)]">{element.size.width} × {element.size.height}</span>
      </p>
      {!element.rect && <p className="mt-1 text-[var(--dt-text-2)]">This element has no box on the page, so nothing is highlighted.</p>}

      <h3 className={heading}>Box model</h3>
      <BoxModel box={element.box} size={element.size} />

      <h3 className={heading}>Attributes ({element.attrs.length})</h3>
      {element.attrs.length === 0 ? (
        <p className="text-[var(--dt-text-2)]">None.</p>
      ) : (
        <dl className="dt-mono space-y-0.5">
          {element.attrs.map(([name, value]) => (
            <div key={name} className="break-all">
              <dt className="inline text-[var(--dt-attr-name)]">{name}</dt>
              <dd className="inline">
                <span className="text-[var(--dt-text-2)]">: </span>
                <span className="text-[var(--dt-attr-value)]">{value === "" ? "(empty)" : value}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}

      <h3 className={heading}>Computed</h3>
      <dl className="dt-mono space-y-0.5">
        {element.styles.map(([name, value]) => (
          <div key={name} className="break-all">
            <dt className="inline text-[var(--dt-attr-name)]">{name}</dt>
            <dd className="inline">
              <span className="text-[var(--dt-text-2)]">: </span>
              {value}
            </dd>
          </div>
        ))}
      </dl>

      <h3 className={heading}>Markup</h3>
      <button
        type="button"
        onClick={() => void copyHtml()}
        className="mb-1 rounded-[3px] border border-[var(--dt-border)] px-2 py-0.5 text-[11px] text-[var(--dt-accent)] hover:bg-[var(--dt-hover)] focus-visible:outline-2 focus-visible:outline-[var(--dt-accent)]"
      >
        {copied ? "Copied" : "Copy markup"}
      </button>
      <pre className="dt-mono dt-scroll max-h-32 overflow-auto whitespace-pre-wrap break-all rounded-[3px] bg-[var(--dt-stripe)] p-1.5">
        {element.html}
        {element.htmlTruncated ? "…" : ""}
      </pre>
    </div>
  );
}

/**
 * The Elements tab: the live page's DOM as a tree, and for the selected element its box model, attributes and computed
 * styles. The selected element is outlined on the device, and "Select an element" picks one by clicking on the device.
 * It is read-only: nothing here can change the page. The tree refreshes while the tab is showing, and open branches and the
 * selection are remembered by address, so a refresh does not close them.
 */
export function DevtoolsElements({ sessionId, active, emptyMessage, inspecting, onInspectingChange, onHighlight, picked, onPlanRequired }: Props) {
  const [snapshot, setSnapshot] = useState<ElementsSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);
  /** Branches the reader opened or closed. Anything not listed follows the default: `<html>` and `<body>` are open. */
  const [overrides, setOverrides] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [details, setDetails] = useState<ElementDetails | null>(null);
  const [filter, setFilter] = useState("");
  const [appliedPick, setAppliedPick] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);
  const selectedRef = useRef<string | null>(null);
  const selectSeq = useRef(0);
  const treeRef = useRef<HTMLDivElement>(null);
  const planRequiredRef = useRef(onPlanRequired);
  const highlightRef = useRef(onHighlight);
  const inspectingChangeRef = useRef(onInspectingChange);
  useEffect(() => {
    planRequiredRef.current = onPlanRequired;
    highlightRef.current = onHighlight;
    inspectingChangeRef.current = onInspectingChange;
    selectedRef.current = selectedPath;
  });

  // A pick made on the device selects that element and opens the branches above it. Adjusted while rendering, as React
  // advises for state that follows a prop, so there is no flash of the old selection.
  if (picked && picked.seq !== appliedPick) {
    setAppliedPick(picked.seq);
    setSelectedPath(picked.element.path);
    setDetails(picked.element);
    setOverrides((current) => {
      const next = new Map(current);
      for (const path of ancestorPaths(picked.element.path)) next.set(path, true);
      return next;
    });
    setFilter("");
  }

  // Read the page while the tab is showing: at once, then every few seconds, and when Refresh is pressed.
  useEffect(() => {
    if (!sessionId || !active) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The fingerprint of the tree shown now. Starting over after Refresh or a tab switch always reads the whole tree.
    let knownHash = "";

    async function tick() {
      const tree = await request<{ snapshot?: ElementsSnapshot; unchanged?: boolean; hash: string }>(sessionId!, knownHash ? `?known=${knownHash}` : "");
      if (cancelled) return;
      if (!tree.ok && tree.status === 403) {
        planRequiredRef.current(tree.message);
        return;
      }
      if (!tree.ok && tree.status === 404) {
        setEnded(true);
        return;
      }
      if (tree.ok) {
        setError(null);
        // The server answers "unchanged" for a page that has not changed, so an idle page costs a few bytes and no re-render.
        knownHash = tree.data.hash;
        const fresh = tree.data.snapshot;
        if (fresh) setSnapshot(fresh);
      } else {
        setError(tree.message);
      }
      // The selected element may have moved or resized, so its details and highlight are read again.
      const path = selectedRef.current;
      if (path && tree.ok) {
        const one = await request<{ element: ElementDetails }>(sessionId!, `?path=${path}`);
        if (cancelled) return;
        if (one.ok && selectedRef.current === path) setDetails(one.data.element);
      }
      if (!cancelled) timer = setTimeout(tick, POLL_INTERVAL_MS);
    }
    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [sessionId, active, refreshTick]);

  // Outline the selected element on the device while this tab is showing, and take the outline away otherwise.
  const rect = active && details ? details.rect : null;
  useEffect(() => {
    highlightRef.current(rect);
  }, [rect]);
  // Closing DevTools, or ending the session, takes the outline away and turns picking off.
  useEffect(
    () => () => {
      highlightRef.current(null);
      inspectingChangeRef.current(false);
    },
    [],
  );

  // Keep the selected row in view when it changes, for example after a pick.
  useEffect(() => {
    if (!selectedPath || !active) return;
    // Scrolls the tree only. scrollIntoView would also scroll the page around the panel.
    const tree = treeRef.current;
    const row = tree?.querySelector<HTMLElement>(`[data-path="${selectedPath}"]:not([data-closing])`);
    if (!tree || !row) return;
    const top = row.offsetTop;
    const bottom = top + row.offsetHeight;
    if (top < tree.scrollTop) tree.scrollTop = top;
    else if (bottom > tree.scrollTop + tree.clientHeight) tree.scrollTop = bottom - tree.clientHeight;
  }, [selectedPath, active, snapshot]);

  const rows = useMemo(() => (snapshot ? visibleRows(snapshot.root, overrides, filter) : []), [snapshot, overrides, filter]);
  const selectable = rows.filter((row) => !row.closing);

  async function selectPath(path: string, isElement: boolean) {
    const seq = ++selectSeq.current;
    setSelectedPath(path);
    if (!isElement || !sessionId) {
      setDetails(null);
      return;
    }
    const one = await request<{ element: ElementDetails }>(sessionId, `?path=${path}`);
    if (selectSeq.current !== seq) return;
    if (one.ok) {
      setDetails(one.data.element);
      setError(null);
    } else {
      setDetails(null);
      setError(one.message);
    }
  }

  function toggle(row: ElementRow) {
    if (!row.expandable) return;
    setOverrides((current) => new Map(current).set(row.node.path, !row.open));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = selectable.findIndex((row) => row.node.path === selectedPath);
    const current = index >= 0 ? selectable[index] : null;
    let handled = true;
    if (event.key === "ArrowDown") {
      const next = selectable[Math.min(selectable.length - 1, index + 1)];
      if (next) void selectPath(next.node.path, next.node.kind === "element");
    } else if (event.key === "ArrowUp") {
      const previous = selectable[Math.max(0, index - 1)];
      if (previous) void selectPath(previous.node.path, previous.node.kind === "element");
    } else if (event.key === "ArrowRight" && current?.expandable) {
      if (!current.open) toggle(current);
      else {
        const child = selectable[index + 1];
        if (child) void selectPath(child.node.path, child.node.kind === "element");
      }
    } else if (event.key === "ArrowLeft" && current) {
      if (current.open) toggle(current);
      else {
        const parent = [...selectable.slice(0, Math.max(0, index))].reverse().find((row) => row.depth < current.depth);
        if (parent) void selectPath(parent.node.path, true);
      }
    } else if (event.key === "Enter" && current?.expandable) {
      toggle(current);
    } else {
      handled = false;
    }
    if (handled) event.preventDefault();
  }

  const status = emptyMessage ?? (ended ? "This browser session has ended." : null);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className={toolbarClass}>
        <button
          type="button"
          aria-pressed={inspecting}
          title="Select an element on the device to inspect it"
          aria-label="Select an element on the device to inspect it"
          onClick={() => onInspectingChange(!inspecting)}
          disabled={!sessionId || ended}
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px] focus-visible:outline-2 focus-visible:outline-[var(--dt-accent)] disabled:opacity-40 ${
            inspecting ? "bg-[var(--dt-selected)] text-[var(--dt-accent)]" : "text-[var(--dt-text-2)] hover:bg-[var(--dt-hover)] hover:text-[var(--dt-text)]"
          }`}
        >
          <InspectIcon />
        </button>
        <ToolbarButton label="Refresh the tree" onClick={() => setRefreshTick((value) => value + 1)} disabled={!sessionId || ended}>
          <RefreshIcon />
        </ToolbarButton>
        <ToolbarDivider />
        <FilterInput value={filter} onChange={setFilter} label="Filter elements by tag, attribute or text" />
        <span className="ml-auto truncate pr-1 text-[var(--dt-text-2)]" aria-live="polite">
          {inspecting ? "Click an element on the device" : snapshot ? `${snapshot.nodeCount} nodes${snapshot.truncated ? " (part of the page is not shown)" : ""}` : ""}
        </span>
      </div>

      {status ? (
        <p role="status" className="flex flex-1 items-center justify-center p-4 text-center text-[var(--dt-text-2)]">
          {status}
        </p>
      ) : (
        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
            {error && !snapshot ? (
              <p role="alert" className="p-3 text-[var(--dt-error-text)]">
                {error}
              </p>
            ) : !snapshot ? (
              <p role="status" className="p-3 text-[var(--dt-text-2)]">
                Reading the page…
              </p>
            ) : (
              <div
                ref={treeRef}
                role="tree"
                aria-label="Page elements"
                tabIndex={0}
                onKeyDown={onKeyDown}
                className="dt-mono dt-scroll relative min-h-0 flex-1 overflow-auto py-1 leading-[18px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--dt-accent)]"
              >
                <p className="px-2 text-[var(--dt-text-2)]">&lt;!DOCTYPE html&gt;</p>
                {rows.length === 0 && <p className="px-2 py-2 text-[var(--dt-text-2)]">Nothing matches that filter.</p>}
                {rows.map((row) => {
                  const selected = !row.closing && row.node.path === selectedPath;
                  return (
                    <div
                      key={`${row.node.path}${row.closing ? "/end" : ""}`}
                      role={row.closing ? "presentation" : "treeitem"}
                      aria-level={row.closing ? undefined : row.depth + 1}
                      aria-selected={row.closing ? undefined : selected}
                      aria-expanded={row.closing || !row.expandable ? undefined : row.open}
                      data-path={row.node.path}
                      data-closing={row.closing ? "" : undefined}
                      onClick={row.closing ? undefined : () => void selectPath(row.node.path, row.node.kind === "element")}
                      onDoubleClick={row.closing ? undefined : () => toggle(row)}
                      className={`flex cursor-default items-start gap-1 pr-2 ${selected ? "bg-[var(--dt-selected)] text-[var(--dt-selected-text)]" : "hover:bg-[var(--dt-hover)]"}`}
                      style={{ paddingLeft: 8 + row.depth * INDENT_PX }}
                    >
                      <span className="mt-[5px] flex h-2 w-2 shrink-0 items-center justify-center">
                        {row.expandable && (
                          <button
                            type="button"
                            tabIndex={-1}
                            aria-label={row.open ? "Collapse" : "Expand"}
                            onClick={(event) => {
                              event.stopPropagation();
                              toggle(row);
                            }}
                            className="flex h-3 w-3 items-center justify-center"
                          >
                            <Disclosure open={row.open} />
                          </button>
                        )}
                      </span>
                      <RowContent row={row} />
                    </div>
                  );
                })}
              </div>
            )}
            {details && (
              <nav aria-label="Path to the selected element" className="dt-mono dt-scroll flex shrink-0 items-center gap-1 overflow-x-auto whitespace-nowrap border-t border-[var(--dt-border)] bg-[var(--dt-toolbar)] px-2 py-0.5">
                {details.breadcrumb.map((label, index) => {
                  const paths = [...ancestorPaths(details.path), details.path];
                  return (
                    <button
                      key={paths[index]}
                      type="button"
                      onClick={() => void selectPath(paths[index], true)}
                      aria-current={index === details.breadcrumb.length - 1 ? "true" : undefined}
                      className={`rounded-[3px] px-1 hover:bg-[var(--dt-hover)] focus-visible:outline-2 focus-visible:outline-[var(--dt-accent)] ${
                        index === details.breadcrumb.length - 1 ? "bg-[var(--dt-selected)] text-[var(--dt-selected-text)]" : "text-[var(--dt-text-2)]"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </nav>
            )}
          </div>
          <aside aria-label="Element details" className="dt-scroll hidden min-w-[220px] max-w-[45%] basis-[38%] overflow-auto border-l border-[var(--dt-border)] sm:block">
            {details ? (
              <Details key={details.path} element={details} />
            ) : (
              <p className="p-3 text-[var(--dt-text-2)]">
                {selectedPath ? "Text and comments have no box or styles." : "Select an element to see its box model, attributes and styles."}
              </p>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
