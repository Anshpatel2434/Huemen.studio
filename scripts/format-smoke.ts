/** npm run format:smoke -- <tenantId> <projectId> <format> <topic…> — draft one and print it. */
import "dotenv/config";
import { writePiece } from "@/lib/pipeline/run";
import { withTenantSession } from "@/db/session";

async function main(): Promise<void> {
  const [tenantId, projectId, format, ...rest] = process.argv.slice(2);
  const scope = { tenantId, projectId, userId: null, isPlatformAdmin: true };
  const run = await writePiece(scope, { format, topic: rest.join(" ") });
  console.log(`\n=== ${format} ===`);
  for (const s of run.stages) console.log(`  ${s.stage.padEnd(7)} ${s.stopped ? "STOPPED " : ""}${s.note}`);
  if (!run.itemId) { process.exit(1); }
  const p = await withTenantSession(scope, async (c) =>
    (await c.query<{ hook: string; body: string; cta: string }>(`SELECT hook, body, cta FROM content_items WHERE id=$1`, [run.itemId])).rows[0]);
  console.log(`\n--- TITLE ---\n${p.hook}\n\n--- BODY ---\n${p.body}\n\n--- NEXT ---\n${p.cta}`);
  process.exit(0);
}
void main().catch((e) => { console.error("FAILED:", e instanceof Error ? e.message : e); process.exit(1); });
