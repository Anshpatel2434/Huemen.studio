/**
 * The five questions (client brain, 02-judge/the-judge.md).
 *
 * Every rule here is quoted from that file. They are enforced in code rather
 * than trusted to the model, because a model asked to be strict about its own
 * evidence will say it was.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { QUESTIONS, theJudge, voiceJudge, type Answer } from "@/lib/ai/tasks";
import { canReturnAgain, handOver, judgePassed, vetAnswers, RETURN_LIMIT } from "@/lib/voice/judge";

const PIECE = "I shipped four products in two years.\n\nThe third one failed because nobody wanted it.\n\nAsk the boring question first.";

const answer = (over: Partial<Answer> & Pick<Answer, "question">): Answer => ({
  answer: "yes",
  fromPiece: "I shipped four products in two years.",
  fromBrain: "Facts: four products, 2024-2026.",
  because: "It matches the facts on file.",
  change: "",
  ...over,
});

const all = (over: Partial<Record<Answer["question"], Partial<Answer>>> = {}): Answer[] =>
  QUESTIONS.map((q) => answer({ question: q, ...(over[q] ?? {}) }));

describe("five questions, each with evidence", () => {
  it("returns exactly five, in his order, whatever came back", () => {
    expect(vetAnswers(PIECE, all()).map((a) => a.question)).toEqual(["true", "safe", "theirs", "worth_it", "fits"]);
    // A missing one is unanswered, not absent.
    const short = vetAnswers(PIECE, [answer({ question: "true" })]);
    expect(short).toHaveLength(5);
    expect(short[1].answer).toBe("cannot_judge");
    // A duplicate is dropped, not counted twice.
    expect(vetAnswers(PIECE, [answer({ question: "true" }), answer({ question: "true", because: "second" })])[0].because).not.toBe("second");
  });

  it('demotes an answer whose evidence is not in the piece: "an answer without evidence is not an answer"', () => {
    const [first] = vetAnswers(PIECE, all({ true: { fromPiece: "I shipped nine products in two years." } }));
    expect(first.answer).toBe("cannot_judge");
    expect(first.evidenceMissing).toBe(true);
    // And it says so, rather than going quiet.
    expect(first.because).toMatch(/not in the piece/);
  });

  it("keeps an answer whose evidence really is in the piece", () => {
    const [first] = vetAnswers(PIECE, all());
    expect(first.answer).toBe("yes");
    expect(first.fromPiece).toBe("I shipped four products in two years.");
  });

  it('demotes a no that names no change: "\'this is vague\' is not a finding"', () => {
    const vague = vetAnswers(PIECE, all({ safe: { answer: "no", change: "   ", because: "This is vague." } }));
    expect(vague[1].answer).toBe("cannot_judge");
    const named = vetAnswers(PIECE, all({ safe: { answer: "no", change: "Delete the third sentence." } }));
    expect(named[1]).toMatchObject({ answer: "no", change: "Delete the third sentence." });
  });

  it("keeps cannot_judge as a real answer and never dresses it as a yes", () => {
    const [first] = vetAnswers(PIECE, all({ true: { answer: "cannot_judge", fromPiece: "", fromBrain: "No facts on file.", because: "Nothing to hold it against." } }));
    expect(first.answer).toBe("cannot_judge");
    expect(first.fromPiece).toBe("");
  });

  it('stops at the first question: "a piece that is not true is not checked for voice"', () => {
    const v = vetAnswers(PIECE, all({ true: { answer: "no", change: "Add the source for the four products." } }));
    expect(v[0]).toMatchObject({ answer: "no", change: "Add the source for the four products." });
    for (const a of v.slice(1)) {
      expect(a.answer).toBe("cannot_judge");
      expect(a.notAsked).toBe(true);
      expect(a.because).toMatch(/not true yet/);
    }
  });

  it("clears the change on a yes, so an honest pass carries no invented fault", () => {
    expect(vetAnswers(PIECE, all({ fits: { answer: "yes", change: "Maybe tighten the opening." } }))[4].change).toBe("");
  });

  it("passes only with no outstanding no", () => {
    expect(judgePassed(vetAnswers(PIECE, all()))).toBe(true);
    expect(judgePassed(vetAnswers(PIECE, all({ theirs: { answer: "no", change: "Delete \"leverage\"." } })))).toBe(false);
    // Cannot judge is not a fail. It is not a pass of that question either, but
    // it does not block the piece: the person is told what is missing.
    expect(judgePassed(vetAnswers(PIECE, all({ theirs: { answer: "cannot_judge", fromPiece: "" } })))).toBe(true);
  });
});

describe("twice, then the person", () => {
  it("returns a piece at most twice", () => {
    expect(RETURN_LIMIT).toBe(2);
    expect(canReturnAgain(0)).toBe(true);
    expect(canReturnAgain(1)).toBe(true);
    expect(canReturnAgain(2)).toBe(false);
  });
});

describe("the hand-over is three lines, not the form", () => {
  it("says what it is built on, what was assumed and what is missing", () => {
    const h = handOver(vetAnswers(PIECE, all({ theirs: { answer: "no", change: "Delete \"leverage\"." } })), ["their facts", "six LinkedIn samples"]);
    expect(h.builtOn).toBe("their facts, six LinkedIn samples");
    expect(h.assumed).toBe('Delete "leverage".');
    expect(h.missing).toBe("Nothing missing.");
  });
  it("names the questions it could not judge, and keeps the unasked ones out of that list", () => {
    expect(handOver(vetAnswers(PIECE, all({ worth_it: { answer: "cannot_judge", fromPiece: "" } })), []).missing).toBe("Is it worth a stranger's time — not enough on file to say.");
    // A no on `true` leaves four unasked. They are not "missing": they were never asked.
    expect(handOver(vetAnswers(PIECE, all({ true: { answer: "no", change: "Add the source." } })), []).missing).toBe("Nothing missing.");
  });
  it("says plainly when there is nothing on file to build on", () => {
    expect(handOver(vetAnswers(PIECE, all()), []).builtOn).toBe("Nothing on file yet.");
  });
});

describe("the stand-in, with no model", () => {
  it("answers theirs from the never-list and cannot_judge elsewhere, never a flattering yes", () => {
    const out = theJudge.mock!("Draft:\nWe leverage synergy daily.\n\nNever use: leverage, synergy");
    const byKey = Object.fromEntries(out.answers.map((a) => [a.question, a]));
    expect(byKey.theirs).toMatchObject({ answer: "no" });
    expect(byKey.theirs.change).toMatch(/leverage/i);
    expect(byKey.true.answer).toBe("cannot_judge");
    expect(out.answers).toHaveLength(5);
  });
  it("survives vetting, which is the point of quoting the draft", () => {
    const draft = "We leverage synergy daily.";
    const out = theJudge.mock!(`Draft:\n${draft}\n\nNever use: leverage`);
    expect(vetAnswers(draft, out.answers)[2].answer).toBe("no");
  });
});

/**
 * T4: "The structure he has studied is the only truth for him, not the
 * mechanics. There is no judgment on the mechanics." -- 00:46
 *
 * Measured 17 December, before the change: the same sentences in two
 * arrangements produced findings that followed where a line SAT. Move the ask
 * above the story and the "opening pattern" finding moved with it, onto a
 * sentence that had been fine a moment earlier; the judge called the quoted
 * opener example "the required opening statement" and faulted every draft
 * that did not begin with it.
 *
 * Both halves of the fix are asserted at source, because what is being
 * protected is an instruction to a model: there is no pure function to call,
 * and a test that called the model would be a weather report.
 */
describe("the judge reads the mechanics, not the shape", () => {
  const tasks = readFileSync("src/lib/ai/tasks.ts", "utf8");
  const contract = voiceJudge.contract ?? "";

  it("tells the judge what a finding may be about", () => {
    expect(contract).toMatch(/Judge the mechanics/);
    // The named mechanics, so "mechanics" cannot quietly become a word
    // meaning whatever the model likes.
    for (const m of ["sentence length", "rhythm", "punctuation", "contractions"]) {
      expect(contract.toLowerCase(), m).toContain(m);
    }
  });

  it("rules position out as a finding on its own", () => {
    expect(contract).toMatch(/Where a line sits in the piece is not a finding/);
    expect(contract).toMatch(/being first, last or in the middle/);
    // The specific failure seen: the opener example read as required text.
    expect(contract).toMatch(/quoted examples are examples/);
    expect(contract).toMatch(/If the only thing wrong with a line is its position, there is no finding/);
  });

  it("keeps structure one input rather than the verdict", () => {
    expect(contract).toMatch(/Structure is one input and never the whole verdict/);
    expect(contract).toMatch(/clean on the mechanics, it passes, whatever shape it is in/);
  });

  it("puts those three before the rest, because they decide what a finding is", () => {
    const i = contract.indexOf("Judge the mechanics");
    const j = contract.indexOf("Return the lines that matter");
    expect(i).toBeGreaterThanOrEqual(0);
    expect(j).toBeGreaterThan(i);
  });

  it("does not let a 'why' blame the line's place", () => {
    expect(contract).toMatch(/never that the line is in the wrong place/);
  });

  it("is reachable: the rules are in the task the judge actually runs", () => {
    expect(tasks).toMatch(/export const voiceJudge/);
    expect(voiceJudge.key).toBe("voice_judge");
  });
});

describe("an opener example is an example, not a line to reuse", () => {
  const ctx = readFileSync("src/lib/voice/context.ts", "utf8");

  it("says so on the closers too, which carried no warning at all", () => {
    expect(ctx).toMatch(/Opens with moves like these[\s\S]{0,160}never a line to reuse or require/);
    expect(ctx).toMatch(/Closes with moves like these[\s\S]{0,160}not a line to reuse or require/);
  });

  it("marks the quote as an example where it is printed", () => {
    // Both lists print `pattern — e.g. "example"`. Without the e.g. the model
    // read the quote as the line it had to find.
    expect([...ctx.matchAll(/\$\{o\.pattern\} — e\.g\. /g)]).toHaveLength(1);
    expect([...ctx.matchAll(/\$\{cl\.pattern\} — e\.g\. /g)]).toHaveLength(1);
  });

  it("calls the body arc a tendency rather than an order", () => {
    expect(ctx).toMatch(/A piece often moves/);
    expect(ctx).toMatch(/not an order a piece has to follow/);
  });
});

/**
 * The five questions, on screen (T4's open box, 17 December).
 *
 * The machinery was written and tested in December and called by nothing. What
 * is asserted here is the wiring: that the answers reach a screen, that they
 * survive the refresh that follows, and that they do not outlive the words
 * they quote.
 */
describe("the five questions reach a person", () => {
  const stage = readFileSync("src/lib/pipeline/judge.ts", "utf8");
  const board = readFileSync("src/app/w/[id]/p/[pid]/content/content-board.tsx", "utf8");
  const content = readFileSync("src/lib/data/content.ts", "utf8");
  const actions = readFileSync("src/app/w/[id]/p/[pid]/content/actions.ts", "utf8");

  it("vets what the model said before anyone sees it", () => {
    // The four rules are enforced in lib/voice/judge; the point here is that
    // the stage runs them rather than storing the raw answers.
    expect(stage).toMatch(/vetAnswers\(text, answers\)/);
    expect(stage.indexOf("vetAnswers")).toBeLessThan(stage.indexOf("putStage"));
  });

  it("asks through the one context builder, on the check task", () => {
    expect(stage).toMatch(/loadBrandContext\(scope, "en", piece\.channel, "check"\)/);
  });

  it("writes the answers onto the piece, not back to the browser alone", () => {
    expect(stage).toMatch(/stage: "judge"/);
    expect(stage).toMatch(/answers: vetted\.map/);
    expect(content).toMatch(/function judgedAnswers/);
    expect(content).toMatch(/judged: judgedAnswers\(r\.pipeline\)/);
  });

  it("is asked by a person, never automatically", () => {
    // A model call on every render is a bill nobody agreed to.
    expect(actions).toMatch(/export async function judgeContentAction/);
    expect(board).toMatch(/onAsk=\{\(\) => run\("judge"/);
  });

  it("shows the evidence, because an answer without it is not an answer", () => {
    expect(board).toMatch(/\{a\.fromPiece\}/);
    expect(board).toMatch(/Held against: \{a\.fromBrain\}/);
    expect(board).toMatch(/Change: \{a\.change\}/);
  });

  it("does not print a brain line against a question that was never asked", () => {
    // What is on a notAsked answer is what the model said before it was set
    // aside: shown, it reads as a verdict that was never reached.
    expect(board).toMatch(/\{a\.fromBrain && !a\.notAsked &&/);
  });

  it("drops the answers when the words they quote change", () => {
    // Both write paths: the edit panel and the canvas.
    const dropped = [...content.matchAll(/st->>'stage' <> 'judge'/g)];
    expect(dropped).toHaveLength(2);
    // And only on a copy change -- moving a piece between pillars is not one.
    expect(content).toMatch(/WHEN \$6 THEN \(SELECT COALESCE\(jsonb_agg\(st\)/);
  });

  it("keeps the stages in the pipeline's own order, not the order they were written", () => {
    const record = readFileSync("src/lib/pipeline/record.ts", "utf8");
    expect(record).toMatch(/STAGES\.indexOf\(a\.stage\) - STAGES\.indexOf\(b\.stage\)/);
  });
});
