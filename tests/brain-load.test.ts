/**
 * Choosing what the brain hands over.
 *
 * The rule being tested is the brain's own: `01-operating-rules/load-order.md`
 * -- "Read only what the job needs. A lean load writes better than a full
 * one." The index here is written out rather than read from his folder, which
 * is gitignored.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildBrandContext } from "@/lib/context/context-builder";
import { FORMAT_CARD, drillsNamedIn, selectBrain, type BrainIndexEntry } from "@/lib/brain/select";

const INDEX: BrainIndexEntry[] = [
  { path: "01-operating-rules/no-fabrication.md", kind: "rule", shelf: "01 Operating rules", title: "No fabrication" },
  { path: "01-operating-rules/ai-writing-rules.md", kind: "rule", shelf: "01 Operating rules", title: "AI writing rules" },
  { path: "02-judge/the-judge.md", kind: "rule", shelf: "02-judge", title: "The judge" },
  { path: "02-judge/claims-check.md", kind: "rule", shelf: "02-judge", title: "Claims check" },
  { path: "06-formats/linkedin-post.md", kind: "format card", shelf: "06-formats", title: "LinkedIn post" },
  { path: "07-visual-system/how-visuals-are-made.md", kind: "rule", shelf: "07-visual-system", title: "How visuals are made" },
  { path: "07-visual-system/visual-selector.md", kind: "selector", shelf: "07-visual-system", title: "Visual selector" },
  { path: "08-playbooks/linkedin-point-of-view-post.md", kind: "recipe", shelf: "08-playbooks", title: "A point-of-view post" },
  { path: "05-craft/shape/one-sentence.md", kind: "drill", shelf: "05-craft/shape", title: "One sentence" },
  { path: "05-craft/before/real-job.md", kind: "selector", shelf: "05-craft/before", title: "The real job" },
];
const paths = (i: Parameters<typeof selectBrain>[1]) => selectBrain(INDEX, i).files.map((f) => f.path);

describe("what one run loads", () => {
  it("always carries the rule against inventing", () => {
    for (const task of ["write", "rewrite", "check", "reply", "visual"] as const) {
      expect(paths({ task }), task).toContain("01-operating-rules/no-fabrication.md");
    }
  });

  it("writing takes the format card", () => {
    expect(paths({ task: "write", format: "linkedin_post" })).toEqual([
      "01-operating-rules/no-fabrication.md",
      "06-formats/linkedin-post.md",
    ]);
  });

  it("a short reply takes nothing else -- the rule says so in as many words", () => {
    // "CORE.md, the context block for that channel, voice/red-pen. Nothing
    // else." All three are the person's, so the System Brain adds nothing.
    expect(paths({ task: "reply", format: "linkedin_post" })).toEqual(["01-operating-rules/no-fabrication.md"]);
  });

  it("the second pass takes the house writing rules", () => {
    expect(paths({ task: "rewrite" })).toContain("01-operating-rules/ai-writing-rules.md");
  });

  it("the check takes the judge and not the craft shelf", () => {
    const got = paths({ task: "check", format: "linkedin_post" });
    expect(got).toContain("02-judge/the-judge.md");
    expect(got).toContain("02-judge/claims-check.md");
    expect(got).not.toContain("06-formats/linkedin-post.md");
    expect(got).not.toContain("05-craft/shape/one-sentence.md");
  });

  it("a visual takes how visuals are made, the selector and the card", () => {
    const got = paths({ task: "visual", format: "linkedin_post" });
    expect(got).toContain("07-visual-system/how-visuals-are-made.md");
    expect(got).toContain("07-visual-system/visual-selector.md");
    expect(got).toContain("06-formats/linkedin-post.md");
  });

  it("says what is missing instead of carrying on as though it were there", () => {
    // "Say which one, and what the piece will lack because of it. Do not fill
    // the gap from general knowledge about people like them."
    const { gaps } = selectBrain(INDEX, { task: "write", format: "x_post" });
    expect(gaps.map((g) => g.what)).toContain("a format card for x_post");
    expect(gaps[0].lacks).toBeTruthy();
  });

  it("maps our formats to his cards from the settled map, not a fresh guess", () => {
    // docs/format-map.md, T12. pitch_email is deliberately absent: his
    // email-reply is a reply in a thread and ours is an outbound pitch.
    expect(FORMAT_CARD.linkedin_post).toBe("06-formats/linkedin-post.md");
    expect(FORMAT_CARD.ig_carousel).toBe("06-formats/carousel.md");
    expect(FORMAT_CARD.pitch_email).toBeUndefined();
  });
});

describe("the drills a recipe names", () => {
  it("resolves the bare names in its step table against the craft shelf", () => {
    const body = "| 4 One sentence | shape/one-sentence, sharpen/observation-or-idea |\n| 1 | before/real-job |";
    const { paths: got, missing } = drillsNamedIn(body, INDEX);
    expect(got).toEqual(["05-craft/shape/one-sentence.md", "05-craft/before/real-job.md"]);
    // A drill named but not written is not a broken load.
    expect(missing).toEqual([]);
  });

  it("does not invent a drill out of ordinary prose", () => {
    expect(drillsNamedIn("read it and/or say it aloud", INDEX).paths).toEqual([]);
  });
});

describe("the method in the one context block", () => {
  const brain = {
    files: [{ path: "p", title: "No fabrication", kind: "rule", why: "always", useWhen: "always", body: "Do not invent." }],
    gaps: [{ what: "a format card for x_post", lacks: "nothing says what this format is" }],
    trimmed: ["05-craft/sharpen/the-cut.md"],
  };

  it("goes through the builder, between who they are and how they sound", () => {
    // INV-2: one block, one function. The craft sits where load-order.md puts
    // it -- after the person's core, before their voice.
    const ctx = buildBrandContext({ brain, voiceGuide: { toneDescriptors: ["dry"] } });
    const method = ctx.serialized.indexOf("## HOW THIS IS MADE");
    expect(method).toBeGreaterThan(-1);
    expect(method).toBeLessThan(ctx.serialized.indexOf("## VOICE"));
    expect(ctx.serialized).toContain("Do not invent.");
  });

  it("tells a missing file apart from one this run did not carry", () => {
    // Conflating them would tell the model the brain is short of drills it has.
    const s = buildBrandContext({ brain }).serialized;
    expect(s).toContain("What is missing from the method");
    expect(s).toContain("Do not fill these from general knowledge");
    expect(s).toContain("Steps whose drill is not in this run");
    expect(s).toContain("These exist and were not carried");
  });

  it("puts both in the warnings, where a log will show them", () => {
    const w = buildBrandContext({ brain }).warnings;
    expect(w.some((x) => x.startsWith("Method:") && x.includes("missing"))).toBe(true);
    expect(w.some((x) => x.includes("did not fit the load"))).toBe(true);
  });

  it("says nothing at all when there is no method to say", () => {
    expect(buildBrandContext({}).serialized).not.toContain("HOW THIS IS MADE");
  });
});

describe("who loads the method", () => {
  it("the generation paths do, and the pages do not", () => {
    // Fetching forty thousand characters of craft to print a score on a page
    // is waste, so the brain is opt-in rather than always-on.
    const content = readFileSync("src/lib/data/content.ts", "utf8");
    // Both generation paths ask for the method, and both name the recipe the
    // pipeline chose, so the selection is loaded rather than merely recorded.
    expect(content).toMatch(/brain: \{ format: fmt\.key, recipe: input\.recipe \}/);
    expect(content).toMatch(/"rewrite", \{ brain: \{ format: fmt\.key \} \}/);
    const loader = readFileSync("src/lib/context/context-loader.ts", "utf8");
    expect(loader).toMatch(/opts\.brain\s*\?\s*await loadBrain/);
  });

  it("reads the shared brain, never another workspace's rows", () => {
    expect(readFileSync("src/lib/brain/load.ts", "utf8").match(/tenant_id IS NULL/g)?.length).toBeGreaterThanOrEqual(2);
  });
});
