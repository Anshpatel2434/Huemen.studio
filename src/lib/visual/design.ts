/**
 * How one piece's visuals are designed: which template each artboard uses
 * (layout variants) and the live tweaks over them. Pure and client-safe; the
 * server stores it on the piece's `image_assets` rows (params), the Visual
 * canvas reads and redraws from it.
 *
 * Every field has a default and `parseDesign` never trusts what it reads, so
 * a row written before this existed, or a value an older build doesn't know,
 * draws the original design rather than breaking the canvas.
 */
import { formatUsesCarousel } from "@/lib/content/formats";

/*
 * The type ramp the artboards draw with (visual-layouts `fz`).
 *
 * Here rather than in the layout file because the legibility floor has to
 * measure it, and a floor that reads a different ramp from the one that draws
 * is a floor that passes a visual nobody can read. Sizes are set in `cqw`, a
 * percentage of the artboard's own width, so the rendered pixel size is
 * arithmetic and needs no browser.
 */
export const TYPE_UNIT = 16;
export const TYPE_BASE = 300;
/** The smallest multiplier any template uses: the eyebrow line. */
export const SMALLEST_MULTIPLIER = 0.5;
/** The sign-off, the next smallest. */
export const SIGNOFF_MULTIPLIER = 0.6;

/** What a multiplier renders to, in pixels, on a canvas this wide at this type scale. */
export function renderedPx(multiplier: number, canvasWidth: number, scale = 1): number {
  return (multiplier * TYPE_UNIT * canvasWidth) / TYPE_BASE * scale;
}

export const POST_LAYOUTS = [
  { key: "statement", label: "Statement", about: "One line, room to breathe, a mark and the name." },
  { key: "split", label: "Split", about: "The line on top, a colour band carrying the name." },
  { key: "framed", label: "Framed", about: "A hairline frame around a centred line." },
  { key: "editorial", label: "Editorial", about: "Serif italic, an eyebrow and a rule, like a magazine pull." },
] as const;
export const QUOTE_LAYOUTS = [
  { key: "classic", label: "Classic", about: "A big quote mark, the line in italic." },
  { key: "centered", label: "Centred", about: "Everything on the centre line, a short rule above the name." },
  { key: "minimal", label: "Minimal", about: "No marks: a rule on the left and the words." },
] as const;
export const CAROUSEL_LAYOUTS = [
  { key: "standard", label: "Alternating", about: "Frames swap ground and ink, so a swipe feels like a turn." },
  { key: "numbered", label: "Numbered", about: "A big number on every frame, one ground throughout." },
  { key: "progress", label: "Progress", about: "A bar along the foot shows how far through the reader is." },
] as const;

export type PostLayout = (typeof POST_LAYOUTS)[number]["key"];
export type QuoteLayout = (typeof QUOTE_LAYOUTS)[number]["key"];
export type CarouselLayout = (typeof CAROUSEL_LAYOUTS)[number]["key"];
export type ArtboardKind = "post" | "quote" | "carousel";

export interface Tweaks {
  /** Type size against the template's own, 0.8 to 1.4. */
  scale: number;
  align: "left" | "center";
  /** How loud the accent colour is: off, the template's own marks, or carrying the words too. */
  accent: "none" | "subtle" | "bold";
  /** The ground: the scheme's, the scheme flipped, or a tint of the accent. */
  background: "scheme" | "inverse" | "tint";
  /** The logo in the sign-off. */
  logo: "small" | "medium" | "large" | "hidden";
  /** The shade behind live text on a picture, so the words stay readable. */
  scrim: "none" | "light" | "strong";
}

/**
 * A picture behind (or as) one visual. "live_text": the picture is drawn with
 * no words and the heading stays Hueman text on top, editable for free.
 * "with_text": the image model drew the heading into the picture too.
 */
export type PictureMode = "live_text" | "with_text";
export interface PictureRef {
  /** The image_assets row (kind 'picture') in use. */
  id: string;
  mode: PictureMode;
  /**
   * The picture has had its background removed (a PNG with alpha): it sits on
   * the scheme's ground, contained, without the shade. Only ever `true`;
   * left out otherwise, so designs saved before it existed compare equal.
   */
  cutout?: boolean;
}

export interface Design {
  layouts: { post: PostLayout; quote: QuoteLayout; carousel: CarouselLayout };
  tweaks: Tweaks;
  /** Chosen per visual: the post image, the quote card and the carousel cover each may have one. */
  pictures: Partial<Record<ArtboardKind, PictureRef>>;
}

export const DEFAULT_TWEAKS: Tweaks = { scale: 1, align: "left", accent: "subtle", background: "scheme", logo: "medium", scrim: "light" };
export const DEFAULT_DESIGN: Design = {
  layouts: { post: "statement", quote: "classic", carousel: "standard" },
  tweaks: DEFAULT_TWEAKS,
  pictures: {},
};

export const ARTBOARDS: readonly ArtboardKind[] = ["post", "quote", "carousel"];

/**
 * The artboards a piece of this format has: a carousel only for formats that
 * are carousels (lib/content/formats formatUsesCarousel), the same rule the
 * board uses for the carousel surface, so the Layouts list and "Show me
 * options" never offer a carousel the piece doesn't have.
 */
export function artboardsFor(format: string): ArtboardKind[] {
  return ARTBOARDS.filter((k) => k !== "carousel" || formatUsesCarousel(format));
}

/** Type size as a percentage of the template's own (the slider's values; Tweaks.scale is this / 100). */
export const SCALE = { min: 80, max: 140, step: 5 } as const;

/** A percentage on the slider: whole steps, inside the range. */
export function clampScale(pct: number): number {
  if (!Number.isFinite(pct)) return 100;
  return Math.min(SCALE.max, Math.max(SCALE.min, Math.round(pct / SCALE.step) * SCALE.step));
}

/** The value at a point along the track (0 is the left end, 1 the right). */
export function scaleAt(fraction: number): number {
  return clampScale(SCALE.min + Math.min(1, Math.max(0, fraction)) * (SCALE.max - SCALE.min));
}

/** The slider's keys (WAI-ARIA slider pattern), or null for a key it doesn't use. */
export function scaleForKey(pct: number, key: string): number | null {
  switch (key) {
    case "ArrowRight": case "ArrowUp": return clampScale(pct + SCALE.step);
    case "ArrowLeft": case "ArrowDown": return clampScale(pct - SCALE.step);
    case "PageUp": return clampScale(pct + SCALE.step * 2);
    case "PageDown": return clampScale(pct - SCALE.step * 2);
    case "Home": return SCALE.min;
    case "End": return SCALE.max;
    default: return null;
  }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parsePictures(raw: unknown): Partial<Record<ArtboardKind, PictureRef>> {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Partial<Record<ArtboardKind, PictureRef>> = {};
  for (const k of ARTBOARDS) {
    const p = o[k] as { id?: unknown; mode?: unknown; cutout?: unknown } | undefined;
    if (p && typeof p.id === "string" && UUID.test(p.id)) {
      out[k] = { id: p.id, mode: p.mode === "with_text" ? "with_text" : "live_text", ...(p.cutout === true ? { cutout: true } : {}) };
    }
  }
  return out;
}

const oneOf = <T extends string>(v: unknown, keys: readonly { key: T }[], fallback: T): T =>
  keys.some((k) => k.key === v) ? (v as T) : fallback;
const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);

/** Read a stored design; anything missing or unknown falls back to the default. */
export function parseDesign(raw: unknown): Design {
  const o = (raw && typeof raw === "object" ? raw : {}) as { layouts?: Record<string, unknown>; tweaks?: Record<string, unknown>; pictures?: unknown };
  const l = o.layouts ?? {};
  const t = o.tweaks ?? {};
  const scale = Number(t.scale);
  return {
    layouts: {
      post: oneOf(l.post, POST_LAYOUTS, DEFAULT_DESIGN.layouts.post),
      quote: oneOf(l.quote, QUOTE_LAYOUTS, DEFAULT_DESIGN.layouts.quote),
      carousel: oneOf(l.carousel, CAROUSEL_LAYOUTS, DEFAULT_DESIGN.layouts.carousel),
    },
    tweaks: {
      scale: Number.isFinite(scale) ? Math.min(1.4, Math.max(0.8, Math.round(scale * 20) / 20)) : DEFAULT_TWEAKS.scale,
      align: pick(t.align, ["left", "center"] as const, DEFAULT_TWEAKS.align),
      accent: pick(t.accent, ["none", "subtle", "bold"] as const, DEFAULT_TWEAKS.accent),
      background: pick(t.background, ["scheme", "inverse", "tint"] as const, DEFAULT_TWEAKS.background),
      logo: pick(t.logo, ["small", "medium", "large", "hidden"] as const, DEFAULT_TWEAKS.logo),
      scrim: pick(t.scrim, ["none", "light", "strong"] as const, DEFAULT_TWEAKS.scrim),
    },
    pictures: parsePictures(o.pictures),
  };
}

export const sameDesign = (a: Design, b: Design) => JSON.stringify(parseDesign(a)) === JSON.stringify(parseDesign(b));
