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
import { FORMATS, formatByKey, formatIsDocument, findPlaceholders } from "@/lib/content/formats";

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

  it("covers all ten: every job either writes a format or is built somewhere", () => {
    // Four of them had no format row until 17 December. The gap was the
    // useful part then and the absence of one is the useful part now: a job
    // added later with neither is a scope conversation, not something to
    // discover one disappointed client at a time.
    const open = JOBS.filter((j) => !j.format && !j.where);
    expect(open).toEqual([]);
  });

  it("names a format that exists, for every job that writes one", () => {
    // A job pointing at a format key nothing defines would fail at the moment
    // a client picked it, with a stack trace rather than an answer.
    for (const job of JOBS) {
      if (!job.format) continue;
      expect(FORMATS.some((f) => f.key === job.format), `${job.key} -> ${job.format}`).toBe(true);
    }
  });

  it("writes the four documents as documents, not as posts", () => {
    // A proposal measured against how long his LinkedIn posts run came back
    // four lines long with none of its sections (17 December).
    for (const key of ["pdf_guide", "proposal", "case_study", "business_document"]) {
      expect(formatIsDocument(key), key).toBe(true);
      expect(formatByKey(key).channel).toBe("document");
    }
    expect(formatIsDocument("linkedin_post")).toBe(false);
  });

  it("holds a document that still has a [REVIEW:] item in it", () => {
    // His proposal card: a fee that is not settled in offers/ is a [REVIEW]
    // item and the proposal is held. The same guard that catches a
    // placeholder has to catch his convention, or the gate is decorative.
    expect(findPlaceholders("The fee is [REVIEW: fee] on signature.")).toHaveLength(1);
    expect(findPlaceholders("Pay [placeholder] now")).toHaveLength(1);
    expect(findPlaceholders("A fee of 4,000 on signature.")).toHaveLength(0);
  });
});

describe("the select stage", () => {
  const src = readFileSync("src/lib/pipeline/select.ts", "utf8");

  it("does not spend a model call asking which post recipe fits a proposal", () => {
    // Asked four times on 17 December -- a guide, a proposal, a case study, a
    // business document -- the selector said "no recipe" four times, because
    // every recipe he has written is for a post or an audit. Paying a strong
    // model to hear that is waste, and on Groq's free tier it was enough to
    // push the draft over the per-minute budget and fail the whole request.
    expect(src).toMatch(/return formatIsDocument\(format\) \? \[\] : rows;/);
    // ...and it is the format that decides, not a hardcoded list of four, so
    // a recipe whose path names one of them narrows to it instead.
    expect(src).toMatch(/narrowed\.length\) return narrowed/);
  });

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
