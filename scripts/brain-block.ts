/** npm run brain:block -- <tenantId> [format] — the context block a run actually gets. */
import "dotenv/config";
import { loadBrandContext } from "@/lib/context/context-loader";

async function main(): Promise<void> {
  const [tenantId, format = "linkedin_post"] = process.argv.slice(2);
  const scope = { tenantId, userId: null, isPlatformAdmin: true };
  const withBrain = await loadBrandContext(scope, "en", "linkedin", "write", { brain: { format } });
  const without = await loadBrandContext(scope, "en", "linkedin", "write");
  console.log(`version ${withBrain.version}`);
  console.log(`without the method: ${without.serialized.length} chars`);
  console.log(`with it:            ${withBrain.serialized.length} chars`);
  const i = withBrain.serialized.indexOf("## HOW THIS IS MADE");
  console.log(`\nthe method section starts at ${i}, before VOICE at ${withBrain.serialized.indexOf("## VOICE")}\n`);
  console.log(withBrain.serialized.slice(i, i + 700));
  console.log("\nwarnings:", withBrain.warnings.filter((w) => w.startsWith("Method")));
  process.exit(0);
}
void main().catch((e) => { console.error(e); process.exit(1); });
