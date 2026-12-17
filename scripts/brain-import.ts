/**
 * npm run brain:import -- "<folder>" [--tenant <id>] [--include-working] [--no-prune] [--dry]
 *
 * Reads a brain folder into the database. Run it again whenever the files
 * change; it reconciles rather than piling up.
 *
 * It prints what it skipped and why. A file with no label block is a working
 * note, and a brain file that has simply lost its labels looks exactly the
 * same from here -- so the list is the point, not noise to scroll past.
 */
import "dotenv/config";
import { withTenantSession } from "@/db/session";
import { importBrain } from "@/lib/brain/import";

const ADMIN = { tenantId: null, userId: null, isPlatformAdmin: true };

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const flags = argv.filter((a) => a.startsWith("--"));
  const positional = argv.filter((a) => !a.startsWith("--"));
  const root = positional[0];
  if (!root) {
    console.error('Usage: npm run brain:import -- "<folder>" [--tenant <id>] [--include-working] [--no-prune] [--dry]');
    process.exit(1);
  }
  const tenantAt = argv.indexOf("--tenant");
  const tenantId = tenantAt >= 0 ? argv[tenantAt + 1] : null;
  const dry = flags.includes("--dry");

  const report = await withTenantSession(ADMIN, async (c) => {
    const r = await importBrain(c, root, {
      tenantId,
      includeWorking: flags.includes("--include-working"),
      prune: !flags.includes("--no-prune"),
    });
    // A dry run still does the work, then throws it away: the only honest way
    // to say what an import would do is to do it and roll back.
    if (dry) throw { rolledBack: r };
    return r;
  }).catch((e: unknown) => {
    if (e && typeof e === "object" && "rolledBack" in e) return (e as { rolledBack: Awaited<ReturnType<typeof importBrain>> }).rolledBack;
    throw e;
  });

  const n = (state: string) => report.imported.filter((i) => i.state === state).length;
  console.log(`\n${dry ? "would import" : "imported"} ${report.imported.length} files -- ${n("new")} new, ${n("changed")} changed, ${n("same")} unchanged`);
  console.log("  by kind: ", Object.entries(report.byKind).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", "));
  console.log("  by shelf:", Object.entries(report.byShelf).sort().map(([k, n]) => `${k} ${n}`).join(", "));

  // Anything skipped for a reason other than "it is a working shelf" is a file
  // somebody meant to be a brain file, so it is listed one per line.
  const notes = report.skipped.filter((s) => s.why === "working shelf");
  const odd = report.skipped.filter((s) => s.why !== "working shelf");
  if (notes.length) console.log(`\nskipped ${notes.length} working notes (00-planning)`);
  if (odd.length) {
    console.log(`\n${odd.length} files have no label block -- they will never reach generation:`);
    for (const s of odd) console.log(`  ${s.path}  (${s.why})`);
  }
  if (report.removed.length) {
    console.log(`\nremoved ${report.removed.length} no longer in the folder:`);
    for (const p of report.removed) console.log(`  ${p}`);
  }
  process.exit(0);
}

void main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
