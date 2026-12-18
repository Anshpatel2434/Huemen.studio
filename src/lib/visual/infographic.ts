/**
 * Infographics (T6) -- the kinds, and the shape of each one's parts.
 *
 * "The visual is very weak, very weak. What the visual is doing is
 * understanding the colour -- beyond that it has no game." -- 02:25
 * "It doesn't make infographics, and we don't have the ability to convert it
 * into infographics, nor do we have the option." -- 04:43
 *
 * The kinds and their layouts are his, from the format card he wrote
 * (06-formats/infographic.md). Not a guess at what an infographic is.
 *
 * **A visual is written as parts and rendered, never generated as a picture**
 * (07-visual-system/how-visuals-are-made.md). The model fills the shape below;
 * our templates draw it with the person's own tokens. That is what keeps the
 * legibility floor measurable, the brand's type and colour in force, and the
 * result editable afterwards -- none of which survives a model writing raw
 * markup or an image model drawing words.
 *
 * Pure and client-safe.
 */

/** His seven, from the Kinds table on the card. */
export const INFOGRAPHIC_KINDS = ["stat", "chart", "comparison", "process", "timeline", "list", "framework"] as const;
export type InfographicKind = (typeof INFOGRAPHIC_KINDS)[number];

/** His layout line for each, shown to the person when they pick one. */
export const KIND_LAYOUT: Record<InfographicKind, string> = {
  stat: "One number, large. One line saying what it means. The source, small.",
  chart: "One chart, one point. The title states the point.",
  comparison: "Two columns.",
  process: "One column, top to bottom, numbered.",
  timeline: "A line with dated points.",
  list: "One column, or two for more than six items.",
  framework: "Parts and how they relate.",
};

export const KIND_LABEL: Record<InfographicKind, string> = {
  stat: "Stat card", chart: "Chart", comparison: "Comparison", process: "Process",
  timeline: "Timeline", list: "List", framework: "Framework",
};

/**
 * One item. Which fields are used depends on the kind, but one shape keeps the
 * editor, the parser and the templates from forking seven ways.
 *
 * `value` is the number or the date; `label` is what it is; `note` is the
 * line beside it. His rule 4: "explain anything that needs explaining right
 * beside it" -- that is `note`, not a footnote.
 */
export interface InfographicItem {
  label: string;
  value?: string;
  note?: string;
  /** Marks the one item that carries the point. His rule 6: colour marks the
   *  one thing that matters, everything else neutral. Never colour alone --
   *  the templates mark it in a second way too. */
  emphasis?: boolean;
}

export interface Infographic {
  kind: InfographicKind;
  /** His rule 2: "The title says the point, not the topic." */
  title: string;
  items: InfographicItem[];
  /**
   * Where the numbers came from, printed on the image. His check: "Every
   * number is in facts/ with a source, and the source is on the image."
   */
  source?: string;
  /** For a comparison, what the two columns are. */
  sides?: [string, string];
}

/** His caps, so a layout cannot be asked to hold more than it can show. */
export const LIMITS: Record<InfographicKind, { min: number; max: number }> = {
  stat: { min: 1, max: 1 },        // "One number, large"
  chart: { min: 2, max: 8 },       // fewer than two is a stat card, not a chart
  comparison: { min: 2, max: 10 }, // two columns, so an even split
  process: { min: 2, max: 7 },
  timeline: { min: 2, max: 6 },
  list: { min: 2, max: 10 },       // "one column, or two for more than six"
  framework: { min: 2, max: 6 },
};

/** A list of more than six goes to two columns -- his layout line, as a rule. */
export const listIsTwoColumn = (n: number): boolean => n > 6;

const text = (v: unknown, max: number): string =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

/**
 * Read a stored or model-written infographic. Never trusts what it reads: a
 * kind we do not know, too many items, or no title at all gives null rather
 * than a broken artboard.
 */
export function parseInfographic(v: unknown): Infographic | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  const kind = INFOGRAPHIC_KINDS.find((k) => k === r.kind);
  if (!kind) return null;
  const title = text(r.title, 120);
  if (!title) return null;

  const items = (Array.isArray(r.items) ? r.items : [])
    .map((x) => {
      const o = (x ?? {}) as Record<string, unknown>;
      const label = text(o.label, 80);
      if (!label) return null;
      const item: InfographicItem = { label };
      const value = text(o.value, 24);
      if (value) item.value = value;
      const note = text(o.note, 120);
      if (note) item.note = note;
      if (o.emphasis === true) item.emphasis = true;
      return item;
    })
    .filter((x): x is InfographicItem => !!x)
    .slice(0, LIMITS[kind].max);

  if (items.length < LIMITS[kind].min) return null;

  // His rule 3 on the eye-reads shelf: one thing stands out. If two do,
  // neither does -- so only the first emphasis is kept.
  let marked = false;
  for (const it of items) {
    if (!it.emphasis) continue;
    if (marked) delete it.emphasis;
    marked = true;
  }

  const out: Infographic = { kind, title, items };
  const source = text(r.source, 120);
  if (source) out.source = source;
  const sides = Array.isArray(r.sides) ? r.sides.map((s) => text(s, 40)) : [];
  if (kind === "comparison" && sides.length === 2 && sides[0] && sides[1]) out.sides = [sides[0], sides[1]];
  return out;
}

/** Whether this kind puts a number on the image, and so needs a real one behind it. */
export const needsNumbers = (kind: InfographicKind): boolean => kind === "stat" || kind === "chart";

/**
 * His rule 8, enforced rather than asked for: "The chart is drawn from the
 * real numbers. No numbers, no chart." A stat or a chart whose figures do not
 * appear in the piece it came from is refused, because a made-up number on a
 * designed card is worse than no card -- it looks checked.
 *
 * `supporting` is the piece's own words plus its brand context. Comparison is
 * on the digits alone, so "40%" is supported by "40 per cent".
 */
export function unsupportedFigures(info: Infographic, supporting: string): string[] {
  if (!needsNumbers(info.kind)) return [];
  const have = new Set((supporting.match(/\d[\d,.]*/g) ?? []).map((d) => d.replace(/[,.]+$/, "").replace(/,/g, "")));
  const missing: string[] = [];
  for (const it of info.items) {
    for (const d of (it.value ?? "").match(/\d[\d,.]*/g) ?? []) {
      const clean = d.replace(/[,.]+$/, "").replace(/,/g, "");
      if (!have.has(clean)) missing.push(it.value!);
    }
  }
  return [...new Set(missing)];
}
