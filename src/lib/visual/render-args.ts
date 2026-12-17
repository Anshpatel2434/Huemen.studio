/**
 * The query a render page is asked for, read safely.
 *
 * Pure, so the render route and anything that builds a render URL (a job, a
 * batch of carousel slides) agree on what is valid without either guessing.
 * Nonsense never throws and never reaches the artboard: it falls back to the
 * format's own frame, or to nothing at all for a kind, so a bad link 404s
 * rather than rendering something unasked for.
 */
import { ARTBOARDS, type ArtboardKind } from "./design";

/** Nothing is rendered larger than this on a side: a guard against a URL asking for a 40000px canvas. */
export const MAX_SIDE = 8000;
/** More slides than any carousel has; past it the index is not believed. */
export const MAX_SLIDES = 64;

export const isArtboardKind = (v: unknown): v is ArtboardKind =>
  typeof v === "string" && (ARTBOARDS as readonly string[]).includes(v);

/** The first value of a query key, whether the router gave one or many. */
export const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/**
 * A side in pixels, or the fallback. Whole pixels only: a fractional width
 * renders a 1079.5px file, which is not the channel's size.
 */
export function side(v: string | undefined, fallback: number): number {
  const x = Number(v);
  return Number.isFinite(x) && x > 0 && x <= MAX_SIDE ? Math.round(x) : fallback;
}

/** Which carousel slide, counting from zero. Anything else is the first. */
export function slideIndex(v: string | undefined): number {
  const x = Number(v);
  return Number.isInteger(x) && x >= 0 && x < MAX_SLIDES ? x : 0;
}

/** The URL a renderer opens for one artboard. Built here so no caller spells it by hand. */
export function renderUrl(
  tenantId: string, projectId: string,
  q: { item: string; kind: ArtboardKind; w?: number; h?: number; frame?: number },
): string {
  const p = new URLSearchParams({ item: q.item, kind: q.kind });
  if (q.w) p.set("w", String(Math.round(q.w)));
  if (q.h) p.set("h", String(Math.round(q.h)));
  if (q.frame) p.set("frame", String(q.frame));
  return `/render/${tenantId}/${projectId}?${p.toString()}`;
}
