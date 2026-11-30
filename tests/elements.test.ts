import { describe, expect, it } from "vitest";
import { ancestorPaths, isVoidTag, nodeSearchText, openTagText, parsePath, selectorLabel, visibleRows, type ElementNode } from "../src/lib/testing/elements";

function el(path: string, tag: string, children: ElementNode[] = [], attrs: [string, string][] = [], hiddenChildren = 0): ElementNode {
  return { kind: "element", path, tag, attrs, children, hiddenChildren };
}
const text = (path: string, value: string): ElementNode => ({ kind: "text", path, text: value });

/** <html><head><title>Hi</title></head><body><div id="app" class="shell wide"><p>Hello</p><img src="/a.png"></div></body></html> */
function page(): ElementNode {
  return el("0", "html", [
    el("0.0", "head", [el("0.0.0", "title", [text("0.0.0.0", "Hi")])]),
    el("0.1", "body", [el("0.1.0", "div", [el("0.1.0.0", "p", [text("0.1.0.0.0", "Hello")]), el("0.1.0.1", "img", [], [["src", "/a.png"]])], [["id", "app"], ["class", "shell wide"]])]),
  ]);
}

describe("element addresses", () => {
  it("accepts the root and child indexes", () => {
    expect(parsePath("0")).toEqual([0]);
    expect(parsePath("0.1.3")).toEqual([0, 1, 3]);
  });

  it.each([[""], ["1"], ["0."], ["0..1"], ["0.-1"], ["0.a"], ["0.1e3"], ["0 .1"], ["0.1234567"], ["../0"], [Array(90).fill("0").join(".")]])("rejects %j", (value) => {
    expect(parsePath(value)).toBeNull();
  });

  it("lists every ancestor of a path, from the root down", () => {
    expect(ancestorPaths("0")).toEqual([]);
    expect(ancestorPaths("0.2")).toEqual(["0"]);
    expect(ancestorPaths("0.2.1.4")).toEqual(["0", "0.2", "0.2.1"]);
  });
});

describe("naming elements", () => {
  it("writes a selector from the tag, id and the first two classes", () => {
    expect(selectorLabel("div", [["id", "app"], ["class", "a b c"]])).toBe("div#app.a.b");
    expect(selectorLabel("p", [])).toBe("p");
    expect(selectorLabel("p", [["class", "  "]])).toBe("p");
  });

  it("writes an opening tag with its attributes, leaving out the value of a bare one", () => {
    expect(openTagText(el("0", "a", [], [["href", "/x"], ["hidden", ""]]) as Extract<ElementNode, { kind: "element" }>)).toBe('<a href="/x" hidden>');
  });

  it("knows which tags are void", () => {
    expect(isVoidTag("img")).toBe(true);
    expect(isVoidTag("div")).toBe(false);
  });

  it("matches on tag, attributes, and the text of text and comment nodes", () => {
    expect(nodeSearchText(el("0", "div", [], [["id", "App"]]))).toContain("id=app");
    expect(nodeSearchText(text("0.0", "Hello World"))).toBe("hello world");
  });
});

describe("rows shown in the tree", () => {
  it("opens html and body by default and leaves the rest closed", () => {
    const rows = visibleRows(page(), new Map(), "");
    // html, head (closed), body, div (closed), then the closing tags of body and html.
    expect(rows.map((row) => `${row.closing ? "/" : ""}${row.node.kind === "element" ? row.node.tag : "text"}`)).toEqual(["html", "head", "body", "div", "/body", "/html"]);
    expect(rows.find((row) => row.node.path === "0.0")).toMatchObject({ expandable: true, open: false, depth: 1 });
  });

  it("follows what the reader opened or closed", () => {
    const rows = visibleRows(page(), new Map([["0.1.0", true], ["0.1", false]]), "");
    // body is closed by the reader, so its children are not listed even though div was set open. A closed element shows
    // its closing tag on its own line, so only html gets a separate closing row.
    expect(rows.map((row) => `${row.closing ? "/" : ""}${row.node.path}`)).toEqual(["0", "0.0", "0.1", "/0"]);
    const open = visibleRows(page(), new Map([["0.1.0", true]]), "");
    expect(open.map((row) => `${row.closing ? "/" : ""}${row.node.path}`)).toContain("0.1.0.0");
    expect(open.map((row) => `${row.closing ? "/" : ""}${row.node.path}`)).toContain("/0.1.0");
  });

  it("gives text nodes no arrow, and an empty element no closing row", () => {
    const rows = visibleRows(page(), new Map([["0.1.0", true], ["0.1.0.0", true]]), "");
    expect(rows.find((row) => row.node.path === "0.1.0.0.0")).toMatchObject({ expandable: false, closing: false });
    expect(rows.filter((row) => row.node.path === "0.1.0.1")).toHaveLength(1);
  });

  it("lets an element with hidden children be opened, and says so when there is nothing else in it", () => {
    const root = el("0", "html", [el("0.0", "body", [el("0.0.0", "div", [], [], 40)])]);
    const row = visibleRows(root, new Map(), "").find((item) => item.node.path === "0.0.0");
    expect(row).toMatchObject({ expandable: true, open: false });
  });

  it("with a filter, lists only matches and the branches that hold them, all open", () => {
    const rows = visibleRows(page(), new Map(), "hello");
    expect(rows.filter((row) => !row.closing).map((row) => row.node.path)).toEqual(["0", "0.1", "0.1.0", "0.1.0.0", "0.1.0.0.0"]);
    expect(visibleRows(page(), new Map(), "#APP").filter((row) => !row.closing).map((row) => row.node.path)).toEqual([]);
    expect(visibleRows(page(), new Map(), "id=app").filter((row) => !row.closing).map((row) => row.node.path)).toEqual(["0", "0.1", "0.1.0"]);
  });

  it("gives a filtered element a closing row only when some of its children are shown", () => {
    // The div matches on its id, but none of its children do, so it has nothing between its opening and closing tag.
    const rows = visibleRows(page(), new Map(), "id=app").map((row) => `${row.closing ? "/" : ""}${row.node.path}`);
    expect(rows).toEqual(["0", "0.1", "0.1.0", "/0.1", "/0"]);
  });

  it("returns no rows when nothing matches the filter, which the tab reports as no match", () => {
    expect(visibleRows(page(), new Map(), "zzz")).toEqual([]);
  });
});
