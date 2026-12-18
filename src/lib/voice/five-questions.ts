/**
 * The five questions the Judge asks of a finished piece, and their words.
 *
 * Their own module, and a pure one, because the screen that shows them is a
 * client component: importing them from `lib/ai/tasks` would ship zod and
 * every prompt template in the app to the browser for the sake of five
 * labels. The questions, their order and their wording are his
 * (02-judge/the-judge.md); the order is load-bearing, since a no on `true`
 * stops the rest.
 *
 * Not to be confused with `lib/voice/questions`, which is the onboarding
 * question bank: that asks a person about themselves, this asks a piece.
 */
export const QUESTIONS = ["true", "safe", "theirs", "worth_it", "fits"] as const;
export type QuestionKey = (typeof QUESTIONS)[number];

export const QUESTION_TEXT: Record<QuestionKey, string> = {
  true: "Is it true?",
  safe: "Is it safe to publish?",
  theirs: "Is it theirs?",
  worth_it: "Is it worth a stranger's time?",
  fits: "Does it fit the format?",
};

/**
 * Measured or read (T11).
 *
 * His judgement-is-not-measurement.md: "A check is either measured or read.
 * Each Judge check says which it is. Measured: contrast, length, banned words,
 * counts. Read: does it sound like them, does it carry their position. A read
 * check never returns a number that looks measured."
 *
 * All five of these are READ. Every one is a model's opinion of a piece, not a
 * count of anything, and saying so is the point: a "no" here is a judgement
 * the person may overrule, where "413 characters, LinkedIn stops at 3,000" is
 * a fact they cannot.
 *
 * The measured half lives in `lib/voice/check` -- the gate -- which is why
 * that file returns counts and this one returns yes or no. If a question here
 * ever starts returning a number, that is the rule breaking.
 */
export type CheckKind = "measured" | "read";

export const QUESTION_KIND: Record<QuestionKey, CheckKind> = {
  true: "read",
  safe: "read",
  theirs: "read",
  worth_it: "read",
  fits: "read",
};

/** Said to a person, once, above the five answers. */
export const READ_NOTE =
  "These five are read, not measured: they are a judgement about the piece, not a count. You can disagree.";

/** And its opposite, above the gate's findings. */
export const MEASURED_NOTE =
  "These are measured: characters, words, counts, contrast. Not an opinion.";
