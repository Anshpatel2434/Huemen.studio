/**
 * knowledge/ -- the shelf the person owns (T5).
 *
 * "Knowledge, which is like memory... I have written it in ours but I have not
 * seen it. We need somewhere our memory can stay. But for now it is an empty
 * file." -- 15:37.
 *
 * What is pinned here is his Personal Brain README, because the rules are his
 * and a later change that quietly drops one would be a change to his product,
 * not to ours.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildBrandContext, CONTEXT_VERSION } from "@/lib/context/context-builder";
import { KNOWLEDGE_KINDS, QUOTABLE } from "@/lib/data/knowledge";

const shelf = (over: Partial<Parameters<typeof buildBrandContext>[0]["knowledge"] extends (infer T)[] | null | undefined ? T : never> = {}) => ({
  title: "How we price a cohort",
  kind: "note" as const,
  about: "The pricing rule for group work",
  useFor: "Any proposal that mentions group coaching",
  quotable: "ask" as const,
  body: "Cohorts are priced per seat, not per hour.",
  ...over,
});

describe("the shelf is his card, field for field", () => {
  it("keeps his four kinds", () => {
    // "my note | my document | someone else's work | a link"
    expect([...KNOWLEDGE_KINDS]).toEqual(["note", "document", "theirs", "link"]);
  });

  it("keeps his three answers to may-be-quoted", () => {
    expect([...QUOTABLE]).toEqual(["yes", "no", "ask"]);
  });

  it("defaults to asking, because an item nobody cleared is one a draft must not print", () => {
    const sql = readFileSync("migrations/0034_knowledge.sql", "utf8");
    expect(sql).toMatch(/quotable\s+text NOT NULL DEFAULT 'ask'/);
  });

  it("is isolated at the database, not in a WHERE clause (INV-1, and his rule 2)", () => {
    const sql = readFileSync("migrations/0034_knowledge.sql", "utf8");
    expect(sql).toMatch(/ALTER TABLE knowledge_items ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/ALTER TABLE knowledge_items FORCE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/USING \(tenant_id = app_current_tenant\(\)\)/);
  });

  it("is never written by the system on its own initiative (his rule 1)", () => {
    // No model call in the data module or its actions: a shelf the system
    // writes to by itself is not a shelf the person owns.
    const data = readFileSync("src/lib/data/knowledge.ts", "utf8");
    const actions = readFileSync("src/app/w/[id]/brand/knowledge/actions.ts", "utf8");
    for (const src of [data, actions]) {
      expect(src).not.toMatch(/runTask|generateText|streamText/);
    }
  });
});

describe("the shelf reaches the prompt", () => {
  it("is a section of the one context block", () => {
    const ctx = buildBrandContext({ knowledge: [shelf()] });
    expect(ctx.serialized).toContain("## WHAT THEY KNOW");
    // The exact number is pinned once, in tests/layer1-core; here it only has
    // to be at or past the version the shelf arrived in.
    expect(CONTEXT_VERSION).toBeGreaterThanOrEqual(12);
  });

  it("carries the card: kind, what it is for, and whether it may be quoted", () => {
    const ctx = buildBrandContext({ knowledge: [shelf()] });
    expect(ctx.serialized).toContain("How we price a cohort (their note, ask before quoting it in public)");
    expect(ctx.serialized).toContain("Use it for: Any proposal that mentions group coaching");
  });

  it("says their views are theirs", () => {
    const ctx = buildBrandContext({ knowledge: [shelf()] });
    expect(ctx.serialized).toContain("Their views here are theirs and may be written as theirs.");
    expect(ctx.serialized).toContain("Cohorts are priced per seat, not per hour.");
  });

  it("says a fact inside a note is not a fact on file", () => {
    // His rule, and the one that keeps the shelf from becoming a back door
    // around the facts gate.
    const ctx = buildBrandContext({ knowledge: [shelf()] });
    expect(ctx.serialized).toMatch(/A fact inside a note is not a fact on file/);
    expect(ctx.serialized).toMatch(/checked or attributed before it is printed/);
  });

  it("never sends someone else's words, only the fact that they exist", () => {
    // "Someone else's document kept here is a source to cite, never text to
    // reuse." The surest way to keep a stranger's sentences out of a draft is
    // to keep them out of the prompt.
    const ctx = buildBrandContext({
      knowledge: [shelf({ kind: "theirs", title: "A competitor's launch page", body: "SECRET SENTENCE FROM SOMEONE ELSE" })],
    });
    expect(ctx.serialized).toContain("A competitor's launch page (someone else's work");
    expect(ctx.serialized).not.toContain("SECRET SENTENCE FROM SOMEONE ELSE");
    expect(ctx.serialized).toContain("Someone else's work is a source to name, never text to reuse.");
  });

  it("marks an item that must never be quoted", () => {
    const ctx = buildBrandContext({ knowledge: [shelf({ quotable: "no" })] });
    expect(ctx.serialized).toContain("never quote this in public");
  });

  it("adds nothing to the block when the shelf is empty", () => {
    // An empty shelf is the state he complained about; it must not become a
    // heading with nothing under it.
    expect(buildBrandContext({ knowledge: [] }).serialized).not.toContain("WHAT THEY KNOW");
    expect(buildBrandContext({}).serialized).not.toContain("WHAT THEY KNOW");
  });

  it("sits before the voice: what they know is material, the voice is manner", () => {
    const s = buildBrandContext({ knowledge: [shelf()], voiceGuide: { toneDescriptors: ["direct"] } }).serialized;
    expect(s.indexOf("## WHAT THEY KNOW")).toBeLessThan(s.indexOf("## VOICE"));
  });

  it("is loaded for every task, not opted into like the brain", () => {
    const loader = readFileSync("src/lib/context/context-loader.ts", "utf8");
    expect(loader).toMatch(/const knowledge = await knowledgeForContext\(scope\)/);
    // Both build calls -- the one with a brand profile and the one without.
    expect([...loader.matchAll(/knowledge/g)].length).toBeGreaterThanOrEqual(4);
  });
});
