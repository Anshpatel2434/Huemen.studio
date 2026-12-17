/**
 * Reading the System Brain's files.
 *
 * The fixtures here are written out rather than read from his folder:
 * sahil_gandhi_files/ is gitignored (it is his material and this repository is
 * public), so a test that opened it would pass here and fail everywhere else.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { NotABrainFile, brainPath, parseBrainFile } from "@/lib/brain/parse";

const TOP = `Title: Judgement is not measurement
Shelf: 01 Operating rules
Kind: rule
Covers: the line between an opinion and a result
Use when: scoring, ranking, predicting
Source: sources register, R002
Rights: own work
Last checked: 5 December 2026
Status: draft

# Judgement is not measurement

## Performance cannot be predicted

The system has no audience.
`;

const FENCED = `# Build a page

\`\`\`
Title: Build a page
Shelf: 08-playbooks
Kind: playbook
Covers: Planning and writing a whole web page
Use when: A new page is wanted
Don't use when: The page is a checkout
Needs from the Personal Brain: position/, proof/
Produces: a page outline
Leads to: 05-craft/during/section-drills
Status: ready
\`\`\`

## Purpose

One argument, section by section.
`;

describe("a brain file, written either way", () => {
  it("reads the labels that come before the heading", () => {
    const f = parseBrainFile(TOP);
    expect(f.title).toBe("Judgement is not measurement");
    expect(f.kind).toBe("rule");
    expect(f.useWhen).toBe("scoring, ranking, predicting");
    expect(f.lastChecked).toBe("5 December 2026");
    expect(f.body.startsWith("# Judgement is not measurement")).toBe(true);
  });

  it("reads the labels fenced under the heading", () => {
    // Four shelves -- craft, playbooks, judge, formats -- are written this
    // way almost throughout. Reading only the first layout would have dropped
    // them in silence.
    const f = parseBrainFile(FENCED);
    expect(f.title).toBe("Build a page");
    expect(f.kind).toBe("playbook");
    expect(f.dontUseWhen).toBe("The page is a checkout");
    expect(f.leadsTo).toBe("05-craft/during/section-drills");
  });

  it("gives the long label the short name the loader uses", () => {
    expect(parseBrainFile(FENCED).needs).toBe("position/, proof/");
  });

  it("keeps the body without repeating the title back into it", () => {
    // In the fenced layout the heading is the title again; keeping it would
    // open every second file with its own name.
    const f = parseBrainFile(FENCED);
    expect(f.body).not.toContain("Title: Build a page");
    expect(f.body.startsWith("## Purpose")).toBe(true);
  });

  it("keeps every label verbatim, including ones with no column", () => {
    const f = parseBrainFile(TOP);
    expect(f.labels["Source"]).toBe("sources register, R002");
    expect(f.labels["Use when"]).toBe("scoring, ranking, predicting");
  });

  it("refuses a working note rather than importing it as knowledge", () => {
    // A build log or a reading list is his notes to himself. Taking one in as
    // product knowledge would put it into generation.
    expect(() => parseBrainFile("# Build log\n\n- Monday: wrote the judge\n")).toThrow(NotABrainFile);
    expect(() => parseBrainFile("")).toThrow(NotABrainFile);
  });

  it("refuses a labelled file that has no title, shelf or kind", () => {
    expect(() => parseBrainFile("Title: x\nShelf: y\n\n# x\n")).toThrow(/no kind/);
  });

  it("names a file by a path that does not change with the operating system", () => {
    expect(brainPath("05-craft\\before\\idea-field.md")).toBe("05-craft/before/idea-field.md");
  });
});

describe("the import", () => {
  const SRC = "src/lib/brain/import.ts";

  it("works out what changed from the database, not from the row it just wrote", () => {
    // In a RETURNING clause brain_files.checksum is already the new value, so
    // comparing against it reports every file as unchanged -- including 93
    // files being imported for the first time.
    const src = readFileSync(SRC, "utf8");
    expect(src).toMatch(/WHERE brain_files\.checksum IS DISTINCT FROM EXCLUDED\.checksum/);
    expect(src).toMatch(/RETURNING \(xmax = 0\) AS inserted/);
    expect(src).not.toMatch(/brain_files\.checksum IS DISTINCT FROM \$19/);
  });

  it("re-reads into the same rows instead of piling up", () => {
    const src = readFileSync(SRC, "utf8");
    expect(src).toMatch(/ON CONFLICT \(COALESCE\(tenant_id/);
    // The folder is the truth: a file he deleted stops being used.
    expect(src).toMatch(/NOT \(path = ANY\(\$2::text\[\]\)\)/);
  });

  it("leaves his working notes out, and says which files lost their labels", () => {
    const src = readFileSync(SRC, "utf8");
    expect(src).toMatch(/WORKING_SHELVES = \["00-planning"\]/);
    expect(src).toMatch(/why: "working shelf"/);
    expect(src).toMatch(/report\.skipped\.push/);
  });

  it("ignores what a zip leaves behind", () => {
    expect(readFileSync(SRC, "utf8")).toMatch(/__MACOSX/);
  });
});
