/**
 * What the DevTools Elements tab shows: a bounded snapshot of the live page's DOM, and the details of one element.
 * Types and pure helpers only, so the browser and the server share them. The page is read in browser-sessions.ts.
 * Everything here is read-only: nothing in the tab can change the page.
 */

export const MAX_ELEMENT_NODES = 1_500;
export const MAX_ELEMENT_DEPTH = 40;
export const MAX_ATTRIBUTES = 24;
export const MAX_ATTRIBUTE_VALUE = 200;
export const MAX_NODE_TEXT = 200;
export const MAX_OUTER_HTML = 2_000;
/** The deepest path the server will follow, so a crafted address cannot make it walk forever. */
const MAX_PATH_DEPTH = 80;

export type ElementAttribute = [name: string, value: string];

/**
 * One node of the tree. `path` addresses it from the page's root element: "0" is `<html>`, "0.1" is its second child node,
 * "0.1.3" that node's fourth child node. Every kind of child node counts, including the blank text between tags, so the
 * same path finds the same node again as long as the page has not changed.
 */
export type ElementNode =
  | {
      kind: "element";
      path: string;
      tag: string;
      attrs: ElementAttribute[];
      children: ElementNode[];
      /** Children left out of this snapshot, because the page is larger than the tab shows. */
      hiddenChildren: number;
    }
  | { kind: "text"; path: string; text: string }
  | { kind: "comment"; path: string; text: string };

export type ElementsSnapshot = {
  url: string;
  title: string;
  root: ElementNode;
  nodeCount: number;
  /** Part of the page was left out. The tab says so. */
  truncated: boolean;
};

/** A box on the page as 0 to 1 of the viewport's width and height, so it can be drawn over the live picture at any size. */
export type ViewportRect = { x: number; y: number; width: number; height: number };

export type BoxSides = { top: number; right: number; bottom: number; left: number };

export type ElementDetails = {
  path: string;
  tag: string;
  attrs: ElementAttribute[];
  /** Ancestors from the root down to this element, written like a selector: "body", "div#app.shell". */
  breadcrumb: string[];
  /** Where the element is in the viewport. Null when it has no box, for example `display: none`. */
  rect: ViewportRect | null;
  /** Rendered size in CSS pixels. */
  size: { width: number; height: number };
  box: { margin: BoxSides; border: BoxSides; padding: BoxSides; content: { width: number; height: number } };
  /** A few computed properties, in the order shown. */
  styles: [name: string, value: string][];
  /** The element's markup, cut short. */
  html: string;
  htmlTruncated: boolean;
};

/** The computed properties listed in the details pane. */
export const DETAIL_STYLES = [
  "display",
  "position",
  "width",
  "height",
  "margin",
  "padding",
  "color",
  "background-color",
  "font-family",
  "font-size",
  "font-weight",
  "line-height",
  "text-align",
  "opacity",
  "overflow",
  "z-index",
  "visibility",
] as const;

/** Elements whose markup has no closing tag. */
const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);

export function isVoidTag(tag: string): boolean {
  return VOID_TAGS.has(tag);
}

/** The path as child indexes, or null when it is not a valid address. The first number is always 0, the root element. */
export function parsePath(path: string): number[] | null {
  if (!/^0(\.\d{1,6})*$/.test(path)) return null;
  const parts = path.split(".").map(Number);
  return parts.length <= MAX_PATH_DEPTH ? parts : null;
}

/** Every ancestor of a path, from the root down, not including the path itself. "0.2.1" gives "0" and "0.2". */
export function ancestorPaths(path: string): string[] {
  const parts = path.split(".");
  const ancestors: string[] = [];
  for (let length = 1; length < parts.length; length += 1) ancestors.push(parts.slice(0, length).join("."));
  return ancestors;
}

/** `div#app.shell`: the tag, then the id, then up to two classes. Used for the breadcrumb. */
export function selectorLabel(tag: string, attrs: ElementAttribute[]): string {
  const id = attrs.find(([name]) => name === "id")?.[1].trim();
  const classes = (attrs.find(([name]) => name === "class")?.[1] ?? "").split(/\s+/).filter(Boolean).slice(0, 2);
  return `${tag}${id ? `#${id}` : ""}${classes.map((name) => `.${name}`).join("")}`;
}

/** The opening tag as written: `<a href="/x" class="btn">`. */
export function openTagText(node: Extract<ElementNode, { kind: "element" }>): string {
  const attrs = node.attrs.map(([name, value]) => (value === "" ? ` ${name}` : ` ${name}="${value}"`)).join("");
  return `<${node.tag}${attrs}>`;
}

/** The text a filter is matched against: tag, attributes, and the text of a text or comment node. */
export function nodeSearchText(node: ElementNode): string {
  if (node.kind === "element") return `${node.tag} ${node.attrs.map(([name, value]) => `${name}=${value}`).join(" ")}`.toLowerCase();
  return node.text.toLowerCase();
}

export type ElementRow = {
  node: ElementNode;
  depth: number;
  /** The row can be opened: an element with children, or some left out of the snapshot. */
  expandable: boolean;
  open: boolean;
  /** The row that closes an open element, such as `</div>`. It cannot be selected. */
  closing: boolean;
};

/**
 * The rows to draw, in order. A row is open when the reader opened it, or by default for `<html>` and `<body>`. With a
 * filter, only the nodes that match it or hold a match are listed, all opened, so a match is never hidden in a closed branch.
 */
export function visibleRows(root: ElementNode, overrides: ReadonlyMap<string, boolean>, filter: string): ElementRow[] {
  const needle = filter.trim().toLowerCase();
  const rows: ElementRow[] = [];

  function holdsMatch(node: ElementNode): boolean {
    if (nodeSearchText(node).includes(needle)) return true;
    return node.kind === "element" && node.children.some(holdsMatch);
  }

  function walk(node: ElementNode, depth: number) {
    if (needle && !holdsMatch(node)) return;
    const expandable = node.kind === "element" && (node.children.length > 0 || node.hiddenChildren > 0);
    const open = needle
      ? true
      : (overrides.get(node.path) ?? (node.kind === "element" && (node.tag === "html" || node.tag === "body")));
    rows.push({ node, depth, expandable, open: expandable && open, closing: false });
    if (node.kind === "element" && expandable && open) {
      const before = rows.length;
      for (const child of node.children) walk(child, depth + 1);
      // An open element ends with its closing tag, as in Chrome. Only an element with children on show gets one: with a
      // filter, an element can be listed for its own sake while every child is hidden.
      if (rows.length > before) rows.push({ node, depth, expandable: false, open: false, closing: true });
    }
  }

  walk(root, 0);
  return rows;
}
