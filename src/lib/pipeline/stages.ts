/**
 * The one path a request takes to become a piece.
 *
 * His words, 07:32-08:14: "Request a LinkedIn post: pick a recipe and format,
 * load it, draft it, then judge whether everything is written correctly from
 * the facts, and then ship."
 *
 * That is five stages, and they are named here so every job runs the same
 * path instead of each module arranging its own. The point is not ceremony:
 * it is that "did this get judged before it shipped?" has one answer, in one
 * place, for a post and a proposal alike.
 *
 * Pure: no I/O. What each stage does lives in `run.ts`.
 */

export const STAGES = ["select", "load", "draft", "judge", "ship"] as const;
export type Stage = (typeof STAGES)[number];

/** What each stage is for, in his terms. Shown in the UI and the logs. */
export const STAGE_LABEL: Record<Stage, string> = {
  select: "Pick the recipe and format",
  load: "Load the brand and the method",
  draft: "Write it",
  judge: "Check it against the facts and the voice",
  ship: "Hand it over",
};

/**
 * The ten jobs he listed, 07:32-08:14.
 *
 * Each names the format it produces. All ten are covered as of 17 December;
 * a job added later with no format row is still listed, because the gap is
 * the useful part -- it says what the pipeline cannot do yet rather than
 * leaving it to be discovered one disappointed client at a time.
 */
export interface Job {
  key: string;
  label: string;
  /** Our format key, or null where we have no row for it yet. */
  format: string | null;
  /** Where it is built, when it is not a content format. */
  where?: string;
}

export const JOBS: Job[] = [
  { key: "position", label: "Build my position", format: null, where: "onboarding, the brand foundation" },
  { key: "voice", label: "Learn my voice", format: null, where: "onboarding, the voice pack" },
  { key: "look", label: "Build my look", format: null, where: "onboarding, the visual identity" },
  { key: "linkedin_profile", label: "Set up my LinkedIn profile", format: "bio" },
  { key: "bio", label: "Write my bio", format: "bio" },
  { key: "linkedin_post", label: "A LinkedIn post", format: "linkedin_post" },
  { key: "pdf_guide", label: "A PDF guide", format: "pdf_guide" },
  { key: "business_document", label: "A business document", format: "business_document" },
  { key: "proposal", label: "Build me a proposal", format: "proposal" },
  { key: "case_study", label: "Build me a case study", format: "case_study" },
];

export const JOB = new Map(JOBS.map((j) => [j.key, j]));

/** A stage that ran, what it decided, and whether it stopped the piece. */
export interface StageRecord {
  stage: Stage;
  /** One line a person can read: which recipe, how many findings, why it stopped. */
  note: string;
  /**
   * A stage may refuse. The brain refuses in several places by design -- no
   * real moment, no position on file, a claim nothing supports -- and a
   * refusal that is swallowed is the whole product's failure mode. So a stop
   * is a value the caller must handle, not an exception to lose.
   */
  stopped?: boolean;
  /**
   * What the ship gate would not let past, in the piece's own words.
   *
   * Kept on the record rather than handed back once, because the reason a
   * piece is not shipped has to outlive the click: the page revalidates after
   * a hold, and a reason that lives only in the browser is gone by the time
   * the person looks for it.
   */
  claims?: { excerpt: string; message: string }[];
  /**
   * The five questions, as answered and vetted (lib/voice/judge vetAnswers).
   *
   * On the record for the same reason as `claims`: the answers are the
   * reason a piece is or is not ready, and a reason that lives only in the
   * browser is gone the moment the page revalidates. Kept as data, not as a
   * rendered sentence, so the screen can show the quote, the brain line and
   * the named change rather than a summary of them.
   */
  answers?: JudgeAnswer[];
}

/**
 * One answer, flattened for storage.
 *
 * Mirrors `VettedAnswer` (lib/voice/judge) rather than importing it, because
 * this module is pure and shared with the client: it must not pull in the
 * judge, which pulls in the model layer.
 */
export interface JudgeAnswer {
  question: string;
  answer: "yes" | "no" | "cannot_judge";
  fromPiece: string;
  fromBrain: string;
  because: string;
  change: string;
  /** The answer was demoted because its quote was not in the piece. */
  evidenceMissing?: boolean;
  /** Not asked: the piece failed "true", and an untrue piece is not checked for voice. */
  notAsked?: boolean;
}

export interface RunRecord {
  stages: StageRecord[];
  /** The last stage that completed. */
  reached: Stage;
  stopped: boolean;
}

export function reached(stages: StageRecord[]): Stage {
  const done = stages.filter((s) => !s.stopped);
  return done.length ? done[done.length - 1].stage : "select";
}
