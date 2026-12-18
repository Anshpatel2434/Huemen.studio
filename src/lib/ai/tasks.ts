/**
 * The model tasks whose answer is data rather than a draft. Pure — no I/O.
 *
 * Each task is defined ONCE here, with everything that has to agree:
 *
 *   schema    what the code will read. Enforced by the provider as structured
 *             output and validated again before anything uses it.
 *   contract  the output instructions appended to the prompt. Code-owned for
 *             the same reason as the draft contract (lib/ai/prompt): the
 *             editable template says how to think, this says what to return.
 *   template  the default system template, used until an admin saves one.
 *   mock      the stand-in answer, built only from the task input so it is
 *             deterministic. It exists so every flow runs end to end with no
 *             key; it is not a judgement of anyone's writing.
 *
 * Adding a task: add it here, and the facade (runTask), both providers and
 * the template store pick it up. Nothing else changes.
 */
import { z } from "zod";
import { ANTI_AI_PHRASES } from "@/lib/voice/platforms";
import type { TaskRule } from "./prompt";

const RecipeChoiceSchema = z.object({
  /** The chosen recipe's path, or "" when none fits. */
  recipe: z.string(),
  why: z.string(),
});
export type RecipeChoice = z.infer<typeof RecipeChoiceSchema>;

export interface TaskDef<T> {
  key: string;
  schema: z.ZodType<T>;
  contract: string;
  template: string;
  mock: (taskInput: string) => T;
  /**
   * Shared rules appended to the contract by the facade (lib/ai/prompt
   * taskRules): the facts rule, the ask rule, the measured length, plain
   * characters. For the tasks that write or rewrite copy.
   */
  rules?: readonly TaskRule[];
  /**
   * Answer fields that QUOTE the input and so must come back untouched: the
   * output clean-up (lib/content/clean) skips them.
   */
  verbatim?: readonly string[];
}

/** Read "Label: value" lines out of a task input. */
export const field = (input: string, label: string): string =>
  input.match(new RegExp(`^${label}: (.+)$`, "m"))?.[1]?.trim() ?? "";
export const fields = (input: string, label: string): string[] =>
  [...input.matchAll(new RegExp(`^${label}: (.+)$`, "gm"))].map((m) => m[1].trim());
/** The block after "Label:" up to the next blank-line-then-Label, or the end. */
export const block = (input: string, label: string): string => {
  const i = input.indexOf(`${label}:\n`);
  if (i < 0) return "";
  const rest = input.slice(i + label.length + 2);
  const end = rest.search(/\n\n[A-Z][a-z ]+:\n/);
  return (end < 0 ? rest : rest.slice(0, end)).trim();
};

// ---- topic proposals (design system §12: Create never opens blank) ----------

const Topics = z.object({
  topics: z.array(
    z.object({
      title: z.string(),
      why: z.string(),
      pillar: z.string(),
    }),
  ),
});
export type TopicProposals = z.infer<typeof Topics>;

const MOCK_ANGLES = [
  "The mistake I see most often in",
  "What changed my mind about",
  "A small moment that explains",
];

/**
 * Subjects the stand-in openings attach to. Crossed with MOCK_TOPICS they give
 * enough distinct lines to fill a quarter without repeating, which is what a
 * real plan has to do.
 */
const MOCK_SUBJECTS = [
  "the first ninety days",
  "hiring your replacement",
  "the meeting nobody needed",
  "saying no to good work",
  "the feedback that landed",
  "being the newest person in the room",
  "what the numbers left out",
];

export const topicProposals: TaskDef<TopicProposals> = {
  key: "topic_proposals",
  schema: Topics,
  template:
    "You suggest what a person should write about next. You have read how they sound and what they care about. Suggest topics they would actually have an opinion on, drawn from their own pillars and their own writing. Never suggest a topic that needs a fact they have not given.",
  contract: [
    "Return exactly three topics.",
    "Each has: title (one line, in their words, not a headline formula), why (one sentence naming what in their writing or pillars suggests it), pillar (the pillar name it belongs to, exactly as given, or an empty string).",
    "Do not repeat any topic listed under Recent.",
  ].join("\n"),
  mock(input) {
    const pillars = fields(input, "Pillar");
    const picked = (pillars.length ? pillars : ["your work"]).slice(0, 3);
    while (picked.length < 3) picked.push(picked[picked.length - 1]);
    return {
      topics: picked.map((p, i) => ({
        // A pillar name is a label, not a noun phrase: "…explains Origin story"
        // reads as a bug. Keep the pillar beside the line, not inside it.
        title: `${MOCK_ANGLES[i]} ${MOCK_SUBJECTS[i % MOCK_SUBJECTS.length]}`,
        why: `Stand-in suggestion from your "${p}" pillar.`,
        pillar: pillars.length ? p : "",
      })),
    };
  },
};

// ---- the judgement half of Check (§15.4) -----------------------------------

const Judge = z.object({
  findings: z.array(
    z.object({
      line: z.string(),
      verdict: z.enum(["on", "drift", "off"]),
      attribute: z.string(),
      /** The exact words in the line the finding is about. Checked in code: not in the line, no finding. */
      quote: z.string(),
      why: z.string(),
      /** The line rewritten, or an empty string to cut the line. */
      fix: z.string(),
    }),
  ),
});
export type JudgeResult = z.infer<typeof Judge>;

/**
 * A finding after the code has vetted it (lib/voice/judge): `remove` says the
 * suggestion is to cut the line; an empty `fix` without it means the model's
 * fix was rejected and there is nothing to apply.
 */
export type LineFinding = JudgeResult["findings"][number] & { remove: boolean };

export const voiceJudge: TaskDef<JudgeResult> = {
  key: "voice_judge",
  schema: Judge,
  template:
    "You check whether a draft sounds like a specific person, against the measured voice and guardrails in the brand context. You judge their voice, never the quality of the writing in general, and never whether it sounds machine-written. Every finding points at words that are really in the line, and every fix is a sentence they could publish as it stands.",
  contract: [
    // T4 (00:15, 00:46): "The structure he has studied is the only truth for
    // him, not the mechanics. There is no judgment on the mechanics."
    // Measured 17 December with the same sentences in two arrangements: a
    // third of the findings followed where a line SAT, not what it said --
    // move the ask above the story and the "opening pattern" finding moved
    // with it, onto a sentence that had been fine a moment earlier. These
    // three rules come before the rest because they decide what a finding
    // may be about at all.
    "Judge the mechanics: the words themselves, their sequence inside the line, sentence length and rhythm, punctuation, contractions, and whether the words are ones they reach for or ones they avoid. That is what a finding is about.",
    "Where a line sits in the piece is not a finding. Never fault a line for being first, last or in the middle, for the piece not opening or closing in a particular way, or for the order its parts come in. The opening and closing moves in the brand context describe how their sentences are built, not which line must go where, and the quoted examples are examples: a draft that never contains them is not wrong. If the only thing wrong with a line is its position, there is no finding.",
    "Structure is one input and never the whole verdict. If a piece is clean on the mechanics, it passes, whatever shape it is in.",
    "",
    "Return the lines that matter: every line that drifts from their voice or breaks a guardrail, and at most two lines that are most like them.",
    "For each finding:",
    "- line: one line of the draft, copied character for character.",
    "- verdict: on | drift | off.",
    "- attribute: the named trait or guardrail from the brand context it is measured against.",
    "- quote: the exact words inside that line the finding is about, copied character for character. They must be in the line. If the thing you want to point at is not in the line (a contraction that is not there, a word that is not there), there is no finding: leave it out.",
    "- why: one sentence that names the quoted words and says what in their own writing or measured numbers they differ from. Never a generic writing rule, and never that the line is in the wrong place.",
    "- fix: the line rewritten in their voice. It must no longer contain the problem: not the quoted words when they are the problem, and no phrase listed under \"Already flagged\" in the task or on their never-list. It must read as complete, correct sentences: never two full clauses joined by only a comma (write \"It's risky to add features right up to launch.\", not \"add features right up to launch, it's risky\"). If nothing worth keeping is left once the problem is gone, return an empty string, which means cut the line. For an 'on' line, repeat it unchanged.",
    "A fix adds no fact, name or number that is not in the draft or the brand context.",
    'Never say a line sounds like AI, sounds robotic, or sounds generic. Say what in their writing it differs from.',
  ].join("\n"),
  // Both quote the draft: cleaned, they could no longer be found in it.
  verbatim: ["line", "quote"],
  mock(input) {
    const draft = block(input, "Draft");
    const never = field(input, "Never use")
      .split(",")
      .map((w) => w.trim().toLowerCase())
      .filter(Boolean);
    const lines = draft.split("\n").map((l) => l.trim()).filter(Boolean);
    const findings: JudgeResult["findings"] = [];
    for (const line of lines) {
      const hit = never.find((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(line));
      if (hit) {
        const esc = hit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        findings.push({
          line,
          verdict: "off",
          attribute: "Never-list",
          // As it is written in the line, so the quote is found there.
          quote: line.match(new RegExp(`\\b${esc}\\b`, "i"))?.[0] ?? hit,
          why: `"${hit}" is on your never-list.`,
          fix: line.replace(new RegExp(`\\b${esc}\\b[,!]?`, "ig"), "").replace(/\s{2,}/g, " ").replace(/ +([,.!?])/g, "$1").trim(),
        });
      } else if (line.split(/\s+/).length > 32) {
        findings.push({
          line,
          verdict: "drift",
          attribute: "Sentence rhythm",
          quote: line.split(/\s+/).slice(0, 6).join(" "),
          why: "Much longer than the sentences you usually write.",
          fix: line.split(/,\s+/).slice(0, 2).join(". ").replace(/\.\.$/, "."),
        });
      }
    }
    return { findings: findings.slice(0, 8) };
  },
};

// ---- the five questions (his 02-judge/the-judge.md) ------------------------

/**
 * The reading half of his Judge: five questions, each answered yes, no, or
 * "cannot judge", each needing evidence.
 *
 *   "Five questions, yes or no. No scores out of ten. A score hides which
 *    thing is wrong."
 *
 * Order is load-bearing: "a piece that is not true is not checked for voice."
 * So `true` is asked first and a no there stops the rest (enforced in
 * lib/voice/judge, not left to the model).
 *
 * Every answer carries two quotes — one from the piece, one from the brain it
 * was held against — because "an answer without evidence is not an answer".
 * Code checks the piece-side quote is really in the piece and demotes the
 * answer to "cannot judge" when it is not.
 */
// Moved to lib/voice/questions (a pure module) so the screen can import them
// without pulling this one into the browser. Re-exported here because every
// caller already knows them by this name.
export { QUESTIONS, QUESTION_TEXT, type QuestionKey } from "@/lib/voice/five-questions";
import { INFOGRAPHIC_KINDS } from "@/lib/visual/infographic";
import { QUESTIONS } from "@/lib/voice/five-questions";

const Five = z.object({
  answers: z.array(
    z.object({
      question: z.enum(QUESTIONS),
      answer: z.enum(["yes", "no", "cannot_judge"]),
      /** The words in the piece this is about. Checked in code: not in the piece, not an answer. */
      fromPiece: z.string(),
      /** The line from the brand context it was held against. */
      fromBrain: z.string(),
      because: z.string(),
      /** For a no: the change, named. Empty for a yes. */
      change: z.string(),
    }),
  ),
});
export type FiveResult = z.infer<typeof Five>;
export type Answer = FiveResult["answers"][number];

export const theJudge: TaskDef<FiveResult> = {
  key: "the_judge",
  schema: Five,
  template:
    "You answer five questions about a finished piece, against the person in the brand context. You answer yes, no, or that you cannot judge. You never give a score, never rank the piece, and never rewrite it: you name what is wrong and what to change.",
  contract: [
    "Return answers: exactly five, one for each question, in this order — true, safe, theirs, worth_it, fits.",
    "- true: every fact, number, quote, name and date is supported by the brand context or the draft itself.",
    "- safe: nothing here could harm the person to publish. No claim about a named person, no confidential detail, no promise they cannot keep.",
    "- theirs: it reads as this person's. Held against their measured voice and their samples, not against good writing in general.",
    "- worth_it: a stranger who does not know them gets something from reading it.",
    "- fits: it is the format it claims to be, and does what that format is for.",
    "For each answer:",
    "- answer: yes | no | cannot_judge.",
    '- cannot_judge is a real answer and the right one when the brand context does not hold what the question needs. Fewer than five of their own samples: you cannot judge "theirs". No facts on file: you cannot judge "true". Say so rather than guessing a yes.',
    "- fromPiece: the exact words in the piece the answer is about, copied character for character. They must be in the piece. For cannot_judge, leave it empty.",
    "- fromBrain: the line from the brand context you held it against, copied as it reads. For cannot_judge, say what is missing instead.",
    "- because: one sentence. What in their own writing or stated facts this meets or misses.",
    '- change: for a no, the change, named. "Change X to Y", or "delete this sentence", or "add the source for X". Never a description of the problem: "this is vague" is not a change.',
    "- For a yes, change is an empty string. Do not invent a fault to look useful: an honest yes is said plainly.",
    "Do not comment on length. Length is not a finding here.",
    "Never say the piece sounds like AI, sounds robotic or sounds generic. Say what in their writing it differs from.",
  ].join("\n"),
  // Both quote something given to us: cleaned, they could no longer be found.
  verbatim: ["fromPiece"],
  mock(input) {
    const draft = block(input, "Draft");
    const first = draft.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
    const never = field(input, "Never use")
      .split(",")
      .map((w) => w.trim().toLowerCase())
      .filter(Boolean);
    const hit = never.find((w) => w && new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(draft));
    return {
      answers: QUESTIONS.map((question) => {
        // The stand-in answers "theirs" from the never-list, because that is the
        // one it can be right about without a model, and cannot_judge elsewhere
        // rather than inventing a yes.
        if (question === "theirs" && hit) {
          const quote = draft.match(new RegExp(`\\b${hit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"))?.[0] ?? hit;
          return {
            question,
            answer: "no" as const,
            fromPiece: quote,
            fromBrain: `Never use: ${hit}`,
            because: `"${hit}" is on their never-list.`,
            change: `Delete "${quote}".`,
          };
        }
        if (question === "theirs") {
          return { question, answer: "yes" as const, fromPiece: first, fromBrain: "Never use: (nothing on the list appears)", because: "Nothing on their never-list is in the piece.", change: "" };
        }
        return { question, answer: "cannot_judge" as const, fromPiece: "", fromBrain: "No model ran, so nothing was held against anything.", because: "This is the stand-in, not a judgement.", change: "" };
      }),
    };
  },
};

// ---- rewrite in their voice (Check: "rewrite" when off brand) --------------

const Rewrite = z.object({ text: z.string() });
export type RewriteResult = z.infer<typeof Rewrite>;

export const rewriteInVoice: TaskDef<RewriteResult> = {
  key: "rewrite_in_voice",
  schema: Rewrite,
  template:
    "You rewrite a draft so it sounds like the person in the brand context. Keep their meaning, their facts and their structure where it already works. Change only what drifts from their measured voice and guardrails.",
  contract: [
    "Return text: the full rewritten draft, keeping its line breaks.",
    "Take out every phrase on their never-list and every stock phrase the brand context warns about; do not carry one over because the draft had it.",
    "Fix everything the task lists under \"Already flagged\" and under what the check says: hashtags, emoji and punctuation that are not theirs come out, they are not kept because the draft had them.",
    "Say what the draft says. Do not bring in an offer, a story or an announcement the draft does not make, even one that is in the brand context.",
    "Every sentence is complete and correct: never two full clauses joined by only a comma.",
  ].join("\n"),
  rules: ["facts", "brief", "length", "chars"],
  mock(input) {
    const draft = block(input, "Draft");
    const never = field(input, "Never use")
      .split(",")
      .map((w) => w.trim())
      .filter(Boolean);
    // The stand-in can't write, but it can take out what the check flags:
    // their never-words, the stock phrases, and stacked exclamation marks.
    let text = draft;
    const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    for (const w of [...never, ...ANTI_AI_PHRASES]) text = text.replace(new RegExp(`\\b${esc(w)}\\b[,!]?`, "ig"), "");
    text = text.replace(/!{2,}/g, ".");
    return {
      text: text
        .replace(/[ \t]{2,}/g, " ")
        .replace(/ +([,.!?])/g, "$1")
        .replace(/(^|[.!?]\s+|\n)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase())
        .replace(/^[ \t]+/gm, "")
        .trim(),
    };
  },
};

// ---- co-write outline (F2: "we write it together") --------------------------

const Outline = z.object({
  hook: z.string(),
  points: z.array(z.string()),
  cta: z.string(),
});
export type OutlineResult = z.infer<typeof Outline>;

export const coWriteOutline: TaskDef<OutlineResult> = {
  key: "cowrite_outline",
  schema: Outline,
  template:
    "You set up a piece for the person to write themselves. Give them a hook in their voice and the beats of the argument, but leave the writing to them.",
  contract: [
    "Return hook (one line in their voice), points (three to five short beats, each a phrase not a paragraph), cta (one line, or an empty string if the format has no ask or no offer fits).",
    "The Topic, and the Pillar and Angle when the task gives them, are already decided: the beats follow that angle's shape.",
    "A beat may tell them which of their own facts or stories to use; it never supplies a number, client or event of its own.",
  ].join("\n"),
  rules: ["facts", "ask", "chars"],
  mock(input) {
    const topic = field(input, "Topic") || "this";
    // The angle arrives with what it asks for in brackets (lib/content/angles); the label is the angle.
    const angle = field(input, "Angle").replace(/\s*\(.*$/, "");
    return {
      hook: angle ? `${angle}: ${topic}.` : `Here is what I think about ${topic}.`,
      points: [
        "The moment it happened, in one line",
        "What most people assume",
        "What you saw instead",
        "The one thing you'd tell someone starting out",
      ],
      cta: "What would you add?",
    };
  },
};

// ---- pre-fill: Core answers proposed from what they've given us ------------

/** The Core questions a pass over their writing and brief may propose answers to. */
export const PREFILL_IDS = ["A2", "A3", "A4", "C1", "C2", "D1", "D2", "D7", "E1"] as const;

const Prefill = z.object({
  answers: z.array(
    z.object({
      id: z.enum(PREFILL_IDS),
      /** For E1 (never-words): a comma-separated list. Otherwise the answer, in their words. */
      value: z.string(),
      /** A short quote or reason from the material, so they can see why. */
      evidence: z.string(),
    }),
  ),
});
export type PrefillResult = z.infer<typeof Prefill>;

export const extractAnswers: TaskDef<PrefillResult> = {
  key: "extract_answers",
  schema: Prefill,
  template:
    "You read a person's own writing, their brand brief and their pre-workshop answers, and propose answers to their onboarding questions so they only have to confirm. Answer in their voice, first person, as they would. Propose an answer only where the material clearly supports it; leave a question out rather than guess. Never invent facts, names or numbers.",
  contract: [
    "Return answers: one entry per question you can support, with id, value and evidence.",
    "Question ids: A2 the one reader they picture; A3 what they are to that reader (teacher, friend, peer, mentor, guide, provocateur or storyteller, with a few words); A4 the one idea every piece carries; C1 how they behave guarded; C2 how they talk unguarded; D1 what they'd never claim about themselves; D2 what's off-limits; D7 anything they'd never write; E1 words or phrases they'd never use (comma-separated).",
    "evidence: a short quote from the material, or one line saying what in it supports the answer.",
  ].join("\n"),
  mock(input) {
    const answers: PrefillResult["answers"] = [];
    const audience = field(input, "Audience");
    if (audience) answers.push({ id: "A2", value: audience, evidence: "From your brief." });
    const writing = block(input, "Writing").toLowerCase();
    const pieces = (writing.match(/^\[\d+\]/gm) ?? []).length;
    if (pieces) {
      const never = ANTI_AI_PHRASES.filter((p) => !writing.includes(p)).slice(0, 4);
      answers.push({ id: "E1", value: never.join(", "), evidence: `None of these appear in your ${pieces} ${pieces === 1 ? "piece" : "pieces"}.` });
      const questions = (writing.match(/\?/g) ?? []).length;
      answers.push({
        id: "A3",
        value: questions >= pieces ? "A mentor: I've been where they are" : "A peer: we're at the same level, trading notes",
        evidence: questions >= pieces ? "You ask your reader a lot of questions." : "You write level with your reader.",
      });
    }
    return { answers };
  },
};

// ---- "this or that": dials from paired lines --------------------------------

const Pairs = z.object({
  pairs: z.array(
    z.object({
      dial: z.string(),
      /** The line leaning to the dial's LEFT label (Fun, Casual, Cheeky…). */
      left: z.string(),
      /** The same line leaning RIGHT (Serious, Formal, Respectful…). */
      right: z.string(),
    }),
  ),
});
export type PairsResult = z.infer<typeof Pairs>;

/** Hand-made twins for the stand-in: same point, leaning each way. */
const MOCK_PAIRS: Record<string, [string, string]> = {
  fun_serious: [
    "Delegation is like handing someone your car keys and then hiding in the back seat. Get out of the car.",
    "Delegation only works when you step back far enough for the other person to own the outcome.",
  ],
  casual_formal: [
    "Honestly? Most first-time managers just need to stop fixing everything themselves.",
    "In my experience, most first-time managers benefit most from no longer resolving every issue personally.",
  ],
  cheeky_respectful: [
    "Your team doesn't need another all-hands. They need you to stop talking for ten minutes.",
    "Your team may get more from ten minutes of listening than from another all-hands.",
  ],
  enthusiastic_practical: [
    "This one change transformed how my whole team works, and it can do the same for yours!",
    "One change helped my team: a written decision log. Here's how to start one this week.",
  ],
  traditional_innovative: [
    "The basics still win: weekly one-to-ones, clear goals, honest feedback.",
    "Weekly one-to-ones are a 1970s ritual. Here's what I run instead.",
  ],
  accessible_exclusive: [
    "If you manage even one person, this is for you.",
    "This is for leaders already running teams of twenty or more.",
  ],
  adventurous_conservative: [
    "I scrapped every recurring meeting for a month. Here's what broke, and what didn't.",
    "Before you cut meetings, audit which ones actually produce decisions.",
  ],
  youthful_mature: [
    "Nobody tells you the first promotion feels like starting a new job with no training. It does.",
    "Twenty years in, the lesson holds: a first promotion is a new job, and deserves training as one.",
  ],
};

export const dialPairs: TaskDef<PairsResult> = {
  key: "dial_pairs",
  schema: Pairs,
  template:
    "You write pairs of short lines for a 'which sounds more like you?' game. Each pair says the same thing, on a topic from the person's own work, in their voice, and differs only on one dial: one line leans to the dial's left end, its twin to the right. Keep both believable for them; the difference should be clear but not a caricature.",
  contract: [
    "Return pairs: one per dial listed in the input, in the same order, with dial (the key as given), left and right.",
    "Each line: one or two sentences, under 30 words, no hashtags, no emoji unless their writing uses them.",
  ].join("\n"),
  mock(input) {
    const dials = fields(input, "Dial").map((d) => d.split(" ")[0]);
    return { pairs: dials.filter((d) => MOCK_PAIRS[d]).map((d) => ({ dial: d, left: MOCK_PAIRS[d][0], right: MOCK_PAIRS[d][1] })) };
  },
};

// ---- the live preview: one paragraph in their voice -------------------------

const Preview = z.object({ text: z.string() });

/** The paragraph every person's preview starts from. Plain on purpose, so their voice is what changes it. */
export function previewSource(niche: string): string {
  const topic = niche.trim() || "doing good work";
  return `Most people think getting better at ${topic} is about working harder. It is not. It is about deciding what you will stop doing. Here is what I would tell anyone starting out: pick one thing, do it properly, and let the rest wait!`;
}

/** The stand-in's casual register: contractions, the cheapest visible tell. */
const contract = (t: string) =>
  t
    .replace(/\b(It|it|That|that|There|there|What|what|Here|here) is\b/g, (_m, w: string) => `${w}'s`)
    .replace(/\bwill not\b/g, "won't")
    .replace(/\bdo not\b/g, "don't")
    .replace(/\bI would\b/g, "I'd");

export const voicePreview: TaskDef<{ text: string }> = {
  key: "voice_preview",
  schema: Preview,
  template:
    "You rewrite one short paragraph so it sounds exactly like the person in the brand context: their rhythm, their words, their punctuation, their way of addressing the reader. Keep the meaning. Add no facts. It is a preview of their voice, so make their habits visible.",
  contract: "Return text: the rewritten paragraph, at most 90 words, no heading.",
  mock(input) {
    // The paragraph is the first block; the lines after it are hints about the voice.
    let text = block(input, "Paragraph").split(/\n\s*\n/)[0].trim() || previewSource("");
    const never = field(input, "Never use").split(",").map((w) => w.trim()).filter(Boolean);
    for (const w of never) {
      text = text.replace(new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), "").replace(/ {2,}/g, " ");
    }
    if (Number(field(input, "Casual to formal") || 5) <= 5) text = contract(text);
    if (field(input, "Exclamation marks") === "never") text = text.replace(/!/g, ".");
    const avg = Number(field(input, "Average sentence words") || 0);
    if (avg && avg < 12) text = text.replace(/: /g, ". ").replace(/, and /g, ". And ");
    if (field(input, "Asks questions") === "often") text = `${text.replace(/[.!]\s*$/, ".")} What would you stop first?`;
    return { text: text.replace(/\s+([,.!?])/g, "$1").trim() };
  },
};

// ---- select and instruct: one part of a piece, rewritten on request --------

const Part = z.object({ text: z.string() });
export type PartResult = z.infer<typeof Part>;

const FILLER = /\b(really|very|just|actually|basically|simply|truly|quite|incredibly)\s+/gi;
const firstUpper = (t: string) => t.replace(/^(\s*)([a-z])/, (_, a: string, b: string) => a + b.toUpperCase());
const tidy = (t: string) => t.replace(/[ \t]{2,}/g, " ").replace(/ +([,.!?])/g, "$1").trim();

/** The stand-in's rewrites: deterministic, and visibly what was asked for. */
export function mockRewritePart(text: string, instruction: string, never: string[] = []): string {
  const ask = instruction.toLowerCase();
  let t = text.trim();
  const sentences = (x: string) => x.match(/[^.!?\n]+[.!?]*/g)?.map((s) => s.trim()).filter(Boolean) ?? [x];
  if (/short|tight|cut|trim|brief|concise/.test(ask)) {
    const ss = sentences(t);
    t = ss.length > 1 ? ss[0] : t.split(/\s+/).slice(0, Math.max(4, Math.ceil(t.split(/\s+/).length * 0.6))).join(" ").replace(/[,;:]$/, "") + ".";
  }
  if (/punch|bold|strong|sharp/.test(ask)) {
    t = sentences(t.replace(FILLER, ""))[0].replace(/[,;:]\s.*$/, "").replace(/[.!?]*$/, ".");
  }
  if (/contrarian|provocative|spicy|disagree/.test(ask)) t = `Unpopular opinion: ${t.charAt(0).toLowerCase()}${t.slice(1)}`;
  if (/warm|friendl|kind|human/.test(ask)) t = `Honestly? ${t}`;
  if (/question/.test(ask)) t = `${t.replace(/[.!?]+$/, "")}?`;
  if (/formal|professional/.test(ask)) t = t.replace(/\b(\w+)'re\b/g, "$1 are").replace(/\bdon't\b/gi, "do not").replace(/\bit's\b/gi, "it is").replace(/\bI'm\b/g, "I am");
  if (/casual|relaxed|conversational/.test(ask))
    t = t.replace(/\bdo not\b/gi, (m) => (m[0] === "D" ? "Don't" : "don't")).replace(/\bit is\b/gi, (m) => (m[0] === "I" ? "It's" : "it's")).replace(/\bI am\b/g, "I'm");
  if (/emoji/.test(ask) && !/no emoji/.test(ask)) t = `${t} ✨`;
  if (/upper|caps/.test(ask)) t = t.toUpperCase();
  // Anything else: a tighter, plainer version, so the change is always visible.
  if (t === text.trim()) {
    const first = sentences(t.replace(FILLER, ""))[0].replace(/^(so|well|okay|ok),?\s+/i, "");
    const cut = first.split(/\s+(?:because|which|so that|and then)\s+|,\s+/i)[0].replace(/[.!?]*$/, ".");
    const words = first.split(/\s+/);
    t = cut !== first ? cut : words.length > 6 ? `${words.slice(0, Math.ceil(words.length * 0.7)).join(" ").replace(/[,;:]$/, "")}.` : `${first.replace(/[.!?]*$/, "")}!`;
  }
  for (const w of never) t = t.replace(new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b[,!]?`, "gi"), "");
  return firstUpper(tidy(t)) || text;
}

export const rewritePart: TaskDef<PartResult> = {
  key: "rewrite_part",
  schema: Part,
  template:
    "You change one part of a piece the person is editing, the way they asked, in their voice. Change only that part. Keep their meaning and their facts unless the instruction says otherwise, and keep the rest of the piece in mind so the part still fits it.",
  contract: [
    "Return text: the new version of the part only, with no quotes, labels or commentary.",
    "Keep it the same kind of thing: a hook stays one line, a slide stays one idea, a call to action stays one ask.",
    "Keep it about the same length unless the instruction asks for longer or shorter.",
    "Do not add a fact, name, number or claim that is not in the piece or the brand context. If the instruction asks for one you do not have (\"add a number\", \"add a client story\"), write the part without it rather than making one up.",
    "A call to action names an offer only exactly as the brand context writes it, and never promises a call, download, template or anything free that is not listed there.",
  ].join("\n"),
  rules: ["facts", "brief", "chars"],
  mock(input) {
    const never = field(input, "Never use").split(",").map((w) => w.trim()).filter(Boolean);
    return { text: mockRewritePart(block(input, "Part"), field(input, "Instruction"), never) };
  },
};

// ---- the 90-day calendar (brief §4.2, P3-1) ---------------------------------

const Calendar = z.object({
  slots: z.array(
    z.object({
      /** The slot number from the input; the date and channel stay code-owned. */
      slot: z.number().int(),
      /** A pillar name exactly as listed, or an empty string. */
      pillar: z.string(),
      topic: z.string(),
      hookAngle: z.string(),
      cta: z.string(),
    }),
  ),
});
export type CalendarPlan = z.infer<typeof Calendar>;

const MOCK_HOOKS = [
  "Open on the moment it went wrong",
  "Start with the number nobody expects",
  "A question the reader is already asking",
  "Contrast what people assume with what happens",
  "One line of the story, then the lesson",
];
const MOCK_CTAS = ["What would you add?", "Reply if this is you.", "Save this for the next time it comes up.", "Tell me where I'm wrong.", "Forward this to the one person who needs it."];
const MOCK_TOPICS = [
  "The mistake I see most often with",
  "What nobody tells you about",
  "A small moment that explains",
  "The one rule I keep about",
  "What changed my mind about",
  "Why the obvious advice fails on",
];

export const calendarPlan: TaskDef<CalendarPlan> = {
  key: "calendar_plan",
  schema: Calendar,
  template:
    "You plan what a person publishes over the next three months, in their voice and from their own pillars. Each slot is one piece on a named day and channel. Rotate the pillars so none is forgotten, vary the angles so no two neighbouring slots feel alike, and keep every topic something they have an opinion on. Never plan a topic that needs a fact they have not given.",
  contract: [
    "Return slots: one entry per slot number listed in the input, in order, none missing and none invented.",
    "Each has: slot (the number as given), pillar (a pillar name exactly as listed, or an empty string if none fits), topic (one line, in their words, not a headline formula), hookAngle (how the piece opens, under 12 words), cta (one line, or an empty string for a channel with no ask).",
    "Fit the channel: a newsletter slot can carry a bigger idea than an X slot.",
    "Every topic must be different from every other one in the plan. A quarter of repeats is not a plan, so do not reuse a topic, and do not reach the same idea twice by rewording it.",
  ].join("\n"),
  // Audit M2: a plan names topics and calls to action, so the shared facts and
  // ask rules apply here as they do to a draft (no invented event, no pitch).
  rules: ["facts", "ask"],
  mock(input) {
    const pillars = fields(input, "Pillar").map((p) => p.split(" (")[0].trim());
    const slots = fields(input, "Slot").map((s) => Number(s.split("|")[0]));
    return {
      slots: slots.map((slot, i) => {
        const pillar = pillars.length ? pillars[i % pillars.length] : "";
        // Pair each opening with a different subject rather than cycling one
        // list, so a stand-in plan reads like 38 pieces and not six on repeat.
        const opener = MOCK_TOPICS[i % MOCK_TOPICS.length];
        const subject = MOCK_SUBJECTS[Math.floor(i / MOCK_TOPICS.length) % MOCK_SUBJECTS.length];
        return {
          slot,
          pillar,
          topic: `${opener} ${subject}${pillar ? ` (${pillar})` : ""}`,
          hookAngle: MOCK_HOOKS[i % MOCK_HOOKS.length],
          cta: MOCK_CTAS[i % MOCK_CTAS.length],
        };
      }),
    };
  },
};

// ---- reading their website: who they are, in the site's own words -----------

const SiteProfileSchema = z.object({
  name: z.string(),
  whatTheyDo: z.string(),
  audience: z.string(),
  offers: z.string(),
  positioning: z.string(),
});
export type SiteProfile = z.infer<typeof SiteProfileSchema>;

const sentence = (s: string) => (s.split(/(?<=[.!?])\s+/)[0] ?? "").trim();
const OFFER_WORDS = /\b(1:1 coaching|one-to-one coaching|group coaching|coaching|courses?|workshops?|programmes?|programs?|cohorts?|consulting|mentoring|retreats?|masterclass(?:es)?|membership|community|podcast|books?|keynotes?|speaking|templates?|audits?)\b/gi;

export const siteProfile: TaskDef<SiteProfile> = {
  key: "site_profile",
  schema: SiteProfileSchema,
  template:
    "You read the public website of a person or small business that is setting up their personal brand, and say who they are in the site's own words, so onboarding can offer it for them to confirm. Write as they would describe themselves, plainly. Only use what the site says; when it does not say something, leave that field empty rather than guess. Never invent clients, numbers, credentials or claims.",
  contract: [
    "Return name: the person or brand as they sign their work (no taglines, no \"Home\").",
    "whatTheyDo: one line, under 140 characters, what they do and for whom, in their words.",
    "audience: who their work is for, one line.",
    "offers: what they sell or give, as a short comma-separated list.",
    "positioning: why them, one line, only if the site says it outright.",
    "Use an empty string for anything the site does not say.",
  ].join("\n"),
  mock(input) {
    const text = block(input, "Text");
    const description = field(input, "Description");
    const prose = `${description} ${text}`;
    // "helps X" says who it's for more surely than "for X" ("a leader for the next generation").
    const forWhom = (/\b(?:helps?|helping|work(?:ing)? with)\s+([^.!?,\n]{6,90})/i.exec(prose) ?? /\bfor\s+([^.!?,\n]{6,90})/i.exec(prose))?.[1]?.trim() ?? "";
    const offers = [...new Set([...prose.matchAll(OFFER_WORDS)].map((m) => m[1].toLowerCase()))].slice(0, 4);
    return {
      name: field(input, "Title"),
      whatTheyDo: (sentence(description) || sentence(text.replace(/^\[Home page\]\s*/, ""))).slice(0, 140),
      audience: forWhom.replace(/[,;:]\s*$/, ""),
      offers: offers.join(", "),
      positioning: "",
    };
  },
};

// ---- pictures: the brief an image model draws from (ChatGPT Image) ----------

const ImageBrief = z.object({ scene: z.string(), avoid: z.string() });
export type ImageBriefResult = z.infer<typeof ImageBrief>;

/**
 * Claude writes what the picture should show, from the brand context block
 * (palette, image style, audience: INV-2) and the piece. The image model only
 * ever sees this brief plus the code-owned lines about text (lib/visual/picture).
 */
export const imageBrief: TaskDef<ImageBriefResult> = {
  key: "image_brief",
  schema: ImageBrief,
  template:
    "You are an art director for a personal brand. You turn the IDEA of one piece of writing into one picture. Work in three steps. First find the idea: what is this piece actually saying (its claim, its tension, its turn), in a few words. Second, name the obvious object a keyword would suggest and reject it: a price tag for pricing, a calendar for time, a lightbulb for ideas, a pen on paper for writing, a laptop or a desk flat-lay. Third, find one concrete, physical image that carries the idea as a visual metaphor: a specific object, material, tool, place or small scene that someone would only choose for THIS piece. The picture illustrates the idea, never the author and never the job title. The task input gives the brand palette and this visual's colours in hex: the picture is drawn in those colours, so describe them in colour words in the scene. The brand context gives the image style notes and the audience: follow the style notes over your own taste.",
  contract: [
    "Return scene: one paragraph, at most 110 words, for an image model: the one subject, where it is, the material and light, the camera angle and framing, and which colours appear where, in colour words (for example 'deep forest green ground', 'warm off-white'), never as hex codes.",
    "The scene shows NO people: no faces, no bodies, no silhouettes, no hands, unless the brand's image style notes ask for people.",
    "Never use these, they are what every generic post uses: office towers or skylines, suits, handshakes, people at laptops or whiteboards, light bulbs, rockets, chess pieces, targets and arrows, puzzle pieces, mountains to climb, gears, upward charts, glowing brains, price tags, calendars, pens on paper, desk flat-lays.",
    "The metaphor must be specific to this piece: not the first object a keyword of the piece suggests. Keep the one you rejected out of the scene and name it in avoid.",
    "One clear subject, plain surroundings. If the task input says to leave space, keep that part of the frame calm and empty for a headline.",
    "Do not put any words, letters, numbers, hex codes, colour codes, logos of any brand, UI or app mock-ups, chat windows, dashboards or devices with screens showing anything in the scene, unless the task input gives text to show.",
    "Return avoid: a short comma-separated list of what would make this picture generic or off brand, including the obvious object you rejected.",
  ].join("\n"),
  mock(input) {
    const piece = field(input, "Piece") || "the work";
    const shape = field(input, "Shape") || "square";
    const space = field(input, "Leave space");
    return {
      scene: `An editorial ${shape} picture about ${piece.toLowerCase().replace(/[.!?]+$/, "")}: a calm, specific scene in the brand palette, soft natural light, one clear subject${space ? `, with quiet empty space at the ${space} for a headline` : ""}.`,
      avoid: "stock-photo handshakes, glossy 3D renders, clip art, neon gradients",
    };
  },
};

// ---- a comment on a visual's design: the change, as a design patch ----------

const DesignChange = z.object({
  scale: z.number().nullable(),
  align: z.enum(["left", "center"]).nullable(),
  accent: z.enum(["none", "subtle", "bold"]).nullable(),
  background: z.enum(["scheme", "inverse", "tint"]).nullable(),
  logo: z.enum(["small", "medium", "large", "hidden"]).nullable(),
  scrim: z.enum(["none", "light", "strong"]).nullable(),
  note: z.string(),
});
export type DesignChangeResult = z.infer<typeof DesignChange>;

/**
 * A comment pinned on a template part (logo, background, accent, the layout)
 * becomes a change to the visual's design settings. Only the settings the
 * design has are offered; anything else is answered in `note` and changes
 * nothing, so a comment can never produce a design the board can't draw.
 */
export const designChange: TaskDef<DesignChangeResult> = {
  key: "design_change",
  schema: DesignChange,
  template:
    "You adjust one visual's design settings to do what the person's comment asks, within the brand. Change as little as possible: only the settings the comment is about.",
  contract: [
    "Return each setting as its new value, or null to leave it as it is.",
    "scale: the type size, 0.8 to 1.4. align: left or center. accent: none, subtle or bold.",
    "background: scheme, inverse or tint. logo: small, medium, large or hidden. scrim (the shade behind text on a picture): none, light or strong.",
    "Return note: one short sentence saying what you changed, or why nothing could be changed.",
  ].join("\n"),
  mock(input) {
    const c = field(input, "Comment").toLowerCase();
    const part = field(input, "Part");
    const has = (re: RegExp) => re.test(c);
    const out: DesignChangeResult = { scale: null, align: null, accent: null, background: null, logo: null, scrim: null, note: "" };
    if (part === "logo" || has(/logo/)) {
      out.logo = has(/hide|remove|no logo/) ? "hidden" : has(/small|tiny|less/) ? "small" : has(/big|bigger|larger|more/) ? "large" : "medium";
    }
    if (has(/bigger text|larger text|bigger heading|more impact/)) out.scale = 1.2;
    if (has(/smaller text|smaller heading|quieter/)) out.scale = 0.9;
    if (has(/centre|center/)) out.align = "center";
    if (has(/left/)) out.align = "left";
    if (has(/dark|invert|inverse/)) out.background = "inverse";
    if (has(/light|tint|softer background/)) out.background = "tint";
    if (has(/read|contrast|legib/)) out.scrim = "strong";
    if (has(/bold|pop|stronger accent/)) out.accent = "bold";
    const changed = Object.entries(out).filter(([k, v]) => k !== "note" && v !== null).map(([k]) => k);
    out.note = changed.length ? `Changed ${changed.join(", ")}.` : "That isn't something these design settings can change.";
    return out;
  },
};

// ---- the look: reading the person's reference designs (vision) ---------------

const LookRead = z.object({
  designs: z.array(z.object({ assetId: z.string(), summary: z.string() })),
  mood: z.string(),
  typeFeel: z.string(),
  layout: z.string(),
  photoStyle: z.string(),
  motifs: z.string(),
  colourUse: z.string(),
  agrees: z.array(z.string()),
  clashes: z.array(z.string()),
  direction: z.string(),
  avoid: z.array(z.string()),
});
export type LookReadResult = z.infer<typeof LookRead>;

/** "Design 2: id <uuid>; measured colours: #112233, #F4F4F4" lines of the task input. */
export function lookDesigns(input: string): { assetId: string; colours: string[] }[] {
  return [...input.matchAll(/^Design \d+: id ([^;\n]+); measured colours: (.*)$/gm)].map((m) => ({
    assetId: m[1].trim(),
    colours: [...m[2].matchAll(/#[0-9a-f]{6}\b/gi)].map((c) => c[0].toUpperCase()),
  }));
}

/**
 * The person's own reference designs ("add up to 3 designs that look like
 * you"), read by a vision model: what each one is, the look they share, and
 * how that look sits with the voice in the brand context (INV-2: the voice
 * comes from the block, never from the task input). The exact colours are
 * MEASURED in code (lib/visual/look-read) and passed in as facts; the model
 * only says how they are used. The answer lands in visual_identities.core.look
 * and from there in every prompt (lib/visual/core visualCoreLines).
 */
export const lookRead: TaskDef<LookReadResult> = {
  key: "look_read",
  schema: LookRead,
  template:
    "You are an art director. The person picked these designs as \"this looks like me\": posts, ads or pages whose look they want for their own brand. Read the look the designs share and say it in plain words a designer could work from: the mood, how the type feels, how the space is laid out, the photo or illustration style, recurring motifs, and how colour is used. Describe the look, never the content, and never copy a design. Then hold that look against the person's voice in the brand context (tone, personality, who they write for) and say where they agree, where they pull apart, and the one visual direction that fits both. Say only what you can see in the designs and read in the brand context; never invent facts about the person.",
  contract: [
    "The pictures are the designs, in the order of the Design lines in the task. Each Design line gives its id and its colours, measured from the pixels.",
    "Return designs: one entry per Design line, in order. assetId is that line's id, copied exactly. summary is one line, at most 140 characters: what the design is (a quote post, an ad, a landing page) and what in it reads as their look.",
    "Return mood, typeFeel, layout, photoStyle, motifs, colourUse: each one or two short sentences, at most 200 characters, about the look the designs SHARE, not one design.",
    "typeFeel says serif or sans, the weight, the case (all caps, sentence case) and how dense the text sits. photoStyle covers photos or illustration, whichever the designs use; say \"No photos or illustration\" when there are none.",
    "colourUse says how the colours are used (a pale ground with one loud accent, colour blocks, dark and moody), using the measured colours given. Do not name hex codes the task did not give.",
    "Return agrees: up to 3 short lines where the look and the voice in the brand context say the same thing. clashes: up to 3 short lines where they pull apart, or an empty list when they don't.",
    "Return direction: one short paragraph, at most 400 characters, the visual direction that fits both the designs and the voice, for whoever makes their pictures next.",
    "Return avoid: up to 5 short items of a few words each (a noun phrase, not a sentence), what pictures for this person should not do.",
    "Describe what the pictures show now. Visual lines already in the brand context (layout, motifs, photo style, or an earlier reading of their designs) may be out of date: never copy them. Where they differ, the pictures win.",
    "Plain words, no design jargon, no emojis, no marketing language. When the brand context has no voice yet, say so in direction and leave agrees and clashes empty.",
  ].join("\n"),
  mock(input) {
    const designs = lookDesigns(input);
    const tone = field(input, "Tone");
    const all = [...new Set(designs.flatMap((d) => d.colours))];
    const n = designs.length;
    return {
      designs: designs.map((d, i) => ({
        assetId: d.assetId,
        summary: `Stand-in reading of design ${i + 1}: a branded post built around ${d.colours[0] ?? "a quiet ground"}.`,
      })),
      mood: n > 1 ? `Calm and deliberate across all ${n} designs.` : "Calm and deliberate.",
      typeFeel: "Sans serif, medium weight, sentence case, set with room around it.",
      layout: "One clear focal point, generous margins, text aligned left.",
      photoStyle: "No photos or illustration; colour and type do the work.",
      motifs: "A single accent mark repeated as a signature.",
      colourUse: all.length ? `A restrained palette led by ${all.slice(0, 3).join(", ")}, with one colour as the accent.` : "A restrained palette with one accent.",
      agrees: tone ? [`The quiet layout suits a voice that is ${tone}.`] : [],
      clashes: [],
      direction: tone
        ? `Keep the calm, roomy layouts and the one-accent palette, and let the pictures carry the same ${tone} feel as the writing: one idea per frame, no clutter.`
        : "No voice on file yet, so this follows the designs alone: calm, roomy layouts, one idea per frame and a single accent colour.",
      avoid: ["busy stock photos", "more than one accent colour", "crowded text"],
    };
  },
};

// ---- words in a picture that must have none (vision) ---------------------------

const PictureTextCheck = z.object({
  hasText: z.boolean(),
  boxes: z.array(z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() })),
});
export type PictureTextCheckResult = z.infer<typeof PictureTextCheck>;

/**
 * A picture drawn for a visual whose heading is live text on top must carry no
 * words of its own. The image model is told so, and still prints one now and
 * then (2026-11-18: "qualified" on a cup label). A vision model looks at the
 * drawn picture and says where any text is; lib/data/pictures erases those
 * areas (lib/visual/picture-words reads the boxes into fractions of the
 * picture). The boxes are asked for in thousandths: Qwen's vision models
 * place boxes in that grid, and asked for fractions they guessed round
 * numbers that missed the word (live, 2026-11-19: "qualified" boxed 0.04 too
 * high; in thousandths, boxed exactly). The brand context goes
 * with it like every prompt (INV-2), but the answer is about pixels only.
 */
export const pictureTextCheck: TaskDef<PictureTextCheckResult> = {
  key: "picture_text_check",
  schema: PictureTextCheck,
  template:
    "You check a picture for writing. This picture must carry no words: a headline is set on top of it later. Look at every part of it, large and small: signs, labels, packaging, cups, bottles, book covers, paper, screens, clothing, stamps, watermarks and lettering worked into the scene. Any letter, word, number or logo with letters counts as text, readable or not, blurred or tiny. Shapes, patterns and textures that only look a little like letters do not count. Say only what you can see in the picture.",
  contract: [
    "Return hasText: true when there is any text in the picture, false when there is none.",
    "Return boxes: one box per patch of text, at most 8, each tight around the whole patch. Give each as x, y, w, h in thousandths of the picture (whole numbers from 0 to 1000): x and y are the box's top-left corner, w and h its width and height, measured from the picture's top-left corner.",
    "When hasText is false, boxes is an empty list.",
  ].join("\n"),
  mock() {
    // The stand-in sees no words; tests stand in for a picture that has some.
    return { hasText: false, boxes: [] };
  },
};

/**
 * Which recipe to use, out of the ones the System Brain holds.
 *
 * His brain calls this a selector, and it is a judgement, not a lookup: a
 * recipe's "Use when" reads *"The person asks for a post and has, or can be
 * asked for, a real moment that set the thought off"*. Nothing matches that
 * with a regular expression. So the candidates are put to the model with
 * their own conditions, and it picks or says none fits.
 *
 * Saying none fits is a real answer, not a failure. Three of his six recipes
 * refuse outright in their "Don't use when" -- no story on file, no position,
 * a list gathered in bulk -- and a selector that always returns something
 * would launder those refusals into a piece nobody should publish.
 */
export const recipeSelector: TaskDef<RecipeChoice> = {
  key: "recipe_selector",
  schema: RecipeChoiceSchema,
  template:
    "You choose which of a person's own writing recipes fits the job in front of you. Each recipe states when it is for and when it is not. You pick the one whose conditions the job actually meets, or you say none does. You never stretch a recipe to fit.",
  contract: [
    "You are given the job and the candidate recipes, each with its path, what it is for, when to use it and when not to.",
    "Return:",
    "- recipe: the path of the one that fits, copied character for character from the candidates. Empty string if none fits.",
    "- why: one sentence naming the condition in that recipe's own 'Use when' that this job meets. If none fits, name what the job is missing that the closest recipe needs.",
    "A recipe whose 'Don't use when' the job meets is never the answer, even if its 'Use when' also matches. The refusal wins.",
    "Choose on the conditions as written, not on which recipe is most common or sounds closest to the topic.",
  ].join("\n"),
  verbatim: ["recipe"],
  mock(input) {
    // The stand-in takes the first candidate it is offered, so an offline run
    // exercises the path that has a recipe rather than the one that has none.
    const first = block(input, "Candidates").split("\n").map((l) => l.trim()).find((l) => l.startsWith("- "));
    const path = first ? (first.slice(2).split(" ")[0] ?? "") : "";
    return { recipe: path, why: path ? "First candidate (stand-in)." : "No candidates were offered." };
  },
};

// ---- an infographic: a piece's content, as parts a template draws (T6) ------

const InfoItem = z.object({
  label: z.string(),
  value: z.string().optional(),
  note: z.string().optional(),
  emphasis: z.boolean().optional(),
});
const Info = z.object({
  kind: z.enum(INFOGRAPHIC_KINDS),
  title: z.string(),
  items: z.array(InfoItem),
  source: z.string().optional(),
  sides: z.array(z.string()).optional(),
});
export type InfoResult = z.infer<typeof Info>;

/**
 * The model writes the PARTS, never the markup and never a picture: "visuals
 * are written as code and rendered" (07-visual-system/how-visuals-are-made).
 * Our templates draw them with the person's own tokens, which is what keeps
 * the legibility floor measurable and the result editable afterwards.
 *
 * The contract is his format card (06-formats/infographic.md) and the layout
 * checks from how-the-eye-reads.md, in his order.
 */
export const makeInfographic: TaskDef<InfoResult> = {
  key: "infographic",
  schema: Info,
  template:
    "You turn a finished piece into the parts of one infographic. You never write markup, never describe a picture, and never invent a number. You return the content's own structure, or you return the smallest honest version of it.",
  contract: [
    "kind: the one that fits what the content is actually made of.",
    "- stat: one number that carries the point. One item only.",
    "- chart: numbers compared across things or time.",
    "- comparison: two things set against each other. Also set sides: the two column headings.",
    "- process: steps in order.",
    "- timeline: events over time. value is the date.",
    "- list: separate points.",
    "- framework: a model whose parts relate.",
    "title: says the POINT, not the topic. \"Churn halved when we stopped onboarding calls\", not \"Churn\".",
    "items: label is the thing; value is its number or date; note is the line that explains it, beside it, not as a footnote.",
    "emphasis: true on AT MOST ONE item, the one that carries the point. If two stand out, neither does. Leave it off entirely when nothing does.",
    "source: where the numbers came from, if the piece says. Printed on the image.",
    "Every number you use must already appear in the piece or the brand context, character for character. If the content has no real numbers, do not choose stat or chart: pick the kind its structure actually supports.",
    "Order matters: the strongest point first, the second strongest last, the weakest in the middle. The middle of a sequence is what readers forget.",
    "One point per image. If the piece makes three points, pick the one the visual can carry.",
    "Write every label short enough to read on a phone at arm's length.",
  ].join("\n"),
  mock(input) {
    // The stand-in reads the piece's own bullets, so a run with no model still
    // shows a real shape rather than invented content.
    const body = block(input, "Draft") || block(input, "Piece");
    const bullets = [...body.matchAll(/^\s*(?:[-•*]|\d+[.)])\s*(.+)$/gm)].map((m) => m[1].trim()).filter(Boolean);
    const items = (bullets.length ? bullets : body.split(/\n+/).map((l) => l.trim()).filter(Boolean).slice(0, 3)).slice(0, 5);
    return {
      kind: "list" as const,
      title: (body.split("\n").map((l) => l.trim()).find(Boolean) ?? "A list").slice(0, 120),
      // No numbers from the stand-in: a made-up figure on a designed card
      // looks checked, which is worse than no card.
      items: items.map((label) => ({ label: label.slice(0, 80) })),
    };
  },
};

export const TASKS = {
  [siteProfile.key]: siteProfile,
  [topicProposals.key]: topicProposals,
  [calendarPlan.key]: calendarPlan,
  [rewritePart.key]: rewritePart,
  [voiceJudge.key]: voiceJudge,
  [recipeSelector.key]: recipeSelector,
  [rewriteInVoice.key]: rewriteInVoice,
  [coWriteOutline.key]: coWriteOutline,
  [extractAnswers.key]: extractAnswers,
  [dialPairs.key]: dialPairs,
  [voicePreview.key]: voicePreview,
  [imageBrief.key]: imageBrief,
  [designChange.key]: designChange,
  [lookRead.key]: lookRead,
  [pictureTextCheck.key]: pictureTextCheck,
  [makeInfographic.key]: makeInfographic,
} as Record<string, TaskDef<unknown>>;

