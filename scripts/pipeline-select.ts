/** npm run pipeline:select -- <tenantId> <format> [topic] — which recipe, and why. */
import "dotenv/config";
import { adminPool, appPool } from "@/db/pool";
import { selectRecipe, recipeCandidates } from "@/lib/pipeline/select";

async function main(): Promise<void> {
  const [tenantId, format = "linkedin_post", ...rest] = process.argv.slice(2);
  const scope = { tenantId, userId: null, isPlatformAdmin: true };
  const topic = rest.join(" ") || null;
  const cands = await recipeCandidates(scope, format);
  console.log(`\n${format}${topic ? `  topic: ${topic}` : ""}`);
  console.log(`candidates: ${cands.map((c) => c.path.replace("08-playbooks/", "")).join(", ")}`);
  const out = await selectRecipe(scope, { format, topic });
  console.log(`chose: ${out.recipe ?? "(none)"}\nwhy:   ${out.why}`);
  // Closing the pools rather than calling process.exit: exiting on top of open
  // handles trips a libuv assertion on Windows, which printed a crash after a
  // run that had already succeeded.
  await Promise.all([appPool().end(), adminPool().end()]);
}
void main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
