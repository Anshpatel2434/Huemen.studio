/**
 * T11 -- the operating rules are product rules.
 *
 * His `01-operating-rules/` holds nine. The task was to read them and say
 * which are enforced, which are not, and which we contradict. These tests pin
 * the ones that are now enforced in code, so they cannot quietly stop being
 * true. The full audit is in docs/operating-rules.md.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  findGaps, gapList, hedgedFigures, readyToPublish, sayGaps, SIX_WAYS, uniqueGaps,
} from "@/lib/brand/gaps";
import { QUESTION_KIND, QUESTIONS, READ_NOTE } from "@/lib/voice/five-questions";
import { canReturnAgain, RETURN_LIMIT } from "@/lib/voice/judge";

const RULES = "sahil_gandhi_files/System Brain/System Brain/01-operating-rules";
const src = (p: string) => readFileSync(p, "utf8");

describe("when a fact is missing: the gap is the correct output", () => {
  const piece = "We started in [NEEDS: the year the practice started] and grew.";

  it("reads his marker, in his format", () => {
    expect(src(`${RULES}/when-a-fact-is-missing.md`)).toContain("[NEEDS: the year the practice started]");
    expect(findGaps(piece)).toEqual([
      { kind: "needs", need: "the year the practice started", marker: "[NEEDS: the year the practice started]" },
    ]);
  });

  it("reads a permission gap too, which is what a name becomes", () => {
    const g = findGaps("I worked with [CONFIRM: may Dana be named?] last year");
    expect(g[0].kind).toBe("confirm");
    expect(g[0].need).toBe("may Dana be named?");
  });

  it("is not fooled by case or spacing, because this comes back from a model", () => {
    expect(findGaps("[needs:a number]")).toHaveLength(1);
    expect(findGaps("[ NEEDS :  a number ]")).toHaveLength(0); // a space before the colon is not his marker
    expect(findGaps("[NEEDS:  a number  ]")[0].need).toBe("a number");
  });

  it("ignores ordinary brackets and an empty marker", () => {
    expect(findGaps("a line [like this] and [NEEDS: ]")).toEqual([]);
  });

  it("counts the same gap twice as one job", () => {
    const twice = "[NEEDS: a client number] ... later [NEEDS: a client number]";
    expect(findGaps(twice)).toHaveLength(2);
    expect(uniqueGaps(twice)).toHaveLength(1);
  });

  it("lists every gap at the end, which is his rule", () => {
    expect(src(`${RULES}/when-a-fact-is-missing.md`)).toContain("List every gap again at the end of the piece");
    const list = gapList("[NEEDS: a year] and [CONFIRM: may Dana be named?]");
    expect(list[0]).toContain("Still needed before this can go out (2)");
    expect(list).toContain("  - a year");
    expect(list).toContain("  - Permission: may Dana be named?");
  });

  it("marks a piece with a gap as not ready to publish", () => {
    expect(src(`${RULES}/no-fabrication.md`)).toContain("marked as not ready to publish");
    expect(readyToPublish(piece)).toBe(false);
    expect(readyToPublish("We started in 2014 and grew.")).toBe(true);
  });

  it("never removes or smooths the gap", () => {
    // "A draft with the gap smoothed shut" is the failure, not the gap.
    expect(sayGaps(piece)).toContain("Left in place on purpose");
    expect(sayGaps(piece)).toContain("nothing here was invented");
    // Nothing in the module rewrites the text it is given.
    expect(src("src/lib/brand/gaps.ts")).not.toMatch(/text\.replace\(GAP_RE/);
  });

  it("offers his six ways, in his order, and picks none of them", () => {
    expect(SIX_WAYS.map((w) => w.key)).toEqual(["check", "make-true", "narrow", "figure", "replace", "cut"]);
    expect(SIX_WAYS[1].note).toContain("Often the best of the six");
  });

  it("knows the shape of a figure that was invented rather than sourced", () => {
    // "Never a figure that looks plausible. Not 'about 2,000', not 'X%'."
    expect(hedgedFigures("about 2,000 founders")).toEqual(["about 2,000"]);
    expect(hedgedFigures("roughly 40% of them")).toEqual(["roughly 40%"]);
    expect(hedgedFigures("40% of them, from the 2025 survey")).toEqual([]);
  });

  it("is visible in the check, as a note and not a craft failure", () => {
    // A gap is reported so it cannot be missed, but it is not a must-fix:
    // "A draft handed over with a gap still showing is a correct draft."
    const check = src("src/lib/voice/check.ts");
    const at = check.indexOf('code: "gap_open"');
    expect(at).toBeGreaterThan(-1);
    const block = check.slice(at, at + 220);
    expect(block).toContain('severity: "note"');
    expect(block).not.toContain("mustFix");
  });

  it("holds the yes at the one door to approved", () => {
    const ship = src("src/lib/pipeline/ship.ts");
    expect(ship).toContain("uniqueGaps");
    // Before the claims pass: there is nothing to learn from fact-checking a
    // line that is admittedly unfinished.
    expect(ship.indexOf("uniqueGaps")).toBeLessThan(ship.indexOf("unsupported_claim"));
  });
});

describe("judgement is not measurement", () => {
  it("says which each check is, because his rule says each must", () => {
    expect(src(`${RULES}/judgement-is-not-measurement.md`)).toContain("A check is either measured or read");
    for (const q of QUESTIONS) expect(QUESTION_KIND[q]).toBe("read");
    expect(READ_NOTE).toContain("read, not measured");
  });

  it("gives the five no score at all", () => {
    // "Give a score nobody measured" is on his Never list.
    const judge = src("src/lib/voice/judge.ts");
    expect(judge).not.toMatch(/score\s*[:=]\s*\d/);
    expect(src("src/lib/voice/check.ts")).toContain("It does NOT\n * return a score");
  });
});

describe("when they ask for a change: twice, then the person", () => {
  it("keeps his number", () => {
    expect(RETURN_LIMIT).toBe(2);
    expect(src(`${RULES}/when-they-ask-for-a-change.md`)).toContain("Two rounds is normal");
    expect(canReturnAgain(0)).toBe(true);
    expect(canReturnAgain(1)).toBe(true);
    expect(canReturnAgain(2)).toBe(false);
  });

  it("is wired to the judge, not merely declared", () => {
    // It was written in T4 and called by nothing until T11.
    const run = src("src/lib/pipeline/judge.ts");
    expect(run).toContain("canReturnAgain(failedBefore)");
    expect(run).toContain("handOver(vetted");
    // Counted off the piece's own record, so it survives a reload.
    expect(run).toContain("piece.pipeline ?? []");
  });
});

describe("the rule he parked stays parked", () => {
  it("is not enforced, because he said not to", () => {
    const parked = src(`${RULES}/no-hidden-persuasion.md`);
    expect(parked).toContain("we'll test it before we add it, ignore it for now");
    // Nothing in the app implements it. If that changes, it should be a
    // decision someone took on purpose, not a drift.
    expect(src("docs/operating-rules.md")).toContain("Parked by him");
  });
});
