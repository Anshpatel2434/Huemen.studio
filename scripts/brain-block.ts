/**
 * npm run brain:block -- <tenantId> [format] [section] — the context block a run actually gets.
 *
 * Prints whole sections. It used to print a fixed 700-character window from
 * "## HOW THIS IS MADE", which cut the next section's first card mid-word and
 * read like the block had lost it (2026-12-18). A diagnostic that truncates
 * silently is worse than none: the manual check sheet sends people here to
 * confirm an item reached the prompt, and they cannot confirm what it will not
 * show them. Pass a section name to see only that one, or `all` for the lot.
 */
import "dotenv/config";
import { loadBrandContext } from "@/lib/context/context-loader";

/** The block's sections, in the order they appear, with where each one ends. */
function sections(block: string): { heading: string; text: string }[] {
  const out: { heading: string; text: string }[] = [];
  const marks = [...block.matchAll(/^## .+$/gm)];
  for (let n = 0; n < marks.length; n++) {
    const start = marks[n].index!;
    const end = n + 1 < marks.length ? marks[n + 1].index! : block.length;
    out.push({ heading: marks[n][0].replace(/^##\s*/, ""), text: block.slice(start, end).trimEnd() });
  }
  return out;
}

async function main(): Promise<void> {
  const [tenantId, format = "linkedin_post", only] = process.argv.slice(2);
  const scope = { tenantId, userId: null, isPlatformAdmin: true };
  const withBrain = await loadBrandContext(scope, "en", "linkedin", "write", { brain: { format } });
  const without = await loadBrandContext(scope, "en", "linkedin", "write");

  console.log(`version ${withBrain.version}`);
  console.log(`without the method: ${without.serialized.length} chars`);
  console.log(`with it:            ${withBrain.serialized.length} chars`);

  const all = sections(withBrain.serialized);
  console.log(`\n${all.length} sections, in order:`);
  for (const s of all) console.log(`  ${s.heading} (${s.text.length} chars)`);

  const wanted =
    only === "all" ? all
    : only ? all.filter((s) => s.heading.toLowerCase().includes(only.toLowerCase()))
    : all.filter((s) => ["HOW THIS IS MADE", "WHAT THEY KNOW"].some((h) => s.heading.includes(h)));

  if (only && !wanted.length) console.log(`\nNo section matches "${only}". The names above are what there is.`);
  for (const s of wanted) console.log(`\n${"=".repeat(60)}\n${s.text}`);

  console.log("\nwarnings:", withBrain.warnings.filter((w) => w.startsWith("Method")));
  process.exit(0);
}
void main().catch((e) => { console.error(e); process.exit(1); });
