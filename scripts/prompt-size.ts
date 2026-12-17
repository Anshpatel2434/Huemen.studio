/** npm run prompt:size -- <tenantId> <format> — how big the prompt for one draft is. */
import "dotenv/config";
import { assemblePrompt } from "@/lib/ai/prompt";
import { loadBrandContext } from "@/lib/context/context-loader";
import { formatByKey } from "@/lib/content/formats";
import { templateDefault } from "@/lib/ai/template-defaults";

async function main(): Promise<void> {
  const [tenantId, format = "linkedin_post", recipe] = process.argv.slice(2);
  const fmt = formatByKey(format);
  const ctx = await loadBrandContext({ tenantId, userId: null, isPlatformAdmin: true }, "en", fmt.platform, "write", { brain: { format: fmt.key, recipe } });
  const tpl = templateDefault(fmt.templateKey) ?? "";
  const { system, user } = assemblePrompt(tpl, ctx, "Topic: a one-page brief for the team", { templateKey: fmt.templateKey, variants: 1 });
  const chars = system.length + user.length;
  console.log(`${format}: system ${system.length} + user ${user.length} = ${chars} chars ≈ ${Math.round(chars / 4)} tokens`);
  console.log(`  of which brand context: ${ctx.serialized.length} chars`);
  process.exit(0);
}
void main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
