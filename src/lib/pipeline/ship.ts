/**
 * The last stage: hand it over.
 *
 * "...then judge whether everything is written correctly from the facts, and
 * then ship." The order is the requirement. Before this, a piece could be
 * approved without anything ever checking it; the Check button existed and
 * pressing it was optional. Optional is not what he described.
 *
 * What gates a ship is the facts, not the voice. A piece that drifts from
 * their voice is a piece they may still choose to publish, and that is their
 * call. A piece that states something the brand context cannot support is a
 * claim published under their name that they cannot stand behind -- the thing
 * `no-fabrication.md` is written to stop. So voice findings are shown and
 * facts findings refuse.
 *
 * Server-only.
 */
import "server-only";
import { withTenantSession } from "@/db/session";
import type { ProjectScope } from "@/lib/data/projects";
import { uniqueGaps } from "@/lib/brand/gaps";
import { checkText } from "@/lib/data/check";
import { updateContent } from "@/lib/data/content";
import { writeLesson } from "@/lib/brain/lessons";
import type { StageRecord } from "./stages";
import { putStage } from "./record";

export interface ShipRefusal {
  shipped: false;
  /** What it says that nothing on file supports, in the piece's own words. */
  claims: { excerpt: string; message: string }[];
  why: string;
}
export interface Shipped {
  shipped: true;
  note: string;
}
export type ShipResult = Shipped | ShipRefusal;

/**
 * Ship a piece, if the facts allow.
 *
 * The check is code, not a model call (lib/voice/facts): it compares what the
 * piece asserts against the grounding the brand context carries. So this gate
 * costs nothing and cannot be flaky, which matters for something standing
 * between a draft and the person's name on it.
 */
export async function shipPiece(scope: ProjectScope, itemId: string): Promise<ShipResult> {
  const piece = await withTenantSession(scope, async (c) =>
    (
      await c.query<{ hook: string | null; body: string | null; cta: string | null; channel: string; topic: string | null; pillar_id: string | null; recipe: string | null; pipeline: StageRecord[] | null }>(
        `SELECT hook, body, cta, channel, topic, pillar_id, recipe, pipeline FROM content_items WHERE id = $1 AND project_id = $2`,
        [itemId, scope.projectId],
      )
    ).rows[0],
  );
  if (!piece) return { shipped: false, claims: [], why: "That piece is not in this project." };

  const text = [piece.hook, piece.body, piece.cta].filter(Boolean).join("\n\n");

  // A gap holds the yes (T11). His no-fabrication.md: a placeholder "survives
  // into the final piece, and a piece with one in it is marked as not ready to
  // publish"; his when-a-fact-is-missing.md: "A draft handed over with a gap
  // still showing is a correct draft."
  //
  // So this never strips the marker and never touches the draft. It stops
  // here, at the one door to approved, which is also where his
  // nothing-leaves-without-a-yes rule puts the decision. Checked BEFORE the
  // claims pass because a gap is a known, named hole: there is nothing to
  // learn from running a fact check over a line that is admittedly unfinished.
  const gaps = uniqueGaps(text);
  if (gaps.length) {
    const held = gaps.map((g) => ({
      excerpt: g.marker,
      message: g.kind === "confirm" ? `Permission needed: ${g.need}` : `Still needed: ${g.need}`,
    }));
    await putStage(scope, itemId, piece.pipeline, {
      stage: "ship",
      note: `Held: ${gaps.length} gap${gaps.length > 1 ? "s" : ""} still open.`,
      stopped: true,
      claims: held,
    });
    return {
      shipped: false,
      claims: held,
      why:
        gaps.length === 1
          ? "This still has one thing to fill in. It was left showing on purpose, rather than covered with something invented. Fill it in, or take the line out."
          : `This still has ${gaps.length} things to fill in. They were left showing on purpose, rather than covered with something invented. Fill them in, or take those lines out.`,
    };
  }
  // copyCheck off: this is their own approved copy by now, and the copy check
  // is for a fresh draft against their corpus.
  const found = await checkText(scope, text, piece.channel, { topic: piece.topic });
  const claims = found.issues
    .filter((i) => i.code === "unsupported_claim")
    .map((i) => ({ excerpt: i.excerpt ?? "", message: i.message }));

  if (claims.length) {
    await putStage(scope, itemId, piece.pipeline, {
      stage: "ship",
      note: `Held: ${claims.length} claim${claims.length > 1 ? "s" : ""} nothing on file supports.`,
      stopped: true,
      claims,
    });
    return {
      shipped: false,
      claims,
      why:
        claims.length === 1
          ? "This says something the brand foundation cannot back up. Add it to the foundation or take it out of the piece."
          : `This says ${claims.length} things the brand foundation cannot back up. Add them to the foundation or take them out of the piece.`,
    };
  }

  await updateContent(scope, itemId, {
    hook: piece.hook ?? "",
    body: piece.body ?? "",
    cta: piece.cta ?? "",
    pillarId: piece.pillar_id,
    status: "approved",
  });
  const note = "Shipped. The facts check passed.";
  await putStage(scope, itemId, piece.pipeline, { stage: "ship", note });
  // Log to Lessons (the pipeline's last step): what this job showed, kept for
  // the workspace so the next write carries it. Never blocks the ship -- the
  // piece is already approved; a lesson that fails to write is logged, not raised.
  try {
    await writeLesson(scope, { itemId, channel: piece.channel, recipe: piece.recipe, topic: piece.topic });
  } catch (e) {
    console.error("lesson not written", e);
  }
  return { shipped: true, note };
}

/** The ship stage joins the record rather than replacing it; a held piece keeps its history. */

