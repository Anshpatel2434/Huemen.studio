/** npm run pipeline:ship -- <tenantId> <projectId> <itemId> — try to ship; see what the gate says. */
import "dotenv/config";
import { shipPiece } from "@/lib/pipeline/ship";

async function main(): Promise<void> {
  const [tenantId, projectId, itemId] = process.argv.slice(2);
  const r = await shipPiece({ tenantId, projectId, userId: null, isPlatformAdmin: true }, itemId);
  if (r.shipped) console.log(`\nSHIPPED — ${r.note}`);
  else {
    console.log(`\nHELD — ${r.why}`);
    for (const c of r.claims) console.log(`  · "${c.excerpt}" — ${c.message}`);
  }
  process.exit(0);
}
void main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
