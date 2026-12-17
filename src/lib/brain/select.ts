/**
 * Choosing what the brain hands over for one run.
 *
 * The brain has its own rule for this and it governs:
 * `01-operating-rules/load-order.md`.
 *
 *   "Read only what the job needs. A lean load writes better than a full one."
 *
 * So this is not "send the brain". It is a short, ordered list per task, and
 * the ordering is the rule's: always-files, then the recipe, then the format
 * card, then the drills the recipe names -- "Not the whole craft shelf."
 *
 * Pure: no database. The loader fetches what this names.
 */

/** The jobs the rule distinguishes. Mirrors ContextTask, plus the visual pass. */
export type BrainTask = "write" | "rewrite" | "check" | "reply" | "visual";

/** Read before anything else, whatever the job. */
export const ALWAYS = ["01-operating-rules/no-fabrication.md"];

/**
 * The card for each of our formats.
 *
 * From `docs/format-map.md` (T12), which is the settled mapping, not a fresh
 * guess. Where his card and our row do different jobs the mapping says so and
 * there is no entry here: `pitch_email` is an outbound pitch and his
 * `email-reply` is a reply in a thread, so neither stands in for the other.
 */
export const FORMAT_CARD: Record<string, string> = {
  linkedin_post: "06-formats/linkedin-post.md",
  ig_carousel: "06-formats/carousel.md",
  newsletter_section: "06-formats/newsletter-issue.md",
  talk_abstract: "06-formats/talk.md",
  bio: "06-formats/linkedin-profile.md",
  pdf_guide: "06-formats/pdf-guide.md",
  proposal: "06-formats/proposal.md",
  // case_study and business_document are deliberately absent: he has no card
  // for either, so there is nothing of his to load and the selector says so
  // rather than standing another card in for them.
};

/** For the second pass, and for the check. */
const REWRITE = ["01-operating-rules/ai-writing-rules.md"];
const JUDGE_SHELF = "02-judge";
const VISUAL = ["07-visual-system/how-visuals-are-made.md", "07-visual-system/visual-selector.md"];

/** What the loader needs to know about a file to choose it. */
export interface BrainIndexEntry {
  path: string;
  kind: string;
  shelf: string;
  title: string;
}

export interface Chosen {
  path: string;
  /** Why it is in the load, for the log and for anyone reading the prompt. */
  why: string;
}

/**
 * A file the job wanted and the brain has not got.
 *
 * The rule: "Say which one, and what the piece will lack because of it. Do not
 * fill the gap from general knowledge about people like them." So a gap is
 * carried out of here rather than swallowed.
 */
export interface Gap {
  what: string;
  lacks: string;
}

export interface Selection {
  files: Chosen[];
  gaps: Gap[];
}

export interface SelectInput {
  task: BrainTask;
  /** Our format key, e.g. "linkedin_post". */
  format?: string | null;
  /** A recipe chosen for this run, if one has been. */
  recipe?: string | null;
}

/**
 * What to load, in the order the rule gives.
 *
 * A recipe is loaded only when one has been chosen. Three recipes exist for a
 * LinkedIn post -- observation, point of view, story -- and picking between
 * them is a diagnosis the brain gives a selector, not something to settle by
 * taking the first row. Until that selector runs, the format card carries the
 * instruction, which is what the format map settled.
 */
export function selectBrain(index: BrainIndexEntry[], input: SelectInput): Selection {
  const have = new Map(index.map((e) => [e.path, e]));
  const files: Chosen[] = [];
  const gaps: Gap[] = [];

  const take = (path: string, why: string, lacks?: string): void => {
    if (files.some((f) => f.path === path)) return;
    if (have.has(path)) files.push({ path, why });
    else if (lacks) gaps.push({ what: path, lacks });
  };

  for (const p of ALWAYS) take(p, "always", "the rule against inventing facts is not in this run");

  if (input.task === "reply") {
    // "CORE.md, the context block for that channel, voice/red-pen. Nothing
    // else." All three are the person's, so the System Brain adds nothing.
    return { files, gaps };
  }

  if (input.recipe) {
    take(input.recipe, "the recipe for this job", "the recipe this run was asked for");
  }

  if (input.task === "write" || input.task === "visual") {
    const card = input.format ? FORMAT_CARD[input.format] : undefined;
    if (card) take(card, "the format card", "how this kind of piece is built");
    else if (input.format) {
      gaps.push({
        what: `a format card for ${input.format}`,
        lacks: "the piece is built from the brief alone, with no card saying what this format is",
      });
    }
  }

  if (input.task === "rewrite") {
    for (const p of REWRITE) take(p, "the second pass", "the house writing rules are not in this pass");
  }

  if (input.task === "check") {
    const judge = index.filter((e) => e.shelf.startsWith(JUDGE_SHELF) || e.path.startsWith(`${JUDGE_SHELF}/`));
    for (const j of judge.sort((a, b) => a.path.localeCompare(b.path))) take(j.path, "the judge");
    if (judge.length === 0) gaps.push({ what: JUDGE_SHELF, lacks: "nothing checks the piece before it is shown" });
  }

  if (input.task === "visual") {
    for (const p of VISUAL) take(p, "the visual pass", "how a visual is made is not in this run");
  }

  return { files, gaps };
}

/**
 * The drills a recipe names in its body.
 *
 * A recipe ends with a table of its steps against drills, written as paths
 * under the craft shelf: `before/real-job`, `shape/one-sentence`,
 * `open/opening-field`. They are resolved against what the brain actually
 * holds, so a drill named but not yet written is a gap and not a broken load.
 */
export function drillsNamedIn(body: string, index: BrainIndexEntry[]): { paths: string[]; missing: string[] } {
  const drills = new Set(index.filter((e) => e.kind === "drill" || e.kind === "selector").map((e) => e.path));
  const paths: string[] = [];
  const missing: string[] = [];
  const seen = new Set<string>();

  // A bare `folder/name`, which is how the recipes write them. The shelf is
  // not spelled out in the table, so each is tried under the craft shelf.
  for (const m of body.matchAll(/\b([a-z][a-z0-9]*(?:-[a-z0-9]+)*\/[a-z][a-z0-9]*(?:-[a-z0-9]+)*)\b/g)) {
    const token = m[1];
    if (seen.has(token)) continue;
    seen.add(token);
    const candidates = [`05-craft/${token}.md`, `${token}.md`];
    const hit = candidates.find((c) => drills.has(c));
    if (hit) paths.push(hit);
    else if (token.startsWith("05-craft/")) missing.push(token);
  }
  return { paths, missing };
}
