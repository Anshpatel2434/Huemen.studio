/**
 * The design system past colour and type (T7).
 *
 * "Colours, typography, how spacing should be managed, corners, shadows, line
 * height, letter spacing, components -- this is very important -- components,
 * some assets. If all these are not there, and there is no information on how
 * to use it... the design will be very average." -- 03:21-04:06
 *
 * Palette and fonts were already on `visual_identities`. Everything else he
 * listed was missing, so a "design system" was two values and some prose.
 * This is the rest of it: one token set per workspace, stored in the `core`
 * jsonb (migration 0016 kept it jsonb precisely so the shape could grow), read
 * by the renderer, the context block and the legibility check.
 *
 * **The defaults are not taste.** Every one of them is read off his own
 * legibility floor (07-visual-system/legibility-floor.md), so a workspace that
 * has set nothing still renders something that passes his rule. Where his file
 * gives a range, the default sits inside it.
 *
 * Pure and client-safe.
 */
import { PAGE_FLOOR } from "./legibility";

export interface DesignTokens {
  /**
   * The spacing scale. His rule: "Space: from one scale (they use steps of
   * four); tight between things that belong together, several times wider
   * between sections. The same gap everywhere reads as a template."
   */
  spacing: { step: number; scale: number[] };
  /** Corners. One radius and its larger relative, so a card and a button agree. */
  radius: { sm: number; md: number; lg: number };
  /**
   * Shadows, as CSS. Kept deliberately short: his visual direction is flat,
   * and a shadow list is the fastest way to make a system look average.
   */
  shadow: { none: string; sm: string; md: string };
  /** Line height. His floor: body 1.5 to 1.7, headings 1.1 to 1.2. */
  leading: { body: number; heading: number };
  /**
   * Letter spacing, in em. Negative tightens. His rule for capitals: "where
   * used, letters spaced out a little", which is what `caps` is for.
   */
  tracking: { heading: number; body: number; caps: number };
  /**
   * The type scale, smallest first, as multiples of the body size. His rule:
   * "each at least a quarter larger than the last", and a heading that must
   * dominate is "about three times the body size".
   */
  typeScale: number[];
  /** Body size in CSS pixels for a page. His floor: 16 or more. */
  bodyPx: number;
}

/**
 * The defaults, each traceable to a line of his floor.
 *
 * spacing   steps of four, his own example
 * radius    small and flat: his look is "flat and precise"
 * shadow    none by default; two quiet options for when depth is needed
 * leading   1.6 body (inside 1.5-1.7), 1.15 heading (inside 1.1-1.2)
 * tracking  headings tightened a little, capitals opened, body left alone
 * typeScale every step at least a quarter larger -- the top step is 3.15
 *           rather than a round 3 because 3 over 2.5 is only a fifth, which
 *           is his own rule failing on a tidy number; 3.15 is still his
 *           "about three times" for a heading that dominates
 * bodyPx    16, his floor exactly
 */
export const DEFAULT_TOKENS: DesignTokens = {
  spacing: { step: 4, scale: [4, 8, 12, 16, 24, 32, 48, 64, 96] },
  radius: { sm: 2, md: 4, lg: 8 },
  shadow: { none: "none", sm: "0 1px 2px rgba(0,0,0,0.06)", md: "0 2px 8px rgba(0,0,0,0.08)" },
  leading: { body: 1.6, heading: 1.15 },
  tracking: { heading: -0.01, body: 0, caps: 0.12 },
  typeScale: [0.8, 1, 1.25, 1.6, 2, 2.5, 3.15],
  bodyPx: PAGE_FLOOR.bodyPx,
};

const num = (v: unknown, fallback: number, min: number, max: number): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

const str = (v: unknown, fallback: string): string =>
  typeof v === "string" && v.trim() && v.length <= 120 ? v.trim() : fallback;

/**
 * Read a stored token set. Never trusts what it reads: a value written by an
 * older build, or one a person pushed past the floor, falls back to the
 * default rather than rendering something unreadable.
 */
export function parseTokens(v: unknown): DesignTokens {
  const d = DEFAULT_TOKENS;
  if (!v || typeof v !== "object") return d;
  const t = v as Record<string, unknown>;
  const obj = (k: string): Record<string, unknown> =>
    (t[k] && typeof t[k] === "object" ? t[k] : {}) as Record<string, unknown>;

  const sp = obj("spacing");
  const rawScale = Array.isArray(sp.scale) ? sp.scale : d.spacing.scale;
  const scale = [...new Set(rawScale.map((x) => num(x, 0, 0, 512)).filter((x) => x > 0))].sort((a, b) => a - b).slice(0, 12);

  const ra = obj("radius");
  const sh = obj("shadow");
  const le = obj("leading");
  const tr = obj("tracking");

  const rawType = Array.isArray(t.typeScale) ? t.typeScale : d.typeScale;
  const typeScale = [...new Set(rawType.map((x) => num(x, 0, 0.1, 12)).filter((x) => x > 0))].sort((a, b) => a - b).slice(0, 10);

  return {
    spacing: { step: num(sp.step, d.spacing.step, 1, 32), scale: scale.length ? scale : d.spacing.scale },
    radius: { sm: num(ra.sm, d.radius.sm, 0, 64), md: num(ra.md, d.radius.md, 0, 64), lg: num(ra.lg, d.radius.lg, 0, 96) },
    shadow: { none: "none", sm: str(sh.sm, d.shadow.sm), md: str(sh.md, d.shadow.md) },
    // Clamped to his floor's range rather than to anything we think looks
    // right: a stored 1.0 body leading is a wall of text, whoever typed it.
    leading: {
      body: num(le.body, d.leading.body, PAGE_FLOOR.bodyLeading.min, PAGE_FLOOR.bodyLeading.max),
      heading: num(le.heading, d.leading.heading, PAGE_FLOOR.headingLeading.min, PAGE_FLOOR.headingLeading.max),
    },
    tracking: {
      heading: num(tr.heading, d.tracking.heading, -0.1, 0.5),
      body: num(tr.body, d.tracking.body, -0.05, 0.3),
      caps: num(tr.caps, d.tracking.caps, 0, 0.5),
    },
    typeScale: typeScale.length >= 2 ? typeScale : d.typeScale,
    // Never below his floor, whatever is stored.
    bodyPx: num(t.bodyPx, d.bodyPx, PAGE_FLOOR.bodyPx, 32),
  };
}

/** True when the set is still the default, i.e. nobody has trained it yet. */
export function isDefaultTokens(t: DesignTokens): boolean {
  return JSON.stringify(t) === JSON.stringify(DEFAULT_TOKENS);
}

/**
 * The token set as lines for the context block, so the model writing a visual
 * as code uses the person's system rather than inventing one.
 *
 * "The writing model produces a page (HTML, CSS and SVG) using the person's
 * own design system" -- 07-visual-system/how-visuals-are-made.md.
 */
export function tokenLines(t: DesignTokens): string[] {
  return [
    `Spacing: one scale, steps of ${t.spacing.step} (${t.spacing.scale.join(", ")}). Tight within a group, several steps between sections. The same gap everywhere reads as a template.`,
    `Corners: ${t.radius.sm}px small, ${t.radius.md}px standard, ${t.radius.lg}px large.`,
    `Shadows: ${t.shadow.sm === "none" ? "none" : `sparingly — ${t.shadow.sm}`}. Flat and precise beats depth.`,
    `Line height: ${t.leading.body} for body, ${t.leading.heading} for headings.`,
    `Letter spacing: ${t.tracking.heading}em on headings, ${t.tracking.body}em on body, ${t.tracking.caps}em when setting capitals.`,
    `Type scale, as multiples of a ${t.bodyPx}px body: ${t.typeScale.join(", ")}. Each step is at least a quarter larger than the last.`,
  ];
}
