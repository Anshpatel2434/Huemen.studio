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

  it("waits for the pictures, not only the text", () => {
    // A visual whose heading is drawn into the image has NO live text, so the
    // text conditions pass instantly — an empty list is all true. Without this
    // the file is a blank rectangle whenever the picture is slow.
    const src = read(CLIENT);
    expect(src).toMatch(/querySelectorAll\("img"\)/);
    expect(src).toMatch(/\.complete && .*naturalWidth > 0/);
    // `complete` is true for a picture that failed, so width is checked too.
    expect(src).toContain("picture never loaded");
  });

  it("gives up loudly rather than hanging", () => {
    const src = read(CLIENT);
    expect(src).toContain('READY_ATTR, "error"');
    expect(src).toMatch(/SETTLE_MS/);
  });
});

describe("the render session", () => {
  // The headless browser must be a real signed-in person, not a hole.
  it("is a real session, checked the same way, that dies in two minutes", async () => {
    const src = readFileSync("src/lib/auth/index.ts", "utf8");
    // Minted with the same encode() and the same session_version, so getSession
    // still rejects a signed-out, disabled or archived account.
    expect(src).toMatch(/export async function renderSessionCookie\(userId: string\)/);
    // Built from the account row, never from what the caller believes, so a
    // cookie cannot claim a tenant or a role the account does not have.
    expect(src).toMatch(/const a = await getAccount\(userId\)/);
    expect(src).toMatch(/a\.status !== "active" \|\| a\.tenantStatus !== "active"/);
    expect(src).toMatch(/encode\(session, a\.sessionVersion, RENDER_SESSION_MS\)/);
    expect(src).toMatch(/RENDER_SESSION_MS = 2 \* 60 \* 1000/);
  });

  it("the renderer carries that cookie and nothing else", () => {
    const src = readFileSync("src/lib/visual/render.ts", "utf8");
    expect(src).toContain("renderSessionCookie");
    expect(src).toContain("page.setCookie");
    // No side door: nothing that would let a render skip the tenant check.
    expect(src).not.toMatch(/service[_-]?role|bypassRls|SUPERUSER|DATABASE_ADMIN_URL/i);
  });

  it("always closes the browser, so a failure does not leak one", () => {
    const src = readFileSync("src/lib/visual/render.ts", "utf8");
    expect(src).toMatch(/finally\s*\{[\s\S]*browser\?\.close\(\)/);
  });

  it("fails loudly rather than returning a half-drawn file", () => {
    const src = readFileSync("src/lib/visual/render.ts", "utf8");
    // A render that half-worked is a PNG with fallback fonts that nobody can
    // spot by looking, so every bad path throws instead of returning.
    for (const guard of ["did not settle", "answered ${res.status()}", "no size", "rendered nothing"]) {
      expect(src, guard).toContain(guard);
    }
  });
});

describe("keeping the file", () => {
  const SRC = "src/lib/data/renders.ts";

  it("gives each file its own row, hung off the design it came from", () => {
    const src = readFileSync(SRC, "utf8");
    // One row per image, the way a picture is stored. A carousel is eight
    // images, not one, and a list of keys inside the design row's JSON would
    // hide what exists and orphan files whenever a piece loses a slide.
    expect(src).toMatch(/INSERT INTO image_assets/);
    expect(src).toMatch(/'render'/);
    expect(src).toMatch(/parent_id = \$1 AND kind = 'render'/);
    // The design row stays a design: it is not where a derived file lives.
    expect(src).not.toMatch(/UPDATE image_assets\s+SET storage_key/);
  });

  it("maps each artboard to the row it is stored as", () => {
    const src = readFileSync(SRC, "utf8");
    for (const pair of ["post: \"single\"", "quote: \"quote_card\"", "carousel: \"carousel_frame\""]) {
      expect(src).toContain(pair);
    }
  });

  it("keeps the file under the tenant's own prefix", () => {
    // Storage keys are tenant-prefixed (INV-1): a signed link to one cannot
    // be walked sideways into another workspace's renders.
    expect(readFileSync(SRC, "utf8")).toMatch(/tenantKey\(scope\.tenantId, "renders"/);
  });

  it("logs a render as a render, never as an image", () => {
    const src = readFileSync(SRC, "utf8");
    // A render costs CPU, not credits. Logging it as 'image' would put it
    // beside paid calls and misreport what was spent.
    expect(src).not.toMatch(/kind: "image"/);
    expect((src.match(/kind: "render"/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it("writes a log line whether it worked or not", () => {
    const src = readFileSync(SRC, "utf8");
    expect(src).toMatch(/status: "ok"/);
    expect(src).toMatch(/const fail = async/);
    expect(src).toMatch(/error: message/);
  });

  it("never hands the browser a size it cannot read", () => {
    // A NaN width comes back as 'Failed to deserialize params.width', which
    // tells a caller nothing. Measured, not guessed: it happened.
    const src = readFileSync("src/lib/visual/render.ts", "utf8");
    expect(src).toMatch(/Number\.isFinite\(v\) && v > 0/);
  });
});

describe("the render job", () => {
  const H = "src/lib/jobs/handlers.ts";

  it("is in the registry beside the other visual work", () => {
    expect(readFileSync(H, "utf8")).toMatch(/visual_render: visualRender/);
  });

  it("crosses the set off one at a time so a lost lease resumes", () => {
    const src = readFileSync(H, "utf8");
    const job = src.slice(src.indexOf("const visualRender"), src.indexOf("const pillarDrafts"));
    // The set is worked out once and saved, then each item is saved as it lands.
    expect(job).toMatch(/let items = \(progress as Partial<VisualRenderProgress>\)\.items/);
    expect(job).toMatch(/if \(item\.done\) continue/);
    expect(job).toMatch(/await save\(\{ items \}\)/);
    expect(job).toMatch(/return \{ done: false \}/);
  });

  it("does not let one bad visual sink the rest", () => {
    const src = readFileSync(H, "utf8");
    const job = src.slice(src.indexOf("const visualRender"), src.indexOf("const pillarDrafts"));
    // Eight files and a clear note beat nothing at all.
    expect(job).toMatch(/catch \(e\) \{\s*item\.error = userMessage\(e\)/);
    expect(job).toMatch(/failed: items\.length - made\.length/);
  });

  it("says once that the server cannot render, rather than failing nine times", () => {
    const src = readFileSync(H, "utf8");
    const job = src.slice(src.indexOf("const visualRender"), src.indexOf("const pillarDrafts"));
    expect(job).toMatch(/if \(!canRender\(\)\) throw new JobStop/);
    expect(readFileSync("src/app/w/[id]/p/[pid]/export/actions.ts", "utf8")).toMatch(/if \(!canRender\(\)\) return \{ ok: false/);
  });

  it("offers the kept files on links that expire and cannot be walked sideways", () => {
    const src = readFileSync("src/lib/data/renders.ts", "utf8");
    expect(src).toMatch(/appSignedUrl\(r\.storage_key, 8 \* 60 \* 60\)/);
    // Scoped to the project, so another workspace's rows are never listed.
    expect(src).toMatch(/WHERE project_id = \$1/);
  });
});

describe("a carousel is as many files as it has slides", () => {
  it("knows its real place, not its place in the array it was handed", () => {
    // CarouselFrames asks for text, numbers itself and draws its progress bar
    // by the index within `slides`. The renderer passes ONE slide, so without
    // firstIndex/total every frame came back as the hook, numbered "1 / 1" —
    // seven byte-identical files that looked like a working carousel.
    const src = readFileSync("src/app/w/[id]/p/[pid]/visual/visual-layouts.tsx", "utf8");
    expect(src).toMatch(/const pos = firstIndex \+ k/);
    expect(src).toMatch(/const n = total \?\? slides\.length/);
    expect(src).toMatch(/\{pos \+ 1\}\/\{n\}/);
    expect(src).toMatch(/text\(\{ kind: "slide", index: pos \}\)/);
    // The progress bar runs the carousel's length, not the array's.
    expect(src).toMatch(/Array\.from\(\{ length: n \}/);
    expect(src).not.toMatch(/background: p\.bold.*j <= k /);
  });

  it("leaves the board exactly as it was", () => {
    // Both default to the array, so the strip on the Visual page is unchanged.
    const src = readFileSync("src/app/w/[id]/p/[pid]/visual/visual-layouts.tsx", "utf8");
    expect(src).toMatch(/firstIndex = 0/);
    expect(src).toMatch(/total\?: number/);
  });

  it("tells the lone frame which slide it is", () => {
    const src = readFileSync(CLIENT, "utf8");
    expect(src).toMatch(/firstIndex=\{frame\} total=\{slides\.length\}/);
    // The call to action is named by its place in the carousel, not in the array.
    expect(src).toMatch(/ctaIndex=\{slides\.findIndex/);
  });

  it("renders one file per slide and prunes what a shorter piece left behind", () => {
    const h = readFileSync("src/lib/jobs/handlers.ts", "utf8");
    const job = h.slice(h.indexOf("const visualRender"), h.indexOf("const pillarDrafts"));
    expect(job).toMatch(/const frames = frameCount\(artboard, piece\)/);
    expect(job).toMatch(/for \(let frame = 0; frame < frames; frame\+\+\)/);
    // Only frame 0 prunes: it is the one that knows the set is being re-made.
    expect(job).toMatch(/frames: item\.frame === 0 \? item\.frames : undefined/);

    const r = readFileSync("src/lib/data/renders.ts", "utf8");
    expect(r).toMatch(/\(params->>'frame'\)::int >= \$3/);
    // Replaced, not versioned: a file derived in three seconds is not history.
    expect(r).toMatch(/storage\(\)\.delete\(old\)/);
  });
});
