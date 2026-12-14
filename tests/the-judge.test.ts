/**
 * The five questions (client brain, 02-judge/the-judge.md).
 *
 * Every rule here is quoted from that file. They are enforced in code rather
 * than trusted to the model, because a model asked to be strict about its own
 * evidence will say it was.
 */
import { describe, expect, it } from "vitest";
import { QUESTIONS, theJudge, type Answer } from "@/lib/ai/tasks";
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
