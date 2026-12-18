/**
 * The Personal Brand CORE (T9).
 *
 * His own file: "CORE · [name] — read first, every time. One page."
 * (Personal Brain/_template/CORE.md, second shape, 5 December 2026.)
 *
 * The load-bearing rule is his, and it is the reason this file exists rather
 * than a handful of text columns:
 *
 *   "Every line below carries a mark: passed (which test, who ran it, when),
 *    candidate (written by the system from the files, not yet the person's)
 *    or [NEEDS]. Only passed lines may be relied on in a piece. A candidate
 *    may shape a draft and must be reported as open."
 *
 * So a line is never just a string. Losing the mark loses the difference
 * between what the person has confirmed about themselves and what we guessed
 * on their behalf -- which is exactly the drift the product exists to prevent.
 * `coreLines` below is what reaches a prompt, and it says that difference out
 * loud rather than flattening it.
 *
 * Pure: no I/O, no database, no model.
 */

/**
 * His six subjects from decisions/decisions.md -- "Decided once, used every
 * time." Here rather than in the data layer so the screens can read them:
 * the data layer is server-only, and a client component that imports it
 * fails the build.
 */
export const DECISION_SUBJECTS = [
  "Links: body or first comment",
  "Hashtags",
  "Emoji",
  "Tagging people",
  "Topics off limits",
  "Who approves, and how",
] as const;

/** His three marks, in the order of how far they may be trusted. */
export const MARKS = ["needs", "candidate", "passed"] as const;
export type Mark = (typeof MARKS)[number];

/** His tests, named on the lines that must survive them. */
export const TESTS = {
  opposites: "Could a sensible person hold the opposite? If not, it says nothing.",
  observable: "Could a stranger watch you do it?",
  money: "Would you refuse it with money on the table?",
  stranger: "Would a stranger know what you meant, with no context?",
  ownership: "Is it yours, or the field's?",
  "copy-without-damage": "Could a rival copy the line without damage? Then it is not a position.",
} as const;
export type TestName = keyof typeof TESTS;

export interface CoreLine {
  text: string;
  mark: Mark;
  /** Which test it passed, for a passed line. */
  test?: TestName;
  /** Who ran it, and when: his "passed (which test, who ran it, when)". */
  by?: string;
  at?: string;
}

export const EDITIONS = ["independent", "executive"] as const;
export const BRAND_MODES = ["stand out", "make it familiar"] as const;
export const VALUE_WAYS = ["for a kind of reader", "for a need", "the plain one", "the deep one"] as const;

export interface CoreWho {
  name: string;
  role: string;
  edition: (typeof EDITIONS)[number] | null;
  brandMode: (typeof BRAND_MODES)[number] | null;
  valueWay: (typeof VALUE_WAYS)[number] | null;
}

/**
 * His four sentences, in his order. The keys are fixed because each carries
 * its own test: they are not interchangeable strings.
 */
export const SENTENCES = [
  { key: "aim", stem: "Everything I do is aimed at giving", test: null },
  { key: "belief", stem: "I am driven by the belief that", test: "opposites" },
  { key: "means", stem: "This means that I", test: "observable" },
  { key: "never", stem: "It also means that I never", test: "money" },
] as const;
export type SentenceKey = (typeof SENTENCES)[number]["key"];

/** Never more than seven. His number. */
export const MAX_HARD_RULES = 7;
/** "Each one could be broken, and someone would notice." */
export const PROMISES = 3;

export interface BrandCore {
  who: CoreWho;
  sentences: Partial<Record<SentenceKey, CoreLine>>;
  /** "A habit or a way of thinking in the field. Never a person, never a named firm." */
  against: CoreLine | null;
  reader: CoreLine | null;
  promises: CoreLine[];
  proofPoint: CoreLine | null;
  hardRules: CoreLine[];
  /** His "Built from": what was read, and how deeply. */
  builtFrom: string | null;
}

export const EMPTY_CORE: BrandCore = {
  who: { name: "", role: "", edition: null, brandMode: null, valueWay: null },
  sentences: {},
  against: null,
  reader: null,
  promises: [],
  proofPoint: null,
  hardRules: [],
  builtFrom: null,
};

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

const oneOf = <T extends readonly string[]>(set: T, v: unknown): T[number] | null =>
  typeof v === "string" && (set as readonly string[]).includes(v) ? (v as T[number]) : null;

/** Never trusts what is stored: a bad mark reads as a weaker one, never as passed. */
export function parseLine(raw: unknown): CoreLine | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const text = str(r.text);
  if (!text) return null;
  const mark = oneOf(MARKS, r.mark) ?? "candidate";
  const test = typeof r.test === "string" && r.test in TESTS ? (r.test as TestName) : undefined;
  const by = str(r.by) || undefined;
  // A line may only claim "passed" if it names the test and who ran it.
  // Without those his mark means nothing, so it falls back to candidate.
  const settled: Mark = mark === "passed" && (!test || !by) ? "candidate" : mark;
  return { text, mark: settled, test, by, at: str(r.at) || undefined };
}

export function parseCore(raw: unknown): BrandCore {
  if (!raw || typeof raw !== "object") return EMPTY_CORE;
  const r = raw as Record<string, unknown>;
  const who = (r.who ?? {}) as Record<string, unknown>;
  const sentences: Partial<Record<SentenceKey, CoreLine>> = {};
  const rawS = (r.sentences ?? {}) as Record<string, unknown>;
  for (const s of SENTENCES) {
    const line = parseLine(rawS[s.key]);
    if (line) sentences[s.key] = line;
  }
  const list = (v: unknown, cap: number): CoreLine[] =>
    (Array.isArray(v) ? v : []).map(parseLine).filter((x): x is CoreLine => !!x).slice(0, cap);

  return {
    who: {
      name: str(who.name),
      role: str(who.role),
      edition: oneOf(EDITIONS, who.edition),
      brandMode: oneOf(BRAND_MODES, who.brandMode),
      valueWay: oneOf(VALUE_WAYS, who.valueWay),
    },
    sentences,
    against: parseLine(r.against),
    reader: parseLine(r.reader),
    promises: list(r.promises, PROMISES),
    proofPoint: parseLine(r.proofPoint),
    hardRules: list(r.hardRules, MAX_HARD_RULES),
    builtFrom: str(r.builtFrom) || null,
  };
}

/** Every line the core holds, with the section it came from. */
export function allLines(core: BrandCore): { section: string; line: CoreLine }[] {
  const out: { section: string; line: CoreLine }[] = [];
  for (const s of SENTENCES) {
    const line = core.sentences[s.key];
    if (line) out.push({ section: `Sentence: ${s.key}`, line });
  }
  if (core.against) out.push({ section: "Against", line: core.against });
  if (core.reader) out.push({ section: "The reader", line: core.reader });
  core.promises.forEach((l) => out.push({ section: "Promise", line: l }));
  if (core.proofPoint) out.push({ section: "The proof point", line: core.proofPoint });
  core.hardRules.forEach((l) => out.push({ section: "Hard rule", line: l }));
  return out;
}

/**
 * His rule as a function: only passed lines may be relied on in a piece.
 * Anything that states something as true about the person reads this, not the
 * core itself.
 */
export function reliable(core: BrandCore): { section: string; line: CoreLine }[] {
  return allLines(core).filter((x) => x.line.mark === "passed");
}

/**
 * The other half of his rule: a candidate "may shape a draft and must be
 * reported as open". This is what the UI shows back to the person.
 */
export function openLines(core: BrandCore): { section: string; line: CoreLine }[] {
  return allLines(core).filter((x) => x.line.mark === "candidate");
}

/** What is not answered at all, in his order. */
export function missing(core: BrandCore): string[] {
  const out: string[] = [];
  if (!core.who.name) out.push("Who they are");
  if (!core.who.role) out.push("What they do, in one line");
  for (const s of SENTENCES) if (!core.sentences[s.key]) out.push(`"${s.stem} …"`);
  if (!core.against) out.push("What the work stands against");
  if (!core.reader) out.push("The reader, at their most extreme");
  if (core.promises.length < PROMISES) {
    out.push(`${PROMISES - core.promises.length} more promise${PROMISES - core.promises.length === 1 ? "" : "s"} a reader can count on`);
  }
  if (!core.proofPoint) out.push("One proof point, exact enough to carry the claim");
  if (!core.hardRules.length) out.push("At least one hard rule");
  return out;
}

/**
 * How much of the core is the person's own rather than ours. Deliberately not
 * called completeness: a core full of candidates is complete and not yet theirs.
 */
export function confirmedShare(core: BrandCore): number {
  const lines = allLines(core);
  if (!lines.length) return 0;
  return Math.round((lines.filter((x) => x.line.mark === "passed").length / lines.length) * 100);
}

/**
 * The CORE as it reaches a prompt.
 *
 * Candidates are carried, because his rule allows them to shape a draft, but
 * each is labelled so the model cannot state one as settled, and the block
 * names what is still open. A silent candidate is how a guess becomes
 * someone's position.
 */
export function coreLines(core: BrandCore): string[] {
  const out: string[] = [];
  const w = core.who;
  if (w.name || w.role) {
    const bits = [w.name, w.role].filter(Boolean).join(" — ");
    const how = [
      w.edition ? `edition: ${w.edition}` : "",
      w.brandMode ? `brand mode: ${w.brandMode}` : "",
      w.valueWay ? `gives value ${w.valueWay}` : "",
    ].filter(Boolean);
    out.push(`WHO: ${bits}${how.length ? ` (${how.join("; ")})` : ""}`);
  }

  // The rule is stated once and the lines carry a short mark. Repeating the
  // whole sentence on every candidate cost about a thousand characters of
  // every prompt and taught the model nothing it had not read two lines up.
  const open = "  [candidate]";
  const say = (label: string, line: CoreLine) =>
    `${label}: ${line.text}${line.mark === "candidate" ? open : ""}`;

  if (allLines(core).some((x) => x.line.mark === "candidate")) {
    out.push("Lines marked [candidate] are our reading, not yet confirmed by them: they may shape a draft, and are never stated as settled fact.");
  }

  for (const s of SENTENCES) {
    const line = core.sentences[s.key];
    if (line) out.push(say(s.stem.toUpperCase(), line));
  }
  if (core.against) out.push(say("STANDS AGAINST", core.against));
  if (core.reader) out.push(say("THE READER", core.reader));
  if (core.promises.length) {
    out.push("PROMISES a reader can count on:");
    core.promises.forEach((l) => out.push(`  - ${l.text}${l.mark === "candidate" ? open : ""}`));
  }
  if (core.proofPoint) out.push(say("PROOF POINT", core.proofPoint));
  if (core.hardRules.length) {
    out.push(`HARD RULES — never break these (never more than ${MAX_HARD_RULES}):`);
    core.hardRules.forEach((l) => out.push(`  - ${l.text}`));
  }

  const gaps = missing(core);
  if (gaps.length) {
    out.push(`NOT ANSWERED YET: ${gaps.join("; ")}.`);
    out.push("Do not invent an answer to any of these. Where a piece needs one, mark it [NEEDS: the question] and carry on.");
  }
  return out;
}
