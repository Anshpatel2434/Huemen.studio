/**
 * T9 -- the Personal Brand Core.
 *
 * The shape and the rules are his (Personal Brain/_template/CORE.md,
 * who-may-be-named.md, decisions.md), so they are asserted against what he
 * wrote rather than against what seemed sensible.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  allLines, confirmedShare, coreLines, DECISION_SUBJECTS, EMPTY_CORE, MARKS,
  MAX_HARD_RULES, missing, openLines, parseCore, parseLine, PROMISES, reliable,
  SENTENCES, TESTS, type BrandCore,
} from "@/lib/brand/core";
import { buildBrandContext, CONTEXT_VERSION } from "@/lib/context/context-builder";

const src = (p: string) => readFileSync(p, "utf8");
const TPL = "sahil_gandhi_files/Personal Brain/Personal Brain/_template";
const said = (text: string, mark: "passed" | "candidate" = "candidate") =>
  mark === "passed" ? { text, mark, test: "opposites" as const, by: "them" } : { text, mark };

describe("the shape is his", () => {
  it("carries his four sentences, in his order, each with its own test", () => {
    expect(SENTENCES.map((s) => s.key)).toEqual(["aim", "belief", "means", "never"]);
    const card = src(`${TPL}/CORE.md`);
    for (const s of SENTENCES) expect(card).toContain(s.stem);
    // The tests are attached to the sentences he attached them to.
    expect(SENTENCES.find((s) => s.key === "belief")!.test).toBe("opposites");
    expect(SENTENCES.find((s) => s.key === "means")!.test).toBe("observable");
    expect(SENTENCES.find((s) => s.key === "never")!.test).toBe("money");
    expect(SENTENCES.find((s) => s.key === "aim")!.test).toBeNull();
  });

  it("keeps his numbers: never more than seven hard rules, three promises", () => {
    expect(MAX_HARD_RULES).toBe(7);
    expect(PROMISES).toBe(3);
    expect(src(`${TPL}/CORE.md`)).toContain("Never more than seven");
    const over = parseCore({ hardRules: Array.from({ length: 12 }, (_, i) => said(`rule ${i}`)) });
    expect(over.hardRules).toHaveLength(MAX_HARD_RULES);
    expect(parseCore({ promises: Array.from({ length: 9 }, () => said("p")) }).promises).toHaveLength(PROMISES);
  });

  it("holds his six decision subjects", () => {
    const card = src(`${TPL}/decisions/decisions.md`);
    for (const s of DECISION_SUBJECTS) expect(card).toContain(s);
    expect(DECISION_SUBJECTS).toHaveLength(6);
  });
});

describe("the mark is the point", () => {
  it("has his three marks, weakest first", () => {
    expect([...MARKS]).toEqual(["needs", "candidate", "passed"]);
    expect(src(`${TPL}/CORE.md`)).toContain("Only passed lines may be relied on in a piece");
  });

  it("will not let a line claim passed without naming the test and who ran it", () => {
    // His mark is "passed (which test, who ran it, when)". Without those the
    // word means nothing, so it must not outrank a candidate.
    expect(parseLine({ text: "a line", mark: "passed" })!.mark).toBe("candidate");
    expect(parseLine({ text: "a line", mark: "passed", test: "money" })!.mark).toBe("candidate");
    expect(parseLine({ text: "a line", mark: "passed", test: "money", by: "them" })!.mark).toBe("passed");
  });

  it("reads an unknown mark as candidate, never as passed", () => {
    expect(parseLine({ text: "a line", mark: "approved" })!.mark).toBe("candidate");
    expect(parseLine({ text: "a line" })!.mark).toBe("candidate");
  });

  it("separates what may be relied on from what is only open", () => {
    const core = parseCore({
      against: said("jargon", "passed"),
      reader: said("a founder"),
      proofPoint: said("Ran 40 workshops", "passed"),
    });
    expect(reliable(core).map((x) => x.line.text).sort()).toEqual(["Ran 40 workshops", "jargon"]);
    expect(openLines(core).map((x) => x.line.text)).toEqual(["a founder"]);
    expect(allLines(core)).toHaveLength(3);
  });

  it("counts what is theirs, not what is filled in", () => {
    // A core full of candidates is complete and not yet theirs.
    const guessed = parseCore({ against: said("a"), reader: said("b"), proofPoint: said("c") });
    expect(missing(guessed)).not.toContain("What the work stands against");
    expect(confirmedShare(guessed)).toBe(0);
    expect(confirmedShare(parseCore({ against: said("a", "passed") }))).toBe(100);
    expect(confirmedShare(EMPTY_CORE)).toBe(0);
  });
});

describe("what reaches the prompt", () => {
  const core: BrandCore = parseCore({
    who: { name: "Sahil", role: "brand strategist", edition: "independent", brandMode: "stand out" },
    sentences: { belief: said("plain beats clever", "passed"), never: said("I never take work I can't name") },
    against: said("jargon as a substitute for thought", "passed"),
    hardRules: [said("Never name a client unasked")],
  });

  it("leads with the core, because his file says read first", () => {
    const block = buildBrandContext({ core }).serialized;
    expect(block.indexOf("## CORE — read first")).toBe(0);
    expect(block).toContain("Sahil — brand strategist");
    expect(block).toContain("edition: independent");
  });

  it("marks a candidate as open rather than passing it off as settled", () => {
    const block = buildBrandContext({ core }).serialized;
    const neverLine = block.split("\n").find((l) => l.includes("I never take work"))!;
    expect(neverLine).toContain("[candidate]");
    const beliefLine = block.split("\n").find((l) => l.includes("plain beats clever"))!;
    expect(beliefLine).not.toContain("[candidate]");
    // And the rule itself is stated once, not repeated on every line.
    const block2 = buildBrandContext({ core }).serialized;
    expect(block2.split("never stated as settled fact").length - 1).toBe(1);
  });

  it("names what nobody has answered, and forbids inventing it", () => {
    const block = buildBrandContext({ core }).serialized;
    expect(block).toContain("NOT ANSWERED YET");
    expect(block).toContain("Do not invent an answer");
    expect(block).toContain("[NEEDS: the question]");
    // The gap is the real question, not a field name.
    expect(block).toContain("The reader, at their most extreme");
  });

  it("says nothing at all when there is no core", () => {
    expect(buildBrandContext({}).serialized).not.toContain("## CORE");
    expect(coreLines(EMPTY_CORE).some((l) => l.startsWith("WHO:"))).toBe(false);
  });

  it("travels on a version, so a changed block is never mistaken for an old one", () => {
    expect(buildBrandContext({ core }).version).toBe(CONTEXT_VERSION);
    expect(CONTEXT_VERSION).toBeGreaterThanOrEqual(14);
  });
});

describe("who may be named", () => {
  it("states his rule in the block: not on the list means not named", () => {
    const block = buildBrandContext({
      people: [
        { name: "Dana", mayBeNamed: "no", mayBeDescribed: true },
        { name: "Priya", mayBeNamed: "yes", mayBeDescribed: false },
      ],
    }).serialized;
    expect(block).toContain("Dana: must NOT be named");
    expect(block).toContain("may be described without the name");
    expect(block).toContain("Priya: may be named");
    expect(block).toContain("Anyone not on this list is not named");
    expect(block).toContain("[CONFIRM: may they be named?]");
  });

  it("turns an unanswered row into asking, never into permission", () => {
    const block = buildBrandContext({ people: [{ name: "Rohan", mayBeNamed: "ask", mayBeDescribed: false }] }).serialized;
    expect(block).toContain("ASK FIRST");
    expect(block).not.toContain("Rohan: may be named");
  });

  it("is the same list the Judge's safety question reads", () => {
    expect(src(`${TPL}/relationships/who-may-be-named.md`)).toContain("The Judge's question 2 reads this file");
  });
});

describe("onboarding builds all of it, in his order", () => {
  it("asks the parts his quote names", async () => {
    const { SCREENS } = await import("@/lib/onboarding/screens");
    const at = (k: string) => SCREENS.indexOf(k as never);
    // "First the profile, then positioning, voice, effects, look ... offers,
    // what it sells, pricing, relationships, decisions."
    expect(at("name")).toBeLessThan(at("position"));
    expect(at("position")).toBeLessThan(at("writing"));
    expect(at("writing")).toBeLessThan(at("look"));
    expect(at("look")).toBeLessThan(at("offers"));
    expect(at("offers")).toBeLessThan(at("rules"));
    expect(at("rules")).toBeLessThan(at("draft"));
  });

  it("leaves no screen unreachable", async () => {
    // Every screen but the last must be advanced to by something, or a person
    // walks past it forever.
    const { SCREENS } = await import("@/lib/onboarding/screens");
    const dir = "src/app/w/[id]/onboarding";
    // Some screens advance from an action, some straight from the screen that
    // precedes them, so both are read.
    const flow = readdirSync(dir)
      .filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"))
      .map((f) => src(`${dir}/${f}`))
      .join("\n");
    for (const s of SCREENS.slice(1)) {
      expect(flow, `nothing advances to "${s}"`).toContain(`advanceAction(tenantId, "${s}")`);
    }
  });

  it("writes what was typed as candidate, never as passed", () => {
    // A form has run no test and named no one who did.
    const actions = src("src/app/w/[id]/onboarding/actions.ts");
    expect(actions).toContain('mark: "candidate"');
    expect(actions).not.toMatch(/mark: "passed"/);
  });

  it("shows each sentence's test beside the question", () => {
    const screen = src("src/app/w/[id]/onboarding/core-screens.tsx");
    expect(screen).toContain("TESTS[s.test]");
    expect(TESTS.money).toContain("money on the table");
  });
});
