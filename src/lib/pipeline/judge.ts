/**
 * The five questions, asked of a finished piece.
 *
 * "Is it true? Is it safe to publish? Is it theirs? Is it worth a stranger's
 * time? Does it fit the format?" -- his 02-judge/the-judge.md. The questions,
 * the order and the four rules about what counts as an answer are his; they
 * are enforced in code (lib/voice/judge vetAnswers), because a model asked to
 * be strict about its own evidence will say it was.
 *
 * The answers go on the piece rather than back to the caller alone: the page
 * revalidates, and a verdict that lives only in the browser is gone by the
 * time the person looks for it.
 *
 * Server-only.
 */
import "server-only";
import { withTenantSession } from "@/db/session";
import { loadBrandContext } from "@/lib/context/context-loader";
import type { ProjectScope } from "@/lib/data/projects";
import { runTask } from "@/lib/ai";
import { theJudge, QUESTION_TEXT } from "@/lib/ai/tasks";
import { vetAnswers, judgePassed, type VettedAnswer } from "@/lib/voice/judge";
import { putStage } from "./record";
import type { StageRecord } from "./stages";

export interface JudgeRun {
  answers: VettedAnswer[];
  /** No outstanding no. Not the same as "nothing to say": a cannot_judge passes. */
  passed: boolean;
  /** One line for the record and the toast. */
  note: string;
}

/** What the note says, in the plain words the screen uses. */
function noteFor(answers: VettedAnswer[]): string {
  const no = answers.filter((a) => a.answer === "no").length;
  const cannot = answers.filter((a) => a.answer === "cannot_judge").length;
  if (no) return `${no} of the five came back no.${cannot ? ` ${cannot} could not be judged.` : ""}`;
  if (cannot === answers.length) return "None of the five could be judged: there is not enough on file yet.";
  if (cannot) return `The five passed, ${cannot} of them unjudged for want of something on file.`;
  return "All five passed.";
}

export async function askTheJudge(scope: ProjectScope, itemId: string): Promise<JudgeRun | { error: string }> {
  const piece = await withTenantSession(scope, async (c) =>
    (
      await c.query<{ hook: string | null; body: string | null; cta: string | null; channel: string; format: string; topic: string | null; pipeline: StageRecord[] | null }>(
        `SELECT hook, body, cta, channel, format, topic, pipeline FROM content_items WHERE id = $1 AND project_id = $2`,
        [itemId, scope.projectId],
      )
    ).rows[0],
  );
  if (!piece) return { error: "That piece is not in this project." };

  const text = [piece.hook, piece.body, piece.cta].filter(Boolean).join("\n\n").trim();
  if (!text) return { error: "There is nothing written yet to judge." };

  const { answers } = await runTask(scope, theJudge, {
    // Through the one builder, on the check task, like every other read of a
    // finished piece (INV-2).
    context: await loadBrandContext(scope, "en", piece.channel, "check"),
    taskInput: judgeInput(text, piece.format, piece.topic),
    contentItemId: itemId,
  });

  // His four rules, applied to what came back, before anyone sees it.
  const vetted = vetAnswers(text, answers);
  const note = noteFor(vetted);
  await putStage(scope, itemId, piece.pipeline, {
    stage: "judge",
    note,
    answers: vetted.map((a) => ({
      question: a.question,
      answer: a.answer,
      fromPiece: a.fromPiece,
      fromBrain: a.fromBrain,
      because: a.because,
      change: a.change,
      ...(a.evidenceMissing ? { evidenceMissing: true } : {}),
      ...(a.notAsked ? { notAsked: true } : {}),
    })),
  });
  return { answers: vetted, passed: judgePassed(vetted), note };
}

function judgeInput(text: string, format: string, topic: string | null): string {
  return [
    `Format: ${format}`,
    topic?.trim() ? `Topic: ${topic.replace(/\s+/g, " ").trim()}` : "",
    "",
    "The five questions, in this order:",
    ...Object.entries(QUESTION_TEXT).map(([k, q]) => `- ${k}: ${q}`),
    "",
    "Draft:",
    text,
  ].filter(Boolean).join("\n");
}
