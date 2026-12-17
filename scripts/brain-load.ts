/**
 * npm run brain:load -- <task> [format] [recipe]
 *
 * What the brain hands over for one run, and what it says is missing. For
 * looking at the real load against the real files, which a unit test cannot
 * do because his brain is not in this repository.
 */
import "dotenv/config";
import { loadBrain } from "@/lib/brain/load";
import type { BrainTask } from "@/lib/brain/select";

const ADMIN = { tenantId: null, userId: null, isPlatformAdmin: true };

async function main(): Promise<void> {
  const [task = "write", format, recipe] = process.argv.slice(2);
  const out = await loadBrain(ADMIN, { task: task as BrainTask, format, recipe });
  console.log(`\ntask: ${task}${format ? `  format: ${format}` : ""}${recipe ? `  recipe: ${recipe}` : ""}`);
  console.log(`${out.files.length} files, ${out.files.reduce((n, f) => n + f.body.length, 0)} characters\n`);
  for (const f of out.files) console.log(`  ${f.kind.padEnd(12)} ${f.path.padEnd(46)} ${f.why}`);
  if (out.trimmed.length) console.log(`\nnot carried (${out.trimmed.length}): ${out.trimmed.join(", ")}`);
  if (out.gaps.length) {
    console.log("\ngaps:");
    for (const g of out.gaps) console.log(`  ${g.what}: ${g.lacks}`);
  }
  process.exit(0);
}
void main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
