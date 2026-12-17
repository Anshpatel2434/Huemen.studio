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
