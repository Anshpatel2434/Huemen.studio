/**
 * T7 -- the design system past colour and type, his legibility floor as a
 * measurement, and the training loop.
 *
 * His own files are the specification (System Brain 07-visual-system), so the
 * numbers are asserted against what he wrote, not against what reads nicely.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BRAIN_PRESENT } from "./brain-fixtures";
import {
  CANVAS_FLOOR, FLOOR_CANVAS_WIDTH, PAGE_FLOOR, checkCanvasFloor, checkPageFloor, sendsItBack,
} from "@/lib/visual/legibility";
import { DEFAULT_TOKENS, isDefaultTokens, parseTokens, tokenLines } from "@/lib/visual/tokens";
import { DEFAULT_TWEAKS, SMALLEST_MULTIPLIER, renderedPx } from "@/lib/visual/design";
import { lookCheck } from "@/lib/visual/look-check";
import { DESIGN_THRESHOLD, sayProposal, sayValue } from "@/lib/data/design-training";
import { visualTokens } from "@/lib/visual/core";

const src = (p: string) => readFileSync(p, "utf8");

describe("his legibility floor, as numbers", () => {
  it("keeps the sizes he wrote, for a 1080 canvas", () => {
    expect(FLOOR_CANVAS_WIDTH).toBe(1080);
    expect(CANVAS_FLOOR.smallest).toBe(24);
    expect(CANVAS_FLOOR.keyDetail).toBe(32);
    expect(CANVAS_FLOOR.headline).toBe(48);
  });

  it("drops the large-text exception, as he says to", () => {
    expect(CANVAS_FLOOR.contrast).toBe(4.5);
    const f = checkCanvasFloor({ width: 1080, type: [], contrasts: [{ label: "A 72px headline", ratio: 3.1 }] });
    // 3:1 passes WCAG for large text. His floor does not allow that.
    expect(f).toHaveLength(1);
    expect(f[0].detail).toContain("phone");
    expect(sendsItBack(f)).toBe(true);
  });

  it("scales the floor with the canvas, because the floor is about the thumbnail", () => {
    // 24 on 1080 is 48 on 2160: the same apparent size.
    const big = checkCanvasFloor({ width: 2160, type: [{ role: "smallest", px: 30, label: "The sign-off" }] });
    expect(big).toHaveLength(1);
    expect(big[0].detail).toContain("48");
  });

  it("adds his bonus for thin, script or condensed type", () => {
    expect(CANVAS_FLOOR.thinTypeBonus).toBe(12);
    const ok = checkCanvasFloor({ width: 1080, type: [{ role: "smallest", px: 26, label: "A caption" }] });
    const thin = checkCanvasFloor({ width: 1080, type: [{ role: "smallest", px: 26, thin: true, label: "A caption" }] });
    expect(ok).toHaveLength(0);
    expect(thin).toHaveLength(1);
    expect(thin[0].detail).toContain("36");
  });

  it("carries his other three canvas rules", () => {
    const f = checkCanvasFloor({ width: 1080, type: [], textOverPhotoBare: true, meaningByColourAlone: true, altText: "" });
    expect(f.map((x) => x.check)).toEqual(["Text over a photo", "Meaning carried by colour alone", "Alt text"]);
    // Alt text is written beside the picture, so it does not send the picture back.
    expect(f.filter((x) => x.severity === "fail")).toHaveLength(2);
  });

  // His file is gitignored (public repo), so this check is skipped where it is absent.
  it.skipIf(!BRAIN_PRESENT)("is the file he wrote it in", () => {
    const floor = src("sahil_gandhi_files/System Brain/System Brain/07-visual-system/legibility-floor.md");
    expect(floor).toContain("24");
    expect(floor).toContain("4.5");
    expect(floor.toLowerCase()).toContain("large-text exception");
  });
});

describe("his 6 December table, for text read on a screen", () => {
  it("keeps the numbers he added", () => {
    expect(PAGE_FLOOR.bodyPx).toBe(16);
    expect(PAGE_FLOOR.lineChars).toEqual({ min: 45, max: 75 });
    expect(PAGE_FLOOR.bodyLeading).toEqual({ min: 1.5, max: 1.7 });
    expect(PAGE_FLOOR.typeStep).toBe(1.25);
    expect(PAGE_FLOOR.dominantHeading).toBe(3);
  });

  it("calls a heading under twice the body the same level, in his words", () => {
    const f = checkPageFloor({ bodyPx: 16, dominantHeadingPx: 28 });
    expect(f).toHaveLength(1);
    expect(f[0].detail).toContain("same level");
    expect(f[0].severity).toBe("fail");
  });

  it("flags two type sizes that are too close to read as different", () => {
    const f = checkPageFloor({ bodyPx: 16, sizes: [16, 18] });
    expect(f.some((x) => x.check === "Step between type sizes")).toBe(true);
  });

  it("will not have body text in capitals", () => {
    expect(checkPageFloor({ bodyPx: 16, bodyInCapitals: true }).some((x) => x.severity === "fail")).toBe(true);
  });

  it("passes a page built to his table", () => {
    expect(
      checkPageFloor({ bodyPx: 16, lineChars: 62, bodyLeading: 1.6, headingLeading: 1.15, sizes: [16, 20, 26, 34, 48], dominantHeadingPx: 48, accentShare: 0.09 }),
    ).toHaveLength(0);
  });
});

describe("the floor is measured on what the product actually draws", () => {
  it("catches the type-size slider taking small text under 24px", () => {
    // The ramp: the eyebrow is 0.5 of a 16px unit on a 300 base, so at 1080
    // and the slider's lowest setting it renders at 23px.
    const px = renderedPx(SMALLEST_MULTIPLIER, 1080, 0.8);
    expect(px).toBeLessThan(CANVAS_FLOOR.smallest);
    const r = lookCheck({
      palette: ["#FF3429"], fonts: ["Inter"], scheme: { bg: "#000000", fg: "#FFFFFF", accent: "#FF3429" },
      tweaks: { ...DEFAULT_TWEAKS, scale: 0.8 }, headline: "Short line", canvasWidth: 1080,
    });
    expect(r.findings.some((f) => f.text.includes("23") && f.text.includes("24"))).toBe(true);
  });

  it("says nothing about the floor at the standard size", () => {
    const r = lookCheck({
      palette: ["#FF3429"], fonts: ["Inter"], scheme: { bg: "#000000", fg: "#FFFFFF", accent: "#FF3429" },
      tweaks: DEFAULT_TWEAKS, headline: "Short line", canvasWidth: 1080,
    });
    expect(r.findings.some((f) => f.text.includes("Smallest size"))).toBe(false);
  });

  it("reads the same ramp the artboards draw with", () => {
    // A floor reading a different ramp from the one that draws is a floor that
    // passes a visual nobody can read.
    const layouts = src("src/app/w/[id]/p/[pid]/visual/visual-layouts.tsx");
    expect(layouts).toContain("TYPE_UNIT");
    expect(layouts).toContain("TYPE_BASE");
  });

  it("measures the width the file is exported at, not the artboard on screen", () => {
    expect(src("src/app/w/[id]/p/[pid]/visual/visual-board.tsx")).toContain("canvasWidth: fmt.frame.w");
  });
});

describe("the system past colour and type", () => {
  it("covers everything he listed", () => {
    // "Colours, typography, how spacing should be managed, corners, shadows,
    // line height, letter spacing, components... some assets" -- 03:21.
    const t = DEFAULT_TOKENS;
    expect(t.spacing.scale.length).toBeGreaterThan(4);
    expect(t.radius.md).toBeGreaterThanOrEqual(0);
    expect(t.shadow.sm).toBeTruthy();
    expect(t.leading.body).toBeGreaterThan(1);
    expect(t.tracking.caps).toBeGreaterThan(0);
    expect(t.typeScale.length).toBeGreaterThan(4);
  });

  it("defaults to values that pass his own floor", () => {
    const t = DEFAULT_TOKENS;
    expect(checkPageFloor({ bodyPx: t.bodyPx, bodyLeading: t.leading.body, headingLeading: t.leading.heading, sizes: t.typeScale.map((s) => s * t.bodyPx) })).toHaveLength(0);
  });

  it("builds its spacing from one scale, which is his rule", () => {
    expect(DEFAULT_TOKENS.spacing.scale.every((n) => n % DEFAULT_TOKENS.spacing.step === 0)).toBe(true);
    expect(tokenLines(DEFAULT_TOKENS).join(" ")).toContain("reads as a template");
  });

  it("will not read back a line height that makes a wall of text", () => {
    expect(parseTokens({ leading: { body: 1 } }).leading.body).toBeGreaterThanOrEqual(PAGE_FLOOR.bodyLeading.min);
    expect(parseTokens({ bodyPx: 11 }).bodyPx).toBeGreaterThanOrEqual(PAGE_FLOOR.bodyPx);
  });

  it("falls back rather than breaking on anything it does not know", () => {
    expect(parseTokens(null)).toEqual(DEFAULT_TOKENS);
    expect(parseTokens("nonsense")).toEqual(DEFAULT_TOKENS);
    expect(parseTokens({ typeScale: ["x"] }).typeScale).toEqual(DEFAULT_TOKENS.typeScale);
    expect(isDefaultTokens(parseTokens({}))).toBe(true);
  });

  it("reaches the prompt, so a model writing a visual gets numbers not adjectives", () => {
    const lines = tokenLines(DEFAULT_TOKENS).join("\n");
    expect(lines).toContain("Spacing");
    expect(lines).toContain("Corners");
    expect(lines).toContain("Line height");
    expect(lines).toContain("Letter spacing");
    expect(src("src/lib/visual/core.ts")).toContain("tokenLines(parseTokens(core.tokens))");
  });

  it("is in the file a designer is handed, with the rules beside it", () => {
    const file = visualTokens({ brand: "B", palette: ["#000000"], fonts: ["Inter"], imageStyleNotes: "", core: {} });
    expect(file.tokens.spacing.step).toBe(4);
    expect(file.rules.canvas.smallest).toBe(24);
    expect(file.rules.note).toContain("measurement");
  });
});

describe("the design system learns", () => {
  it("offers a correction back only once it is a habit", () => {
    // Past his own "three times makes a pattern", so a run of experiments is
    // not read as a decision.
    expect(DESIGN_THRESHOLD).toBeGreaterThan(3);
  });

  it("counts where the correction landed, so the proposal is sayable", () => {
    expect(sayValue("scale", "1.1")).toBe("110%");
    expect(sayProposal("scale", "1.1", 4)).toBe("You have set type size to 110% on 4 pieces.");
  });

  it("counts nothing when the person left the defaults alone", () => {
    // Agreement is not a signal: counting it would propose the default back.
    const s = src("src/lib/data/design-training.ts");
    expect(s).toContain("if (!moved.length) return;");
  });

  it("changes nothing until the person says yes", () => {
    const s = src("src/lib/data/design-training.ts");
    // The write to the visual identity is reachable only past the accept.
    expect(s).toContain("if (!accept) return true;");
    expect(s.indexOf("if (!accept) return true;")).toBeLessThan(s.indexOf("UPDATE visual_identities"));
  });

  it("keeps a declined correction from coming straight back", () => {
    expect(src("migrations/0035_design_signals.sql")).toContain("declined");
  });

  it("is read where a new piece gets its first design, or it means nothing", () => {
    expect(src("src/lib/data/pipeline.ts")).toContain("parseDesign(kept ?? { tweaks: learned })");
  });

  it("never loses a save to a failed count", () => {
    expect(src("src/app/w/[id]/p/[pid]/pipeline-actions.ts")).toContain("design signal not recorded");
  });

  it("is isolated per tenant, forced, like every other table", () => {
    const sql = src("migrations/0035_design_signals.sql");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("FORCE ROW LEVEL SECURITY");
    expect(sql).toContain("tenant_id = app_current_tenant()");
  });
});
