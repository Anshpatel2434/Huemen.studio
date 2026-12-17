/**
 * Request to piece, as one named path.
 *
 * "Request a LinkedIn post: pick a recipe and format, load it, draft it, then
 * judge whether everything is written correctly from the facts, and then
 * ship." -- 07:32-08:14. What is tested here is mostly the order and the
 * refusals, because those are the parts that were missing: the drafting
 * already worked, and an optional check is not the thing he described.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { JOB, JOBS, STAGES, STAGE_LABEL, reached, type StageRecord } from "@/lib/pipeline/stages";

describe("the stages", () => {
  it("run in his order", () => {
    expect(STAGES).toEqual(["select", "load", "draft", "judge", "ship"]);
  });

  it("names every stage for a person to read", () => {
    for (const s of STAGES) expect(STAGE_LABEL[s], s).toBeTruthy();
  });

  it("reports the last stage that actually completed, not the last attempted", () => {
    const stages: StageRecord[] = [
      { stage: "select", note: "a recipe" },
      { stage: "load", note: "loaded" },
      { stage: "draft", note: "written" },
      { stage: "judge", note: "the check did not run", stopped: true },
    ];
    // A judge that could not run is not a judge that passed.
    expect(reached(stages)).toBe("draft");
  });

  it("starts at select when the first stage itself stopped", () => {
    expect(reached([{ stage: "select", note: "no brain", stopped: true }])).toBe("select");
  });
});

describe("the ten jobs he listed", () => {
  it("are all named, covered or not", () => {
    expect(JOBS).toHaveLength(10);
    for (const key of ["position", "voice", "look", "linkedin_profile", "bio", "linkedin_post", "pdf_guide", "business_document", "proposal", "case_study"]) {
      expect(JOB.get(key), key).toBeTruthy();
    }
  });

  it("says which have a format and which do not, instead of implying all do", () => {
    // The gap is the useful part: four of the ten have no format row yet, and
    // that is a scope conversation, not something to discover one
    // disappointed client at a time.
    const covered = JOBS.filter((j) => j.format || j.where);
    const open = JOBS.filter((j) => !j.format && !j.where);
    expect(covered.map((j) => j.key)).toEqual(["position", "voice", "look", "linkedin_profile", "bio", "linkedin_post"]);
    expect(open.map((j) => j.key)).toEqual(["pdf_guide", "business_document", "proposal", "case_study"]);
  });
});

describe("the select stage", () => {
  const src = readFileSync("src/lib/pipeline/select.ts", "utf8");

  it("puts the recipe's own conditions to the model, both of them", () => {
    // A "Don't use when" that never reaches the selector is a refusal he
    // wrote and we dropped.
    expect(src).toContain("Use when:");
    expect(src).toContain("Don't use when:");
  });

  it("only returns a recipe his brain actually holds", () => {
    expect(src).toMatch(/candidates\.find\(\(c\) => c\.path === recipe\.trim\(\)\)/);
  });

  it("treats no recipe as an answer, not an error", () => {
    expect(src).toMatch(/recipe: null/);
    expect(src).not.toMatch(/throw new Error\("No recipe/);
  });

  it("chooses against the person's own context, through the one builder (INV-2)", () => {
    expect(src).toMatch(/context: await loadBrandContext\(/);
  });
});

describe("the ship gate", () => {
  const src = readFileSync("src/lib/pipeline/ship.ts", "utf8");

  it("refuses on the facts and only on the facts", () => {
    // Voice drift is theirs to accept. A claim nothing supports is published
    // under their name and is not.
    expect(src).toMatch(/i\.code === "unsupported_claim"/);
    expect(src).not.toMatch(/verdict === "drift"/);
  });

  it("does not approve the piece when it holds it", () => {
    const held = src.slice(src.indexOf("if (claims.length)"), src.indexOf("await updateContent"));
    expect(held).not.toContain("approved");
    expect(held).toContain("stopped: true");
  });

  it("keeps the reason on the piece, so a refresh does not lose it", () => {
    expect(src).toMatch(/claims,/);
    expect(readFileSync("src/lib/data/content.ts", "utf8")).toContain("held: heldClaims(r.pipeline)");
  });
});

describe("approving goes through the gate", () => {
  const action = readFileSync("src/app/w/[id]/p/[pid]/content/actions.ts", "utf8");

  it("has no second door into approved", () => {
    // The save writes "edited" and the ship stage grants the status, or this
    // would be a gate with a way round it.
    expect(action).toMatch(/shipping \? \{ \.\.\.patch, status: "edited" \} : patch/);
    expect(action).toMatch(/await shipPiece\(scope, itemId\)/);
  });

  it("does not learn the voice from a piece that never shipped", () => {
    const i = action.indexOf("return { held:");
    // The call, not the import at the top of the file.
    const j = action.indexOf("learnFromApproval(scope,");
    expect(i).toBeGreaterThan(-1);
    expect(i).toBeLessThan(j);
  });
});

describe("the recipe reaches the prompt", () => {
  it("by being loaded, not by being mentioned", () => {
    // The selector's answer is only worth having if the loader then pulls
    // that recipe and the drills it names.
    const content = readFileSync("src/lib/data/content.ts", "utf8");
    expect(content).toMatch(/brain: \{ format: fmt\.key, recipe: input\.recipe \}/);
    expect(content).toMatch(/brain: \{ format: fmt\.key, recipe: item\.recipe \?\? null \}/);
  });

  it("is stamped on the piece, like the prompt version", () => {
    expect(readFileSync("src/lib/data/content.ts", "utf8")).toMatch(/prompt_template_id, created_by, recipe/);
  });
});
