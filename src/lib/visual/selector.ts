/**
 * The visual selector (T6, System Brain 07-visual-system/visual-selector.md).
 *
 * His table, as code: what the content is made of decides which visual it
 * gets. Used when a piece is written and a visual is wanted, or when someone
 * asks for "a visual" without saying which. **Not used when the person named
 * the kind** -- his own "don't use when", so a choice is never overridden.
 *
 * Pure and client-safe.
 */
import { type InfographicKind } from "./infographic";

/** Everything the product can draw, his names for them. */
export type VisualKind = InfographicKind | "quote" | "carousel";

export interface Choice {
  kind: VisualKind;
  /** Why this one, in his words, so the person can disagree with a reason. */
  because: string;
}

/**
 * His first question: "Does this piece need a visual at all? If the visual
 * would only repeat the text in a box, the answer is no."
 *
 * A piece with no structure in it -- no numbers, no steps, no contrast, no
 * dates, no list -- and no line worth keeping is one of those. Saying no is a
 * real answer here, not a failure to choose.
 */
export const NO_VISUAL = "A visual here would only repeat the text in a box.";

const has = {
  // A figure that carries a point, not a year in passing.
  numbers: (t: string) => /\b\d+(?:[.,]\d+)?\s*(?:%|percent|per cent|x\b|×)|[$£€₹]\s*\d/i.test(t),
  manyNumbers: (t: string) => ((t.match(/\b\d+(?:[.,]\d+)?\s*(?:%|percent|per cent)|[$£€₹]\s*\d/gi) ?? []).length >= 3),
  steps: (t: string) => /\b(?:step\s*\d|first,|second,|third,|then\b|next,|finally,)\b/i.test(t) || /^\s*\d+[.)]\s/m.test(t),
  contrast: (t: string) => /\b(?:versus|vs\.?|instead of|rather than|not .{2,40} but|the difference between)\b/i.test(t),
  dates: (t: string) => ((t.match(/\b(?:19|20)\d{2}\b/g) ?? []).length >= 2) || /\b(?:month one|year one|week one|day one)\b/i.test(t),
  list: (t: string) => ((t.match(/^\s*[-•*]\s/gm) ?? []).length >= 2),
  framework: (t: string) => /\b(?:framework|model|the\s+\w+\s+(?:pillars|parts|stages|layers)|three parts|four parts)\b/i.test(t),
  story: (t: string) => /\b(?:then it turned|what changed was|until|the turning point|i used to|we used to)\b/i.test(t),
};

/**
 * Pick a visual for a piece. `named` is the kind the person asked for: given
 * one, it is returned untouched, because his card says not to run the selector
 * then.
 *
 * `recent` is what this project used last, newest first. His tie-breaker:
 * "Do not use the same kind three times running."
 */
export function selectVisual(
  piece: { hook: string; body: string; cta: string },
  opts: { named?: VisualKind | null; recent?: VisualKind[]; quotable?: boolean } = {},
): Choice | { none: string } {
  if (opts.named) return { kind: opts.named, because: "You picked this one." };

  const t = `${piece.hook}\n${piece.body}\n${piece.cta}`;
  const recent = opts.recent ?? [];

  // His table, read top to bottom. The order is his: a line worth
  // remembering outranks a number, a number outranks a comparison of them.
  const ordered: Choice[] = [];
  if (has.manyNumbers(t)) ordered.push({ kind: "chart", because: "Numbers compared across things or time." });
  if (has.numbers(t)) ordered.push({ kind: "stat", because: "One number that carries the point." });
  if (has.steps(t)) ordered.push({ kind: "process", because: "Steps in order." });
  if (has.contrast(t)) ordered.push({ kind: "comparison", because: "Two things set against each other." });
  if (has.dates(t)) ordered.push({ kind: "timeline", because: "Events over time." });
  if (has.framework(t)) ordered.push({ kind: "framework", because: "A model with parts that relate." });
  if (has.list(t)) ordered.push({ kind: "list", because: "A list of separate points." });
  if (has.story(t)) ordered.push({ kind: "carousel", because: "A story with a turn." });
  if (opts.quotable !== false) ordered.push({ kind: "quote", because: "One line worth remembering." });

  if (!ordered.length) return { none: NO_VISUAL };

  // "Do not use the same kind three times running." Checked against what the
  // project actually used, and only skipped if there is something else to
  // choose: his rule is about repetition, not about refusing to draw.
  const stale = (k: VisualKind) => recent.length >= 2 && recent[0] === k && recent[1] === k;
  return ordered.find((c) => !stale(c.kind)) ?? ordered[0];
}

/**
 * His other tie-breaker: "Phone first. If it cannot be read on a phone at
 * arm's length, split it into a carousel." A single image holding more than
 * its kind's comfortable count is that case.
 */
export function splitToCarousel(kind: VisualKind, itemCount: number): boolean {
  if (kind === "process") return itemCount > 5;
  if (kind === "list") return itemCount > 8;
  if (kind === "timeline") return itemCount > 5;
  return false;
}
