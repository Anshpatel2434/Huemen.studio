/**
 * T6 -- infographics.
 *
 * The kinds, the layouts, the selector and the rules are his
 * (06-formats/infographic.md, 07-visual-system/visual-selector.md and
 * how-the-eye-reads.md), so they are asserted against what he wrote.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  INFOGRAPHIC_KINDS, KIND_LAYOUT, LIMITS, listIsTwoColumn, needsNumbers,
  parseInfographic, unsupportedFigures, type Infographic,
} from "@/lib/visual/infographic";
import { NO_VISUAL, selectVisual, splitToCarousel } from "@/lib/visual/selector";

const src = (p: string) => readFileSync(p, "utf8");
const piece = (body: string, hook = "A hook", cta = "") => ({ hook, body, cta });

describe("the kinds are his, not ours", () => {
  it("is the seven on his format card", () => {
    expect([...INFOGRAPHIC_KINDS].sort()).toEqual(
      ["chart", "comparison", "framework", "list", "process", "stat", "timeline"].sort(),
    );
    const card = src("sahil_gandhi_files/System Brain/System Brain/06-formats/infographic.md");
    for (const k of ["Stat card", "Chart", "Comparison", "Process", "Timeline", "List", "Framework"]) {
      expect(card).toContain(k);
    }
  });

  it("keeps his layout line for each", () => {
    expect(KIND_LAYOUT.stat).toContain("One number, large");
    expect(KIND_LAYOUT.comparison).toBe("Two columns.");
    expect(KIND_LAYOUT.process).toContain("numbered");
  });

  it("holds a stat to one item, because his line says one number", () => {
    expect(LIMITS.stat).toEqual({ min: 1, max: 1 });
    const two = parseInfographic({ kind: "stat", title: "t", items: [{ label: "a", value: "1" }, { label: "b", value: "2" }] });
    expect(two!.items).toHaveLength(1);
  });

  it("sends a list past six to two columns, his layout line", () => {
    expect(listIsTwoColumn(6)).toBe(false);
    expect(listIsTwoColumn(7)).toBe(true);
  });
});

describe("what comes back is never trusted", () => {
  it("refuses a kind it does not know, or a shape with no title", () => {
    expect(parseInfographic({ kind: "pie", title: "t", items: [{ label: "a" }] })).toBeNull();
    expect(parseInfographic({ kind: "list", title: "", items: [{ label: "a" }] })).toBeNull();
    expect(parseInfographic(null)).toBeNull();
    expect(parseInfographic("a list of things")).toBeNull();
  });

  it("refuses a kind with too few items to be that kind", () => {
    // One bar is not a chart; it is a stat card wearing a chart's name.
    expect(parseInfographic({ kind: "chart", title: "t", items: [{ label: "a", value: "1" }] })).toBeNull();
  });

  it("keeps only one emphasis: if two stand out, neither does", () => {
    // how-the-eye-reads, check 3.
    const out = parseInfographic({
      kind: "list", title: "t",
      items: [{ label: "a", emphasis: true }, { label: "b", emphasis: true }, { label: "c" }],
    })!;
    expect(out.items.filter((i) => i.emphasis)).toHaveLength(1);
    expect(out.items[0].emphasis).toBe(true);
  });

  it("takes the two column headings only for a comparison", () => {
    expect(parseInfographic({ kind: "comparison", title: "t", items: [{ label: "a" }, { label: "b" }], sides: ["Before", "After"] })!.sides).toEqual(["Before", "After"]);
    expect(parseInfographic({ kind: "list", title: "t", items: [{ label: "a" }, { label: "b" }], sides: ["x", "y"] })!.sides).toBeUndefined();
  });
});

describe("his rule 8: no numbers, no chart", () => {
  const body = "Churn fell from 18% to 7% over the quarter.";

  it("catches a figure that is in no one's writing", () => {
    const made: Infographic = { kind: "stat", title: "t", items: [{ label: "churn", value: "93%" }] };
    expect(unsupportedFigures(made, body)).toEqual(["93%"]);
  });

  it("lets a figure through that the piece actually states", () => {
    const real: Infographic = { kind: "stat", title: "t", items: [{ label: "churn", value: "18%" }] };
    expect(unsupportedFigures(real, body)).toEqual([]);
  });

  it("reads a figure written another way as the same figure", () => {
    const real: Infographic = { kind: "stat", title: "t", items: [{ label: "fee", value: "2,400" }] };
    expect(unsupportedFigures(real, "The fee is 2400 a month.")).toEqual([]);
  });

  it("only asks it of the kinds that print a figure", () => {
    expect(needsNumbers("stat")).toBe(true);
    expect(needsNumbers("chart")).toBe(true);
    expect(needsNumbers("process")).toBe(false);
    const steps: Infographic = { kind: "process", title: "t", items: [{ label: "a", value: "99" }, { label: "b" }] };
    expect(unsupportedFigures(steps, "nothing numeric here")).toEqual([]);
  });

  it("is enforced in code, not asked for in the prompt", () => {
    // A model told to be careful about numbers will say that it was.
    const run = src("src/lib/pipeline/infographic.ts");
    expect(run).toContain("unsupportedFigures");
    expect(run.indexOf("unsupportedFigures")).toBeLessThan(run.indexOf("return { info"));
  });
});

describe("the selector is his table", () => {
  it("answers his first question: some pieces need no visual", () => {
    const out = selectVisual(piece("Just some plain words with nothing in them."), { quotable: false });
    expect(out).toEqual({ none: NO_VISUAL });
    expect(NO_VISUAL).toContain("repeat the text in a box");
  });

  it("reads what the content is made of", () => {
    expect(one(selectVisual(piece("Step 1: do this. Step 2: do that.")))).toBe("process");
    expect(one(selectVisual(piece("We chose email instead of calls, rather than meetings.")))).toBe("comparison");
    expect(one(selectVisual(piece("In 2021 we started. In 2024 we stopped.")))).toBe("timeline");
    expect(one(selectVisual(piece("- one point\n- another point\n- a third")))).toBe("list");
    expect(one(selectVisual(piece("Churn fell to 7% last year.")))).toBe("stat");
    expect(one(selectVisual(piece("Revenue 40% up, costs 12% down, churn 7% lower.")))).toBe("chart");
  });

  it("does not run at all when the person named a kind", () => {
    // His "don't use when": a choice is never overridden.
    const out = selectVisual(piece("Step 1: do this. Step 2: do that."), { named: "framework" });
    expect(one(out)).toBe("framework");
  });

  it("will not use the same kind three times running", () => {
    const steps = piece("Step 1: do this. Step 2: do that.\n- one\n- two\n- three");
    expect(one(selectVisual(steps))).toBe("process");
    expect(one(selectVisual(steps, { recent: ["process", "process"] }))).not.toBe("process");
  });

  it("still draws when there is nothing else to pick", () => {
    // The rule is about repetition, not about refusing to draw.
    const only = piece("Step 1: do this. Step 2: do that.");
    expect(one(selectVisual(only, { recent: ["process", "process"], quotable: false }))).toBe("process");
  });

  it("splits to a carousel when it cannot be read on a phone", () => {
    expect(splitToCarousel("process", 5)).toBe(false);
    expect(splitToCarousel("process", 6)).toBe(true);
    expect(splitToCarousel("stat", 50)).toBe(false);
  });
});

describe("it is drawn as code, never as a picture", () => {
  it("has a template for every kind", () => {
    const tpl = src("src/app/w/[id]/p/[pid]/visual/infographic-layouts.tsx");
    for (const k of INFOGRAPHIC_KINDS) expect(tpl).toContain(`case "${k}"`);
  });

  it("takes its sizes and spacing from the workspace's own tokens (T7)", () => {
    const tpl = src("src/app/w/[id]/p/[pid]/visual/infographic-layouts.tsx");
    expect(tpl).toContain("tokens.spacing.scale");
    expect(tpl).toContain("tokens.leading");
    expect(tpl).toContain("tokens.tracking");
    // The same ramp the floor measures, not a second one.
    expect(tpl).toContain("TYPE_BASE");
  });

  it("never fades a whole block, only its ground", () => {
    // Fading the block takes the words down with it, which is the exact
    // failure the legibility floor exists to stop.
    const tpl = src("src/app/w/[id]/p/[pid]/visual/infographic-layouts.tsx");
    expect(tpl).not.toMatch(/opacity: it\.emphasis \? 1 : 0\.0/);
  });

  it("puts the source on the image, which is his check", () => {
    expect(src("src/app/w/[id]/p/[pid]/visual/infographic-layouts.tsx")).toContain("info.source");
  });

  it("asks no image model to draw any of it", () => {
    const run = src("src/lib/pipeline/infographic.ts");
    expect(run).not.toContain("drawPicture");
    expect(run).not.toContain("runpod");
  });

  it("shares one design across a piece's artboards", () => {
    // An infographic that wrote its own tweaks silently overrode the design
    // the person had set for the rest of the piece (18 December).
    expect(src("src/lib/data/pipeline.ts")).toContain("const design = sibling ? parseDesign(sibling)");
  });
});

function one(out: ReturnType<typeof selectVisual>): string {
  return "none" in out ? "none" : out.kind;
}
