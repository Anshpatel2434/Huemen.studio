/**
 * Reading one System Brain file.
 *
 * Pure: no filesystem, no database. The importer reads bytes, this decides
 * what they mean, and tests can hold it to a string.
 *
 * Every brain file carries the same label block -- Title, Shelf, Kind, Covers,
 * Use when and the rest -- but it is written two ways across the 181 files,
 * and both are correct as far as the brain's own guide is concerned:
 *
 *   1. the labels first, then the `# Heading` and the body (25 files);
 *   2. the `# Heading` first, then the labels inside a fenced block (82).
 *
 * Supporting only the first would have silently dropped four shelves --
 * craft, playbooks, judge and formats are almost all written the second way --
 * so both are read here rather than asking him to rewrite a hundred files.
 */

/** The labels the loader selects on. Everything found is also kept verbatim. */
export interface BrainLabels {
  title: string;
  shelf: string;
  kind: string;
  covers?: string;
  useWhen?: string;
  dontUseWhen?: string;
  /** "Needs from the Personal Brain": what this file cannot run without. */
  needs?: string;
  produces?: string;
  leadsTo?: string;
  connections?: string;
  source?: string;
  rights?: string;
  /** As written ("5 December 2026"): prose, not a date. */
  lastChecked?: string;
  status?: string;
}

export interface BrainFile extends BrainLabels {
  /** Every label as written, including ones with no column of their own. */
  labels: Record<string, string>;
  body: string;
}

/** Why a file was not taken, in words an import report can print. */
export class NotABrainFile extends Error {}

const LABEL = /^([A-Z][A-Za-z'’\- ]{1,40}):[ \t]*(.*)$/;

/** "Use when" and "Don't use when" become useWhen and dontUseWhen. */
function camel(label: string): string {
  const words = label.replace(/[’']/g, "").split(/[\s-]+/).filter(Boolean);
  return words
    .map((w, i) => (i === 0 ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()))
    .join("");
}

/** The long one gets the name it has in the type, not a mechanical one. */
const RENAMED: Record<string, string> = { needsFromThePersonalBrain: "needs" };

function readLabels(lines: string[]): { found: Record<string, string>; bodyFrom: number } | null {
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;

  // Layout 1: the labels are the first thing in the file.
  if (lines[i]?.startsWith("Title:")) {
    const found: Record<string, string> = {};
    for (; i < lines.length && lines[i].trim(); i++) {
      const m = LABEL.exec(lines[i]);
      if (!m) break;
      found[m[1]] = m[2].trim();
    }
    return { found, bodyFrom: i };
  }

  // Layout 2: a heading, then the labels inside the first fenced block. The
  // body is what follows that block -- the heading is the title again, and
  // keeping it would put the title in the body of every second file.
  for (let j = i; j < lines.length; j++) {
    if (!lines[j].trim().startsWith("```")) continue;
    const found: Record<string, string> = {};
    let k = j + 1;
    for (; k < lines.length && !lines[k].trim().startsWith("```"); k++) {
      const m = LABEL.exec(lines[k]);
      if (m) found[m[1]] = m[2].trim();
    }
    return Object.keys(found).length ? { found, bodyFrom: k + 1 } : null;
  }
  return null;
}

/**
 * One file's labels and body.
 *
 * Throws rather than guessing: a file with no label block is a working note
 * (a build log, a reading list), not product knowledge, and importing it as
 * though it were would put Sahil's notes-to-self into generation.
 */
export function parseBrainFile(text: string): BrainFile {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const read = readLabels(lines);
  if (!read) throw new NotABrainFile("no label block");

  const { found, bodyFrom } = read;
  const out: Record<string, string> = {};
  for (const [label, value] of Object.entries(found)) {
    if (!value) continue;
    const key = camel(label);
    out[RENAMED[key] ?? key] = value;
  }
  for (const must of ["title", "shelf", "kind"]) {
    if (!out[must]) throw new NotABrainFile(`no ${must}`);
  }

  return {
    ...(out as unknown as BrainLabels),
    labels: found,
    body: lines.slice(bodyFrom).join("\n").trim(),
  };
}

/** The path a file is known by: forward slashes, no extension, no leading dot. */
export function brainPath(relative: string): string {
  return relative.replace(/\\/g, "/").replace(/^\.?\//, "");
}
