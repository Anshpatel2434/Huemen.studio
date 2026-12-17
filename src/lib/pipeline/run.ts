/**
 * The walk: request in, piece out, through the named stages.
 *
 * "Request a LinkedIn post: pick a recipe and format, load it, draft it, then
 * judge whether everything is written correctly from the facts, and then
 * ship." -- 07:32-08:14.
 *
 * This does not reimplement drafting. The stages call what already exists --
 * prepareDraft, generateText, judgeText -- and the value this adds is that
 * they now run in one order, in one place, and leave a record saying so. The
 * record is the point: "was this judged before it shipped?" becomes a column,
 * not a question for whoever shipped it.
 *
 * Server-only.
 */
import "server-only";
import { withTenantSession } from "@/db/session";
import type { ProjectScope } from "@/lib/data/projects";
import { generateContent, type DraftInput } from "@/lib/data/content";
import { judgeText } from "@/lib/data/check";
import { selectRecipe } from "./select";
import { FORMAT_CARD } from "@/lib/brain/select";
import { reached, type RunRecord, type StageRecord } from "./stages";

export interface WriteResult extends RunRecord {
  /** The piece, when one was written. */
  itemId: string | null;
  recipe: string | null;
}

/**
 * Write one piece, the whole way.
 *
 * A stage that stops the run is not an exception. His brain refuses in
 * several places by design -- no real moment, no position on file, a claim
 * nothing supports -- and a refusal turned into a thrown error is a refusal
 * nobody reads. So a stop is returned, with the reason, and the stages that
 * did run are still on the record.
 */
export async function writePiece(scope: ProjectScope, input: DraftInput): Promise<WriteResult> {
  const stages: StageRecord[] = [];
  const format = input.format;

  // 1. Select. Which recipe of his fits, if any.
  const chosen = await selectRecipe(scope, { format, topic: input.topic });
  stages.push({
    stage: "select",
    note: chosen.recipe ? `${chosen.recipe} — ${chosen.why}` : `No recipe: ${chosen.why}`,
  });

  // 2 and 3. Load and draft. These are one call today because prepareDraft
  // loads and generateText writes; they are named apart because they fail
  // apart -- a missing brand profile is not a model that would not answer.
  let itemId: string;
  try {
    itemId = await generateContent(scope, { ...input, recipe: chosen.recipe });
  } catch (e) {
    stages.push({ stage: "load", note: e instanceof Error ? e.message : "The draft could not be prepared.", stopped: true });
    return { stages, reached: reached(stages), stopped: true, itemId: null, recipe: chosen.recipe };
  }
  stages.push({ stage: "load", note: loadNote(chosen.recipe, format) });
  stages.push({ stage: "draft", note: "Written" });

  // 4. Judge. Against the facts and the voice, before anybody ships it.
  const judged = await judge(scope, itemId, input);
  stages.push(judged);

  // 5. Ship is a person's decision, so the run stops here with the piece
  // judged and the verdict on it. shipPiece is the other half.
  await recordStages(scope, itemId, stages, chosen.recipe);
  return { stages, reached: reached(stages), stopped: judged.stopped === true, itemId, recipe: chosen.recipe };
}

/**
 * What the load stage actually loaded.
 *
 * Said rather than assumed: two of the ten jobs have no card of his at all
 * (a case study, a business document), and a note claiming a card was loaded
 * for them would be a record that quietly lies about where the shape came
 * from -- which is the one thing this record exists not to do.
 */
export function loadNote(recipe: string | null, format: string): string {
  if (recipe) return "Brand context and the recipe's method";
  if (FORMAT_CARD[format]) return "Brand context and the format card";
  return "Brand context only: his brain has no card for this format";
}

async function judge(scope: ProjectScope, itemId: string, input: DraftInput): Promise<StageRecord> {
  const piece = await withTenantSession(scope, async (c) =>
    (
      await c.query<{ hook: string | null; body: string | null; cta: string | null; channel: string }>(
        `SELECT hook, body, cta, channel FROM content_items WHERE id = $1`,
        [itemId],
      )
    ).rows[0],
  );
  if (!piece) return { stage: "judge", note: "The piece could not be read back to judge it.", stopped: true };

  const text = [piece.hook, piece.body, piece.cta].filter(Boolean).join("\n\n");
  try {
    const findings = await judgeText(scope, text, piece.channel, itemId, input.topic);
    const off = findings.filter((f) => f.verdict === "off").length;
    const drift = findings.filter((f) => f.verdict === "drift").length;
    if (!off && !drift) return { stage: "judge", note: "Nothing to fix." };
    return { stage: "judge", note: `${off} off, ${drift} drifting. Shown before it ships.` };
  } catch (e) {
    // A judge that could not run is not a pass. The piece keeps, and the
    // record says the check did not happen, which is what the ship gate reads.
    return { stage: "judge", note: `Not checked: ${e instanceof Error ? e.message : "the check did not run"}.`, stopped: true };
  }
}

/**
 * Write the run onto the piece.
 *
 * Exported because the streamed draft takes the same stages by a different
 * road (the stream route): it selects, loads and drafts like this one, and
 * must leave the same record, or "which pieces were written under a recipe"
 * would quietly mean "the ones not written in the main way".
 */
export async function recordStages(scope: ProjectScope, itemId: string, stages: StageRecord[], recipe: string | null): Promise<void> {
  await withTenantSession(scope, async (c) => {
    await c.query(`UPDATE content_items SET recipe = $2, pipeline = $3::jsonb WHERE id = $1`, [
      itemId,
      recipe,
      JSON.stringify(stages),
    ]);
  });
}
