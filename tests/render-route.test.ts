/**
 * The render route: the query it accepts, and the one thing it must never
 * lose — its tenant scope.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { isArtboardKind, one, renderUrl, side, slideIndex, MAX_SIDE } from "@/lib/visual/render-args";

const PAGE = "src/app/render/[id]/[pid]/page.tsx";
const CLIENT = "src/app/render/[id]/[pid]/render-one.tsx";
const read = (f: string) => readFileSync(f, "utf8");

describe("render args", () => {
  it("takes a side the channel asks for", () => {
    expect(side("1584", 1080)).toBe(1584);
    expect(side("396", 1350)).toBe(396);
  });

  it("falls back rather than rendering nonsense", () => {
    for (const bad of [undefined, "", "abc", "0", "-5", "NaN", "Infinity", String(MAX_SIDE + 1)]) {
      expect(side(bad, 1080), `side(${String(bad)})`).toBe(1080);
    }
  });

  it("renders whole pixels, never a fraction of one", () => {
    // A 1079.5px file is not the channel's size.
    expect(side("1079.5", 1080)).toBe(1080);
    expect(Number.isInteger(side("1583.4", 1080))).toBe(true);
  });

  it("reads a slide index, and distrusts anything else", () => {
    expect(slideIndex("3")).toBe(3);
    expect(slideIndex("0")).toBe(0);
    for (const bad of [undefined, "", "-1", "1.5", "abc", "64", "9999"]) expect(slideIndex(bad), `slideIndex(${String(bad)})`).toBe(0);
  });

  it("knows the three artboards and nothing else", () => {
    for (const k of ["post", "quote", "carousel"]) expect(isArtboardKind(k)).toBe(true);
    for (const k of ["banner", "POST", "", null, undefined, 1, {}]) expect(isArtboardKind(k), String(k)).toBe(false);
  });

  it("takes the first value when a query key repeats", () => {
    expect(one(["post", "quote"])).toBe("post");
    expect(one("post")).toBe("post");
    expect(one(undefined)).toBeUndefined();
  });

  it("builds a URL that the route reads back unchanged", () => {
    const u = renderUrl("t1", "p1", { item: "i1", kind: "post", w: 1584, h: 396, frame: 2 });
    const q = new URLSearchParams(u.split("?")[1]);
    expect(u.startsWith("/render/t1/p1?")).toBe(true);
    expect(side(q.get("w") ?? undefined, 0)).toBe(1584);
    expect(side(q.get("h") ?? undefined, 0)).toBe(396);
    expect(slideIndex(q.get("frame") ?? undefined)).toBe(2);
    expect(isArtboardKind(q.get("kind"))).toBe(true);
  });

  it("leaves out a size it was not given, so the format's own frame wins", () => {
    expect(renderUrl("t1", "p1", { item: "i1", kind: "quote" })).toBe("/render/t1/p1?item=i1&kind=quote");
  });
});

describe("the render route's tenant scope", () => {
  // INV-1. A render page that reached the database any other way would serve
  // one tenant's artboard to another, which is the one bug class we cannot ship.
  it("goes through projectScope, like every other page", () => {
    const src = read(PAGE);
    expect(src).toContain("projectScope");
    expect(src.match(/const \{ scope[^}]*\} = await projectScope\(id, pid\)/)).toBeTruthy();
  });

  it("finds the piece in the scoped list, never by a query of its own", () => {
    const src = read(PAGE);
    // The item comes out of listContent(scope) — not a lookup by id, which
    // would not be scoped by the project the URL names.
    expect(src).toContain("listContent(scope)");
    expect(src).toMatch(/items\.find\(\(i\) => i\.id === itemId\)/);
    expect(src).toContain("notFound()");
  });

  it("asks for nothing without the scope", () => {
    const src = read(PAGE);
    const loaders = src.match(/\b(listContent|loadFoundation|listVisuals|getWorkspace|loadPackForWorkspace|logoUrl|brandFontUploads|pictureVersions)\([^)]*\)/g) ?? [];
    expect(loaders.length).toBeGreaterThan(6);
    for (const call of loaders) expect(call, `${call} must be scoped`).toContain("scope");
  });
});

describe("the readiness signal", () => {
  // Measured 17 December: a page can report itself visible and still never run
  // an animation frame, because nothing is composited. Headless Chromium does
  // the same, so a signal that waits on a frame waits for ever.
  it("never waits on an animation frame", () => {
    // The call, not the word: the file explains in prose why it avoids one.
    const code = read(CLIENT).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/requestAnimationFrame\s*\(/);
    expect(code).toMatch(/setTimeout\s*\(/);
  });

  it("gives up loudly rather than hanging", () => {
    const src = read(CLIENT);
    expect(src).toContain('READY_ATTR, "error"');
    expect(src).toMatch(/SETTLE_MS/);
  });
});
