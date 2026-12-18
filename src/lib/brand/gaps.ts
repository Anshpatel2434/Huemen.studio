/**
 * Gaps in a piece (T11, and the box T4 and T9 both left open).
 *
 * His `01-operating-rules/when-a-fact-is-missing.md`:
 *
 *   "Write it in the piece, at the exact word it replaces:
 *      [NEEDS: the year the practice started]
 *    Never a figure that looks plausible. ... List every gap again at the end
 *    of the piece, so none is missed. ... A draft handed over with a gap still
 *    showing is a correct draft. A draft with the gap smoothed shut is not."
 *
 * And `no-fabrication.md`: "A placeholder says what is needed, measured how,
 * over what period. It survives into the final piece, and a piece with one in
 * it is marked as not ready to publish."
 *
 * So a gap is not a warning to be cleared away. It is the correct output when
 * the files cannot support a line, and this module exists to make sure one is
 * never quietly lost: it finds them, lists them, and refuses to call a piece
 * ready while one is open.
 *
 * `[CONFIRM: …]` is the same mechanism for permission rather than fact -- his
 * who-may-be-named rule puts it in a draft in place of a name (T9).
 *
 * Pure: no I/O.
 */

export type GapKind = "needs" | "confirm";

export interface Gap {
  kind: GapKind;
  /** What is needed, in his words: the text inside the brackets. */
  need: string;
  /** The whole marker, exactly as it stands in the piece. */
  marker: string;
}

// Deliberately tolerant of case and spacing, because these come back from a
// model: a gap that is not recognised is a gap that gets published.
const GAP_RE = /\[(NEEDS|CONFIRM)\s*:\s*([^\]]+)\]/gi;

export function findGaps(text: string): Gap[] {
  const out: Gap[] = [];
  for (const m of text.matchAll(GAP_RE)) {
    const need = m[2].trim();
    if (!need) continue;
    out.push({ kind: m[1].toLowerCase() === "confirm" ? "confirm" : "needs", need, marker: m[0] });
  }
  return out;
}

/** The same gap asked for twice is one job, not two. */
export function uniqueGaps(text: string): Gap[] {
  const seen = new Set<string>();
  return findGaps(text).filter((g) => {
    const key = `${g.kind}:${g.need.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * His rule, stated as the one function that answers it: a piece with a gap in
 * it is not ready to publish. Note what this does NOT do -- it does not strip
 * the marker or soften the line. "A draft with the gap smoothed shut" is the
 * failure, not the gap.
 */
export const readyToPublish = (text: string): boolean => findGaps(text).length === 0;

/**
 * "List every gap again at the end of the piece, so none is missed."
 *
 * Returned as lines rather than appended, so the caller decides where it goes
 * -- his rule is also that this must not live only in the message around the
 * draft, "which is lost when the draft is copied out".
 */
export function gapList(text: string): string[] {
  const gaps = uniqueGaps(text);
  if (!gaps.length) return [];
  const out = [`Still needed before this can go out (${gaps.length}):`];
  for (const g of gaps) {
    out.push(g.kind === "confirm" ? `  - Permission: ${g.need}` : `  - ${g.need}`);
  }
  return out;
}

/** One line for a person, in his register: a job someone can finish in a minute. */
export function sayGaps(text: string): string {
  const gaps = uniqueGaps(text);
  if (!gaps.length) return "";
  const needs = gaps.filter((g) => g.kind === "needs").length;
  const confirms = gaps.length - needs;
  const parts = [
    needs ? `${needs} thing${needs === 1 ? "" : "s"} to fill in` : "",
    confirms ? `${confirms} permission${confirms === 1 ? "" : "s"} to get` : "",
  ].filter(Boolean);
  return `${parts.join(" and ")}. Left in place on purpose — nothing here was invented to cover them.`;
}

/**
 * His six ways to deal with a line the files cannot support, in his order.
 * Offered to the person; the system never picks.
 */
export const SIX_WAYS = [
  { key: "check", label: "Check it", note: "Perhaps it is true and nobody looked." },
  { key: "make-true", label: "Make it true", note: "Change what you do so the line becomes a fact. Often the best of the six." },
  { key: "narrow", label: "Narrow it", note: "Cut it back to what you can support." },
  { key: "figure", label: "Make it plainly a figure of speech", note: "So nobody could take it as a claim." },
  { key: "replace", label: "Replace it", note: "With the strongest true thing." },
  { key: "cut", label: "Cut it", note: "When none of the others works." },
] as const;

/**
 * A number that was written where a gap belongs.
 *
 * His ban is specific: "Never a figure that looks plausible. Not 'about
 * 2,000', not 'X%', not a round number that reads well." This catches the
 * shape of a hedged figure, which is what an invented one usually looks like
 * -- a precise sourced number does not come wrapped in "roughly".
 */
const HEDGED_FIGURE = /\b(about|around|roughly|approximately|some|nearly|over|upwards of|an estimated)\s+[£$€]?\d[\d,.]*\s*(%|percent|k\b|m\b|million|billion|x\b)?/gi;

export function hedgedFigures(text: string): string[] {
  return [...new Set((text.match(HEDGED_FIGURE) ?? []).map((s) => s.trim()))];
}
