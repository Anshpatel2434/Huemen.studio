/**
 * Putting one stage on a piece's record.
 *
 * Shared because two stages now write to it (judge, ship) and a third reads
 * it. The order is the pipeline's own (STAGES), not the order the writes
 * happened in: a judge run after a hold would otherwise sit below the ship
 * stage and read as though it came after shipping.
 *
 * Server-only.
 */
import "server-only";
import { withTenantSession } from "@/db/session";
import type { ProjectScope } from "@/lib/data/projects";
import { STAGES, type StageRecord } from "./stages";

/** Replace the record for this stage, keep the rest, and keep them in order. */
export async function putStage(scope: ProjectScope, itemId: string, existing: StageRecord[] | null, stage: StageRecord): Promise<void> {
  const kept = (existing ?? []).filter((s) => s.stage !== stage.stage);
  const stages = [...kept, stage].sort((a, b) => STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage));
  await withTenantSession(scope, async (c) => {
    await c.query(`UPDATE content_items SET pipeline = $2::jsonb WHERE id = $1 AND project_id = $3`, [
      itemId,
      JSON.stringify(stages),
      scope.projectId,
    ]);
  });
}
