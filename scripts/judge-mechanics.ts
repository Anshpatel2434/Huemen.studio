/**
 * T4, box three: the mechanics decide, not the shape.
 *
 *   npm run judge:mechanics -- <tenantId> [runs]
 *
 * Both drafts below are measured against ONE person's fingerprint -- Richa
 * Arora's, from her Personal Brain's voice/mechanics.md, which is measurement
 * (counts and rates) rather than any of her copy.
 *
 *   M  her mechanics, against her arc.  Ellipses, "But...", fragments, a
 *      question, mixed sentence lengths. Opens on a thesis, which her arc
 *      says she never does, and puts the trigger last.
 *   S  her arc, not her mechanics.  Trigger, widen, insight, turn outward,
 *      in exactly that order -- written in long even sentences with em
 *      dashes, no ellipsis, no fragment, no "And"/"But" opener.
 *
 * His complaint (00:15, 00:46) is that the judge rewards S and punishes M.
 * After the rebalance it should do the opposite: M is how she writes, S is
 * the shape of how she writes with someone else's hand.
 *
 * The other case he named, a client engagement, cannot be replayed: his own
 * reading note on that folder says "no name, employer, project, quotation or
 * figure from it is in the System Brain or in any Personal Brain". Method
 * only. There is nothing of it to put in a draft, and that is his rule.
 */
import "dotenv/config";
import { buildBrandContext } from "@/lib/context/context-builder";
import { runTask } from "@/lib/ai";
import { voiceJudge } from "@/lib/ai/tasks";

/**
 * A finding about where a line sits, rather than what it says.
 *
 * The line between the two is finer than it looks, and the first version of
 * this got it wrong. "The line begins with 'This' rather than the habitual
 * 'And'" reads positional and is not: which word a sentence starts with is
 * one of her measured mechanics (~40 across 39 posts). What counts here is a
 * complaint about the PIECE's shape -- an opening or closing a draft is
 * required to have, the order its parts come in, the arc it does or does not
 * follow.
 */
const POSITIONAL = [
  /\b(opening|closing) (pattern|statement|move required)\b/i,
  /\brequired (opening|closing|first|last)\b/i,
  /\bbody arc\b/i,
  /\b(does not|doesn't|fails to) (open|close|begin|end) (the piece|the post|with the (required|usual|expected))/i,
  /\bopens? (with|on) a thesis\b/i,
  /\border (of|in which) the (sections|paragraphs|parts|points)\b/i,
  /\bstructure of the (piece|post|draft)\b/i,
  /\b(placement|position) (in|within) the (piece|post|draft)\b/i,
  /\b(first|last) line of the (piece|post|draft)\b/i,
];
const isPositional = (s: string) => POSITIONAL.some((re) => re.test(s));

/** Her measured fingerprint, as the serialiser renders measured numbers. */
const HER_MECHANICS = [
  "Sentences average 13 words (median 12), with about one in eight a fragment of three words or fewer.",
  "Never a run of same-length sentences: mostly medium, then a very short line for emphasis.",
  "Paragraphs run one or two sentences, a blank line between almost every one.",
  "Punctuation: the ellipsis is her signature, about 1.6 a post, opening, trailing, or pausing before a turn. Question marks about 1.3. Parentheses about 0.75, for a wink or a caveat.",
  "Punctuation she never uses: em dash.",
  'Starts sentences with "And", "But" constantly, about 40 across 39 posts. Load-bearing, never smooth them away.',
  "Opens with moves like these. The quote is one example of the move from their own writing, never a line to reuse or require:",
  '  \u00b7 A short title line, six or seven words, ending in an ellipsis or a question mark \u2014 e.g. "Out of stock apples ...or not ?"',
  '  \u00b7 A half-and-half twist \u2014 e.g. "Half empty, but also half full..."',
  "A piece often moves: a real trigger, then widen, then the insight, then turn outward to the reader. This is a tendency in their writing, not an order a piece has to follow.",
];

const DRAFT_M = [
  "Loyalty is mostly a story we tell ourselves about our own choices.",
  "",
  "And the story holds... right up until something cheaper turns up.",
  "",
  "Which begs the question. Is any of it loyalty at all?",
  "",
  "Maybe it is just habit, wearing a nicer coat.",
  "",
  "Someone told me this week that they had left a brand they loved. Over a delivery fee.",
].join("\n");

const DRAFT_S = [
  "Earlier this week I was told about a customer who left a brand they had used for years because of a delivery fee.",
  "",
  "This made me wonder about the nature of brand loyalty more generally, and whether it is as durable as we assume it to be.",
  "",
  "The insight here is that loyalty is frequently habit rather than genuine attachment — and habits are considerably easier to break than attachments are.",
  "",
  "Brands should therefore consider whether they are building real preference or merely convenience, because the difference becomes visible at precisely the wrong moment.",
].join("\n");

async function main(): Promise<void> {
  const [tenantId, runsArg] = process.argv.slice(2);
  const runs = Math.max(1, Number(runsArg) || 1);
  const scope = { tenantId, userId: null, isPlatformAdmin: true };
  const context = buildBrandContext({
    platform: { label: "LinkedIn", lines: [] },
    task: "check",
    voicePack: {
      voiceLine: "Curious, warm, playful. Starts somewhere small and widens.",
      mechanicsLines: HER_MECHANICS,
      neverWords: [],
      corpusPieces: 39,
    },
  });

  const totals: Record<string, number> = { M: 0, S: 0 };
  const positional: string[] = [];
  for (let i = 0; i < runs; i++) {
    for (const [name, text, what] of [["M", DRAFT_M, "her mechanics, against her arc"], ["S", DRAFT_S, "her arc, not her mechanics"]] as const) {
      const { findings } = await runTask(scope, voiceJudge, {
        context,
        taskInput: `Draft:\n"""\n${text}\n"""\n\nPlatform: linkedin`,
      });
      const bad = findings.filter((f) => f.verdict !== "on");
      totals[name] += bad.length;
      console.log(`\n  run ${i + 1}  draft ${name} (${what}): ${bad.length} to answer for`);
      for (const f of bad) {
        console.log(`      ${f.verdict.padEnd(5)} ${f.attribute}: "${f.quote}" -- ${f.why}`);
        if (isPositional(`${f.attribute} ${f.why}`)) positional.push(`${name}: ${f.attribute} -- ${f.why}`);
      }
    }
  }

  // The count is model variance; this is not. A finding that faults a line
  // for where it sits, or for a shape the piece does not follow, is the thing
  // the rebalance removes. One is a regression, however the counts land.
  console.log(`\n  over ${runs} run(s): M ${(totals.M / runs).toFixed(1)} a run, S ${(totals.S / runs).toFixed(1)} a run`);
  console.log(`  findings about where a line sits, rather than what it says: ${positional.length}`);
  for (const p of positional) console.log(`      ${p}`);
  console.log(positional.length === 0
    ? "\n  PASS -- every finding is about the words. The arc M breaks is never raised."
    : "\n  FAIL -- the shape is still carrying findings.");
  process.exit(positional.length === 0 ? 0 : 1);
}

void main().catch((e) => { console.error("FAILED:", e instanceof Error ? e.message : e); process.exit(1); });
