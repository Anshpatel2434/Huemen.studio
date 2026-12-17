/**
 * What the code does with the model's line findings (the judgement half of
 * the check, lib/ai/tasks voiceJudge) before a person sees them. Pure: no I/O.
 *
 * A model's finding is a suggestion; these are the parts that are checked
 * rather than trusted (2026-11-17 QA):
 *
 *   - the line must be in the draft, or it can't be shown or replaced;
 *   - the words the reason is about (`quote`) must be in that line, or the
 *     reason is about something that isn't there ("missing contraction on
 *     can't" for a line without it) and the finding is dropped;
 *   - a fix that still carries a phrase the same check flagged (a never-word,
 *     a stock phrase) is not a fix: it is dropped and the finding stays
 *     without one;
 *   - an empty fix on a line that drifts means "cut this line".
 *
 * And the score follows the findings: a line marked off brand caps the score
 * under "On brand", the same way a must-fix finding from the code does.
 */
import type { JudgeResult, LineFinding } from "@/lib/ai/tasks";
import { type Answer } from "@/lib/ai/tasks";
import { QUESTIONS, QUESTION_TEXT, type QuestionKey } from "@/lib/voice/five-questions";
import { type VoiceIssue } from "./check";
import { ANTI_AI_PHRASES } from "./platforms";
import { CLAIM_MESSAGE, unsupportedClaims, type UnsupportedClaim } from "./facts";
import type { VoiceIndex } from "./types";

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const WORD_CHAR = /[\p{L}\p{N}]/u;

/** The phrase as a whole-word, case-blind pattern (a phrase ending in punctuation has no word edge there). */
function phraseRe(phrase: string): RegExp {
  const p = phrase.trim();
  const edge = (c: string) => (WORD_CHAR.test(c) ? "\\b" : "");
  return new RegExp(`${edge(p[0])}${escapeRe(p)}${edge(p[p.length - 1])}`, "i");
}

/**
 * The phrases the deterministic check flags in this text: their never-words
 * and the watch-list phrases they have not proven as their own. A fix may not
 * contain any of them, and the judge is told so.
 */
export function flaggedPhrases(text: string, index: Pick<VoiceIndex, "neverWords" | "allowedExceptions">): string[] {
  const exceptions = index.allowedExceptions.map((e) => e.toLowerCase());
  const watch = ANTI_AI_PHRASES.filter((p) => !exceptions.includes(p));
  const never = index.neverWords.map((w) => w.trim()).filter(Boolean);
  return [...new Set([...never, ...watch])].filter((p) => phraseRe(p).test(text));
}

/** Any phrase from `banned` that is in the text. Used on a fix, against everything the check would flag. */
export function carriedOver(text: string, banned: string[]): string[] {
  return banned.filter((p) => p.trim() && phraseRe(p).test(text));
}

/**
 * Keep the findings a person can act on, as described at the top of the file.
 * `banned` is every phrase a fix may not contain: the person's never-list and
 * the watch-list (not only the ones in this draft, so a fix can't swap one
 * stock phrase for another).
 */
/**
 * A fix that states a fact the brand context does not back up, where the line
 * it replaces did not already state one: that is an invented fact, not a fix
 * (lib/voice/facts). Off when there is no grounding to check against.
 */
function invents(fix: string, line: string, grounding?: string): boolean {
  if (grounding == null) return false;
  return unsupportedClaims(fix, grounding).length > unsupportedClaims(line, grounding).length;
}

export function vetFindings(draft: string, findings: JudgeResult["findings"], banned: string[], grounding?: string): LineFinding[] {
  const whole = squash(draft);
  const out: LineFinding[] = [];
  const seen = new Set<string>();
  for (const f of findings) {
    const line = f.line.trim();
    if (!line || !whole.includes(squash(line)) || seen.has(line)) continue;
    const quote = f.quote.trim().replace(/^["“'‘]+|["”'’]+$/g, "");
    // The reason has to be about words that are there.
    if (f.verdict !== "on" && (!quote || !squash(line).toLowerCase().includes(squash(quote).toLowerCase()))) continue;
    seen.add(line);
    if (f.verdict === "on") {
      out.push({ ...f, line, quote, fix: "", remove: false });
      continue;
    }
    let fix = f.fix.trim().replace(/^["“]([\s\S]*)["”]$/, "$1").trim();
    const remove = fix === "";
    // Not a fix if it changes nothing, or keeps what was flagged.
    if (!remove && (squash(fix) === squash(line) || carriedOver(fix, banned).length > 0 || invents(fix, line, grounding))) fix = "";
    out.push({ ...f, line, quote, fix, remove });
  }
  return out;
}

/**
 * The line as a pattern that finds it in the piece whatever the spacing: a
 * model copies a line with one space where the piece has a line break, and
 * the finding should still land on it.
 */
function lineRe(line: string): RegExp | null {
  const words = line.trim().split(/\s+/).filter(Boolean);
  return words.length ? new RegExp(words.map(escapeRe).join("\\s+")) : null;
}

/** Whether the line a finding quotes is (still) in the text. */
export const hasLine = (text: string, line: string): boolean => lineRe(line)?.test(text) ?? false;

/**
 * The text with one finding applied: the line replaced by its fix, or cut
 * (with the blank line it leaves). Null when the line is no longer there.
 */
export function applyFinding(text: string, f: Pick<LineFinding, "line" | "fix" | "remove">): string | null {
  const at = lineRe(f.line);
  if (!at || !at.test(text)) return null;
  if (!f.remove) return f.fix ? text.replace(at, () => f.fix) : null;
  return text
    .replace(at, "\u0000")
    // A line cut from between two others takes one of its line breaks with it.
    .replace(/\n?[ \t]*\u0000[ \t]*\n?/, (m) => (m.includes("\n") ? "\n" : " "))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/**
 * How many lines were read as drifting or off.
 *
 * This used to fold them into the gate's number, which was the thing his
 * judgement-is-not-measurement.md forbids: the line verdicts are READ, the
 * gate is MEASURED, and turning one into arithmetic on the other produces a
 * number nobody measured. They are now reported side by side and never
 * combined. (14 December.)
 */
export function readCount(lines: Pick<LineFinding, "verdict">[] | null | undefined): { drift: number; off: number } {
  return {
    drift: (lines ?? []).filter((l) => l.verdict === "drift").length,
    off: (lines ?? []).filter((l) => l.verdict === "off").length,
  };
}

/** Whether the list holds anything that must be fixed before the piece can be on brand. */
export const hasMustFix = (issues: VoiceIssue[]): boolean => issues.some((i) => i.mustFix);

const normalForMatch = (s: string): string =>
  s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

/**
 * The unsupported claims a REWRITE adds: what the new text states that the old
 * text did not already state. A sentence the rewrite keeps from the piece is
 * not new (the piece was already there), so it does not block the rewrite.
 * Grounding is the brand context plus the piece's topic (lib/voice/facts).
 */
export function addedClaims(before: string, after: string, grounding: string): UnsupportedClaim[] {
  const was = normalForMatch(before);
  const beforeDigits = digitsIn(before);
  return unsupportedClaims(after, grounding).filter((c) => !isOld(c, was, beforeDigits));
}

const digitsIn = (s: string): Set<string> => new Set([...s.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => m[0].replace(/,/g, "")));

/**
 * Whether a claim the rewrite states was already in the piece: a number is old
 * when every figure in it was in the piece (a reworded sentence keeps its figure);
 * anything else is old when its sentence is in the piece as written.
 */
function isOld(c: UnsupportedClaim, was: string, beforeDigits: Set<string>): boolean {
  if (c.kind === "number") {
    const figures = [...digitsIn(c.excerpt)];
    if (figures.length && figures.every((f) => beforeDigits.has(f))) return true;
  }
  // An excerpt cut for length ends in an ellipsis; the part before it is still the sentence.
  return was.includes(normalForMatch(c.excerpt.replace(/…$/, "")));
}

/** What the person is told when a rewrite is not saved: nothing changed, what it adds, what to do. */
export function blockedRewriteMessage(claims: UnsupportedClaim[]): string {
  const shown = claims.slice(0, 3).map((c) => `“${c.excerpt}”`).join(" ");
  const more = claims.length > 3 ? ` and ${claims.length - 3} more` : "";
  const why = claims[0] ? CLAIM_MESSAGE[claims[0].kind] : "";
  return `Nothing was changed. The rewrite adds ${shown}${more}. ${why} Then ask again.`.replace(/ +/g, " ");
}

/**
 * A rewrite that adds a claim the brand context does not back up. Thrown
 * before anything is saved: the piece keeps its old text, and `rewrite` holds
 * what the model wrote so the caller can show it.
 */
export class UnsupportedRewriteError extends Error {
  claims: UnsupportedClaim[];
  rewrite: string;
  constructor(claims: UnsupportedClaim[], rewrite: string) {
    super(blockedRewriteMessage(claims));
    this.name = "UnsupportedRewriteError";
    this.claims = claims;
    this.rewrite = rewrite;
  }
}

// ---- the five questions (his 02-judge/the-judge.md) ------------------------

/**
 * An answer after the code has vetted it. `evidenceMissing` records that the
 * model claimed a quote the piece does not contain, which is why the answer was
 * demoted — the person should be able to see that happened rather than find a
 * silent "cannot judge".
 */
export type VettedAnswer = Answer & { evidenceMissing?: boolean; notAsked?: boolean };

/**
 * The five answers, vetted. Four rules, all from his file, all enforced here
 * rather than trusted to the model:
 *
 *  1. "An answer without evidence is not an answer." A yes or no whose
 *     piece-side quote is not really in the piece becomes cannot_judge.
 *  2. "A fail names the change." A no with no named change is not a usable
 *     finding, so it also becomes cannot_judge.
 *  3. "A piece that is not true is not checked for voice." A no on `true`
 *     stops the rest: they come back marked notAsked, not answered.
 *  4. Exactly five, in order, one per question. A missing one is cannot_judge,
 *     a duplicate is dropped.
 */
export function vetAnswers(piece: string, answers: Answer[] | null | undefined): VettedAnswer[] {
  const whole = squash(piece).toLowerCase();
  const byKey = new Map<QuestionKey, Answer>();
  for (const a of answers ?? []) if (!byKey.has(a.question)) byKey.set(a.question, a);

  const vetted = QUESTIONS.map((question): VettedAnswer => {
    const a = byKey.get(question);
    if (!a)
      return { question, answer: "cannot_judge", fromPiece: "", fromBrain: "", because: "This question came back unanswered.", change: "" };

    const quote = a.fromPiece.trim().replace(/^["“'‘]+|["”'’]+$/g, "");
    const cannot = (because: string, evidenceMissing = false): VettedAnswer => ({
      ...a,
      answer: "cannot_judge",
      fromPiece: "",
      because,
      change: "",
      ...(evidenceMissing ? { evidenceMissing: true } : {}),
    });

    if (a.answer === "cannot_judge") return { ...a, fromPiece: "", change: "" };
    // 1. The evidence has to be in the piece.
    if (!quote || !whole.includes(squash(quote).toLowerCase()))
      return cannot("The evidence for this answer is not in the piece, so it does not stand.", true);
    // 2. A no has to name the change.
    if (a.answer === "no" && !a.change.trim())
      return cannot("This came back as a no with no change named, so it is not a usable finding.");
    return { ...a, fromPiece: quote, change: a.answer === "yes" ? "" : a.change.trim() };
  });

  // 3. Not true, not checked for voice.
  const untrue = vetted[0].question === "true" && vetted[0].answer === "no";
  if (!untrue) return vetted;
  return vetted.map((a, i) =>
    i === 0
      ? a
      : { ...a, answer: "cannot_judge" as const, fromPiece: "", change: "", notAsked: true, because: "Not asked: the piece is not true yet, and a piece that is not true is not checked for voice." },
  );
}

/** Whether the piece can go to the person: no outstanding no. */
export const judgePassed = (answers: VettedAnswer[]): boolean => !answers.some((a) => a.answer === "no");

/**
 * "Twice, then the person." After two failed returns the piece goes to them
 * with the problem stated plainly, rather than looping.
 */
export const RETURN_LIMIT = 2;
export const canReturnAgain = (returnsSoFar: number): boolean => returnsSoFar < RETURN_LIMIT;

/**
 * What the person sees. Not the form — "the person gets the piece and three
 * lines: what it is built on, what was assumed, what is missing."
 */
export function handOver(answers: VettedAnswer[], builtOn: string[]): { builtOn: string; assumed: string; missing: string } {
  const noes = answers.filter((a) => a.answer === "no");
  const cannot = answers.filter((a) => a.answer === "cannot_judge" && !a.notAsked);
  return {
    builtOn: builtOn.length ? builtOn.join(", ") : "Nothing on file yet.",
    assumed: noes.length ? noes.map((a) => a.change).join(" ") : "Nothing that needed assuming.",
    missing: cannot.length
      ? cannot.map((a) => QUESTION_TEXT[a.question].replace(/\?$/, "")).join(", ") + " — not enough on file to say."
      : "Nothing missing.",
  };
}
