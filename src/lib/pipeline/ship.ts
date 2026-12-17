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
import { checkText } from "@/lib/data/check";
import { updateContent } from "@/lib/data/content";
import type { StageRecord } from "./stages";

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
      await c.query<{ hook: string | null; body: string | null; cta: string | null; channel: string; topic: string | null; pillar_id: string | null; pipeline: StageRecord[] | null }>(
        `SELECT hook, body, cta, channel, topic, pillar_id, pipeline FROM content_items WHERE id = $1 AND project_id = $2`,
        [itemId, scope.projectId],
      )
    ).rows[0],
  );
  if (!piece) return { shipped: false, claims: [], why: "That piece is not in this project." };

  const text = [piece.hook, piece.body, piece.cta].filter(Boolean).join("\n\n");
  // copyCheck off: this is their own approved copy by now, and the copy check
  // is for a fresh draft against their corpus.
  const found = await checkText(scope, text, piece.channel, { topic: piece.topic });
  const claims = found.issues
    .filter((i) => i.code === "unsupported_claim")
    .map((i) => ({ excerpt: i.excerpt ?? "", message: i.message }));

  if (claims.length) {
    await append(scope, itemId, piece.pipeline, {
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
  await append(scope, itemId, piece.pipeline, { stage: "ship", note });
  return { shipped: true, note };
}

/** The ship stage joins the record rather than replacing it; a held piece keeps its history. */
async function append(scope: ProjectScope, itemId: string, existing: StageRecord[] | null, stage: StageRecord): Promise<void> {
  const stages = [...(existing ?? []).filter((s) => s.stage !== "ship"), stage];
  await withTenantSession(scope, async (c) => {
    await c.query(`UPDATE content_items SET pipeline = $2::jsonb WHERE id = $1 AND project_id = $3`, [
      itemId,
      JSON.stringify(stages),
      scope.projectId,
    ]);
  });
}
