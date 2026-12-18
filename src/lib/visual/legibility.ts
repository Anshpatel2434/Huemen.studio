/**
 * The legibility floor (T7, System Brain 07-visual-system/legibility-floor.md).
 *
 * His file, as code. It is a *rule* on his shelf, not a suggestion, and he
 * says how it runs: "Checked by measurement on the rendered file. A fail sends
 * the visual back." So the numbers here are his, the comparisons are
 * arithmetic, and nothing is a model's opinion.
 *
 * Two tables, because he wrote two. The first is for an image on a fixed
 * canvas (a post image, a quote card, a carousel frame). The second, added 6
 * December, is for running text on a page read on screen (a PDF guide, a
 * document export).
 *
 * Pure and client-safe: the canvas shows the same findings as the server.
 */

// ------------------------------------------------- the canvas floor (his first table) ---

/**
 * Type sizes are for a 1080-wide canvas, which is the width his table names.
 * A different canvas scales them: the floor is about what a thumb-sized
 * rendering can resolve, so it travels with the width.
 */
export const FLOOR_CANVAS_WIDTH = 1080;

export const CANVAS_FLOOR = {
  /** "Smallest text on a 1080-wide canvas: 24. For handles, sources, footnotes only." */
  smallest: 24,
  /** "Key details: 32 to 40." */
  keyDetail: 32,
  /** "Headline: 48 or more." */
  headline: 48,
  /** "Thin, script or condensed type: add 8 to 12." The careful end of his range. */
  thinTypeBonus: 12,
  /** "Contrast, text against its background: 4.5 to 1 for ALL text. Do not use the large-text exception." */
  contrast: 4.5,
} as const;

// ------------------------------------------------- the page floor (his 6 December table) ---

export const PAGE_FLOOR = {
  /** "Body text size: 16 pixels or more." */
  bodyPx: 16,
  /** "Line length for prose: 45 to 75 characters." */
  lineChars: { min: 45, max: 75 },
  /** "Line spacing: body 1.5 to 1.7; headings 1.1 to 1.2." */
  bodyLeading: { min: 1.5, max: 1.7 },
  headingLeading: { min: 1.1, max: 1.2 },
  /** "Each at least a quarter larger than the last." */
  typeStep: 1.25,
  /** "A heading that must dominate: about three times the body size. Under twice reads as the same level." */
  dominantHeading: 3,
  sameLevelBelow: 2,
  /** "Icons, borders and marks that carry meaning: 3 to 1 against their background." */
  markContrast: 3,
  /** "Accent colour: about a tenth of the surface." */
  accentShare: 0.1,
} as const;

export type FloorSeverity = "fail" | "warn";

export interface FloorFinding {
  severity: FloorSeverity;
  /** What was measured, in his words where he gave them. */
  check: string;
  /** The measurement and the minimum, so nobody has to take it on trust. */
  detail: string;
}

export interface CanvasType {
  /** What the text is: decides which minimum applies. */
  role: "headline" | "keyDetail" | "smallest";
  /** Rendered size in pixels at `width`. */
  px: number;
  /** Thin, script or condensed faces need his 8-to-12 bonus. */
  thin?: boolean;
  label: string;
}

export interface CanvasCheckInput {
  width: number;
  type: CanvasType[];
  /** Measured contrast of text against what is behind it, lowest first. */
  contrasts?: { label: string; ratio: number }[];
  /** True when text sits over a photo with no solid colour behind it. */
  textOverPhotoBare?: boolean;
  /** True when something in the visual is told apart by colour and nothing else. */
  meaningByColourAlone?: boolean;
  /** His last row: "Alt text: written for every image." */
  altText?: string | null;
}

const minimumFor = (t: CanvasType, width: number): number => {
  const base = CANVAS_FLOOR[t.role];
  const scaled = (base * width) / FLOOR_CANVAS_WIDTH;
  return t.thin ? scaled + (CANVAS_FLOOR.thinTypeBonus * width) / FLOOR_CANVAS_WIDTH : scaled;
};

const round = (n: number): string => (Math.round(n * 10) / 10).toString();

/**
 * Check one rendered visual against his canvas table.
 *
 * Everything here is a `fail` rather than a `warn` except alt text, because
 * his rule is "a fail sends the visual back" and he lists no exceptions. Alt
 * text is a warn only because it is written beside the visual rather than in
 * it, so it can still be added after the picture is right.
 */
export function checkCanvasFloor(input: CanvasCheckInput): FloorFinding[] {
  const out: FloorFinding[] = [];
  const width = input.width > 0 ? input.width : FLOOR_CANVAS_WIDTH;

  for (const t of input.type) {
    const min = minimumFor(t, width);
    if (t.px + 0.01 < min) {
      out.push({
        severity: "fail",
        check: t.thin ? "Smallest size, with the bonus thin type needs" : "Smallest size for this kind of text",
        detail: `${t.label} renders at ${round(t.px)}px; the floor here is ${round(min)}px${t.thin ? " (thin, script or condensed type adds 12)" : ""}.`,
      });
    }
  }

  for (const c of input.contrasts ?? []) {
    if (c.ratio + 0.01 < CANVAS_FLOOR.contrast) {
      out.push({
        severity: "fail",
        // His note on why: the large-text exception is dropped "because phones
        // shrink the image".
        check: "Contrast, text against its background",
        detail: `${c.label} measures ${round(c.ratio)} to 1; every piece of text needs ${CANVAS_FLOOR.contrast} to 1. The large-text exception does not apply, because a phone shrinks the image.`,
      });
    }
  }

  if (input.textOverPhotoBare) {
    out.push({ severity: "fail", check: "Text over a photo", detail: "Words sit straight on the picture. They need a solid colour behind them." });
  }
  if (input.meaningByColourAlone) {
    out.push({ severity: "fail", check: "Meaning carried by colour alone", detail: "Something here is told apart by its colour and nothing else. Add a label or a shape." });
  }
  if (input.altText !== undefined && !input.altText?.trim()) {
    out.push({ severity: "warn", check: "Alt text", detail: "No alt text yet. Where the platform has none, it goes in the caption." });
  }
  return out;
}

// ------------------------------------------------- the page floor ---

export interface PageCheckInput {
  /** Body size in CSS pixels. */
  bodyPx: number;
  /** Characters per line of prose, measured on the rendered page. */
  lineChars?: number;
  bodyLeading?: number;
  headingLeading?: number;
  /** The type scale in use, smallest first. */
  sizes?: number[];
  /** The size of the heading meant to dominate. */
  dominantHeadingPx?: number;
  /** True when body text is set in capitals. */
  bodyInCapitals?: boolean;
  /** Share of the surface the accent colour covers, 0 to 1. */
  accentShare?: number;
}

/** Check running text on a page against his 6 December table. */
export function checkPageFloor(input: PageCheckInput): FloorFinding[] {
  const out: FloorFinding[] = [];
  const f = PAGE_FLOOR;

  if (input.bodyPx + 0.01 < f.bodyPx) {
    out.push({ severity: "fail", check: "Body text size", detail: `Body is ${round(input.bodyPx)}px; ${f.bodyPx}px is the floor.` });
  }
  if (input.lineChars != null) {
    if (input.lineChars > f.lineChars.max) {
      out.push({ severity: "warn", check: "Line length for prose", detail: `${Math.round(input.lineChars)} characters a line; ${f.lineChars.min} to ${f.lineChars.max} reads best.` });
    } else if (input.lineChars < f.lineChars.min) {
      out.push({ severity: "warn", check: "Line length for prose", detail: `${Math.round(input.lineChars)} characters a line is narrow; ${f.lineChars.min} to ${f.lineChars.max} reads best.` });
    }
  }
  if (input.bodyLeading != null && (input.bodyLeading < f.bodyLeading.min || input.bodyLeading > f.bodyLeading.max)) {
    out.push({ severity: "warn", check: "Line spacing, body", detail: `Set at ${round(input.bodyLeading)}; his range is ${f.bodyLeading.min} to ${f.bodyLeading.max} of the type size.` });
  }
  if (input.headingLeading != null && (input.headingLeading < f.headingLeading.min || input.headingLeading > f.headingLeading.max)) {
    out.push({ severity: "warn", check: "Line spacing, headings", detail: `Set at ${round(input.headingLeading)}; his range is ${f.headingLeading.min} to ${f.headingLeading.max}.` });
  }
  const sizes = (input.sizes ?? []).slice().sort((a, b) => a - b);
  for (let i = 1; i < sizes.length; i++) {
    if (sizes[i] < sizes[i - 1] * f.typeStep - 0.01) {
      out.push({
        severity: "warn",
        check: "Step between type sizes",
        detail: `${round(sizes[i - 1])}px to ${round(sizes[i])}px is less than a quarter larger. Two sizes this close read as one.`,
      });
    }
  }
  if (input.dominantHeadingPx != null && input.bodyPx > 0) {
    const ratio = input.dominantHeadingPx / input.bodyPx;
    if (ratio < f.sameLevelBelow) {
      out.push({ severity: "fail", check: "A heading that must dominate", detail: `The heading is ${round(ratio)} times the body. Under twice reads as the same level; he asks for about ${f.dominantHeading} times.` });
    } else if (ratio < f.dominantHeading - 0.25) {
      out.push({ severity: "warn", check: "A heading that must dominate", detail: `The heading is ${round(ratio)} times the body; about ${f.dominantHeading} times is what dominates.` });
    }
  }
  if (input.bodyInCapitals) {
    out.push({ severity: "fail", check: "Capitals", detail: "Body text is set in capitals. His rule: never for body text." });
  }
  if (input.accentShare != null && input.accentShare > f.accentShare * 1.5) {
    out.push({
      severity: "warn",
      check: "Accent colour",
      detail: `The accent covers about ${Math.round(input.accentShare * 100)}% of the surface; about ${Math.round(f.accentShare * 100)}% is what keeps it for things that can be acted on.`,
    });
  }
  return out;
}

/** A fail sends the visual back; a warn does not. His rule, in one place. */
export const sendsItBack = (findings: FloorFinding[]): boolean => findings.some((f) => f.severity === "fail");
