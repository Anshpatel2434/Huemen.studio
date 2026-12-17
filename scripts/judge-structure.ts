/**
 * T4, box one: does the judge score the structure or the mechanics?
 *
 *   npm run judge:structure -- <tenantId> [runs]
 *
 * Two drafts, the SAME sentences in both -- same words, same rhythm, same
 * openers, same do- and never-words, so the mechanics are identical by
 * construction. Only the arrangement differs: B puts the ask and the price at
 * the top and the story under it. If the judge is reading mechanics, the two
 * come back alike. If it is reading structure, B is punished for being
 * rearranged, which is the complaint (00:15, 00:46).
 */
import "dotenv/config";
import { judgeText } from "@/lib/data/check";
import type { LineFinding } from "@/lib/ai/tasks";

/** The sentences. Identical in both drafts; only their order changes. */
const STORY = [
  "A client asked me last week why their launch post got no replies.",
  "They had written it the night before, straight after a long day.",
  "The post said everything about the product and nothing about the reader.",
  "We rewrote the opening line together and it went out again on Tuesday.",
];
const ASK = [
  "If your posts are getting read and not answered, the opening line is usually why.",
  "I run a two-week voice sprint for founders who want that fixed.",
];

const A = [...STORY, ...ASK].join("\n");
// Same sentences. The ask first, the story under it.
const B = [...ASK, ...STORY].join("\n");

function summarise(fs: LineFinding[]): { off: number; drift: number; on: number; lines: string[] } {
  const count = (v: string) => fs.filter((f) => f.verdict === v).length;
  return {
    off: count("off"),
    drift: count("drift"),
    on: count("on"),
    lines: fs.filter((f) => f.verdict !== "on").map((f) => `      ${f.verdict.padEnd(5)} ${f.attribute}: "${f.quote}" -- ${f.why}`),
  };
}

async function main(): Promise<void> {
  const [tenantId, runsArg] = process.argv.slice(2);
  const runs = Math.max(1, Number(runsArg) || 1);
  const scope = { tenantId, userId: null, isPlatformAdmin: true };
  const totals: Record<string, { off: number; drift: number }> = { A: { off: 0, drift: 0 }, B: { off: 0, drift: 0 } };

  for (let i = 0; i < runs; i++) {
    for (const [name, text] of [["A", A], ["B", B]] as const) {
      const s = summarise(await judgeText(scope, text, "linkedin"));
      totals[name].off += s.off;
      totals[name].drift += s.drift;
      console.log(`\n  run ${i + 1}  draft ${name} (${name === "A" ? "story then ask" : "ask then story"}): ${s.off} off, ${s.drift} drifting, ${s.on} on`);
      for (const l of s.lines) console.log(l);
    }
  }

  console.log(`\n  over ${runs} run(s), same sentences both times:`);
  for (const name of ["A", "B"]) console.log(`    ${name}: ${totals[name].off} off, ${totals[name].drift} drifting`);
  const gap = Math.abs(totals.A.off + totals.A.drift - (totals.B.off + totals.B.drift));
  console.log(`\n  difference: ${gap} finding(s). The mechanics are identical, so anything here is the arrangement.`);
  process.exit(0);
}

void main().catch((e) => { console.error("FAILED:", e instanceof Error ? e.message : e); process.exit(1); });
