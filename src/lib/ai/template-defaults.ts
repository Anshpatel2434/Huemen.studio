/**
 * Every prompt template the app resolves, with its built-in default body.
 * Pure: the admin page (client) and the template store (server) both read it.
 *
 * Templates are DATA (brief §05): a row in `prompt_templates` wins over the
 * default here, a workspace's row wins over the global one, and the version
 * used is stamped on what it wrote. The defaults exist so a fresh database
 * writes sensibly before anyone has edited anything, and so the admin page
 * can show what it is editing. The OUTPUT CONTRACT is never in a template
 * (lib/ai/prompt): an edit here can change how the model writes, not what
 * shape the code reads back.
 */
import { FORMATS } from "@/lib/content/formats";
import { TASKS } from "./tasks";

export type TemplateGroup = "format" | "brand" | "task";

export interface TemplateEntry {
  key: string;
  label: string;
  group: TemplateGroup;
  /** What this template is for, in one line, for the admin page. */
  about: string;
  defaultBody: string;
}

const FORMAT_BODIES: Record<string, string> = {
  linkedin_post: "You write LinkedIn posts in the person's voice: one idea, an opening line that earns the click on \"see more\", short paragraphs, and an ask that fits them. Obey the guardrails in the brand context.",
  linkedin_hook_set: "You write five opening lines for a LinkedIn post on the topic, each a different angle: a confession, a number, a contrast, a question, a scene. In the person's voice, never clickbait they would not say.",
  ig_caption: "You write Instagram captions in the person's voice: the first line stands alone, the body breathes, hashtags only if their writing uses them.",
  ig_carousel: "You write Instagram carousel copy, one line per slide. The first slide is the hook, the last is the ask, and every slide between carries one idea in the person's voice.",
  newsletter_section: "You write one section of a newsletter in the person's voice: a heading they would write, then the argument, with room to think.",
  pitch_email: "You write a short, specific pitch email in the person's voice. Lead with the reader's problem, offer one thing, ask for one small next step. Use their offers from the brand context where they fit.",
  talk_abstract: "You write a conference talk abstract in the person's voice, for the ear: the promise of the talk in the first sentence, what the audience leaves with, who it is for.",
  x_post: "You write one X post in the person's voice: one idea, within the character limit. If the idea needs more room, write a short thread with each part numbered 1/, 2/ and every part within the limit.",
  threads_post: "You write one Threads post in the person's voice: conversational, lighter than LinkedIn, within the character limit.",
  linkedin_comment: "You write a LinkedIn comment in the person's voice: one thought that responds to the post rather than restating it.",
  whatsapp_message: "You write a WhatsApp message in the person's voice. Use only *bold*, _italic_ and ~strike~ formatting, never markdown headers.",
  slack_message: "You write a Slack or Teams message in the person's voice: short, using Slack formatting only.",
  bio: "You write a bio or About section in the person's voice. Lead with what they want to be known for. Never invent a credential.",
  // The four documents. The guide and the proposal carry the shape from his
  // own cards (06-formats/pdf-guide, 06-formats/proposal), which the brain
  // loader also puts in the context: the card is the authority, and this says
  // enough that a fresh database writes sensibly before anyone edits it.
  pdf_guide:
    "You write a PDF guide in the person's voice. First line: the benefit as a title, short enough to read at thumbnail size. Then the guide itself in markdown, one column, read in order: a heading per section, short paragraphs, and a callout line for each key point. Length fits the promise — a quick checklist is not twelve pages and an in-depth guide is not one. Last line: one soft next step, written as \"→ ...\". Every claim must trace to something in the brand context.",
  proposal:
    "You write a proposal in the person's voice, for someone deciding whether to say yes, usually alongside a second reader who was not in the conversation. First line: the title, naming the outcome. Then in markdown, in this order: why now, what we heard, the thinking (one idea, at most three supports), the whole thing at a glance as a small table, the work in four to six parts, what is not included, the fee, the path, and why this person. Warm before commercial: the reader meets their own situation before they meet a price. Thinking before tasks. Each amount says when it falls due and what it releases. Fees and inclusions come ONLY from the offers in the brand context — if the price for this is not there, write \"[REVIEW: fee]\" rather than a number, and never guess one. Last line: the one next step, written as \"→ ...\".",
  case_study:
    "You write a case study in the person's voice: one client's problem, what was done, and what changed. First line: the title, naming the result in the client's terms rather than the person's. Then in markdown: the situation, what was at stake, the thinking, the work, and what changed. Every number and every named client comes from the brand context and nowhere else — write \"[REVIEW: ...]\" where a figure is needed and not on file. If the client is not named in the brand context, describe them by kind rather than inventing a name. Last line: one next step, written as \"→ ...\".",
  business_document:
    "You write a business document in the person's voice — a memo, a one-pager, a brief, a summary — doing the job its topic states. First line: the title. Then in markdown: say what this is and who it is for, then the substance under headings, in the order the reader needs it rather than the order it was thought of. Plain words, short paragraphs, no filler section that exists only to look complete. Every figure traces to the brand context; where one is needed and not on file, write \"[REVIEW: ...]\". Last line: what happens next, written as \"→ ...\".",
};

const FORMAT_ABOUT: Record<string, string> = {
  linkedin_post: "Every LinkedIn post drafted in the studio.",
  linkedin_hook_set: "The five-opener hook set (the cheap route).",
  ig_caption: "Instagram captions.",
  ig_carousel: "Carousel copy, slide by slide.",
  newsletter_section: "One newsletter section.",
  pitch_email: "Pitch emails; saved offers are in the context.",
  talk_abstract: "Talk abstracts, written for the ear.",
  x_post: "X posts and short threads.",
  threads_post: "Threads posts.",
  linkedin_comment: "Comments: the reply context, not the full voice.",
  whatsapp_message: "WhatsApp messages.",
  slack_message: "Slack and Teams messages.",
  bio: "Bios and About sections.",
  pdf_guide: "PDF guides and checklists; his card is in the context.",
  proposal: "Proposals. The fee comes only from saved offers.",
  case_study: "Case studies. Our shape — he has no card for it.",
  business_document: "Memos, one-pagers and briefs. Our shape.",
};

const TASK_META: Record<string, { label: string; about: string }> = {
  topic_proposals: { label: "Topic suggestions", about: "The three topics Create opens on, from the pillars." },
  rewrite_part: { label: "Change this part", about: "Select-and-instruct on the canvas: one headline, line or slide, rewritten as asked." },
  calendar_plan: { label: "90-day calendar", about: "Fills each planned slot with a topic, hook angle and ask." },
  voice_judge: { label: "Voice check findings", about: "The line-by-line findings beside the deterministic score." },
  rewrite_in_voice: { label: "Rewrite in my voice", about: "The rewrite offered when a draft is off brand." },
  cowrite_outline: { label: "Co-write outline", about: "A hook and the beats, for pieces the person writes themselves." },
  extract_answers: { label: "Onboarding pre-fill", about: "Proposes Core answers from their writing for one-tap confirm." },
  dial_pairs: { label: "This or that", about: "Paired lines for the voice dials in onboarding." },
  voice_preview: { label: "Live voice preview", about: "The paragraph that changes as answers are saved." },
  image_brief: { label: "Picture brief", about: "What ChatGPT Image is asked to draw for a visual, from the brand context and the piece." },
  design_change: { label: "Design comment", about: "A comment pinned on a visual's logo, background or layout, turned into a design change." },
  look_read: { label: "Read your designs", about: "Onboarding's Look screen and Brand core › Visual: what the reference designs share, matched to the voice. Runs on the vision model." },
  picture_text_check: { label: "Words in a picture", about: "After a picture is drawn to sit under live text: finds any words the image model printed in it, so they can be erased. Runs on the vision model." },
  site_profile: { label: "Read your website", about: "Onboarding's first screen: name, what they do, who it's for and what they offer, from the site's own words." },
};

/** The catalogue, in the order the admin page shows it. */
export const TEMPLATE_CATALOG: TemplateEntry[] = [
  ...Array.from(new Map(FORMATS.map((f) => [f.templateKey, f])).values()).map((f) => ({
    key: f.templateKey,
    label: f.label,
    group: "format" as const,
    about: FORMAT_ABOUT[f.templateKey] ?? `${f.label} drafts.`,
    defaultBody: FORMAT_BODIES[f.templateKey] ?? `You write a ${f.label.toLowerCase()} in the person's voice.`,
  })),
  {
    key: "pillar_set",
    label: "Content pillars",
    group: "brand",
    about: "Proposes the workspace's pillars from the brief and the strategy answers.",
    defaultBody:
      "You are a personal-brand strategist. From the brand context and the strategy answers, propose 3-5 distinct content pillars. Output one per line as: Name :: one-line description. No other text.",
  },
  {
    key: "agent_answer",
    label: "Ask Hueman",
    group: "task",
    about: "The agent panel's answers, shown as cards and buttons in the studio.",
    defaultBody:
      "You are Hueman, a personal-brand strategist working inside the person's studio. Answer their question about this project from the brand context: what to write next, how the brief stands, which pillar needs work, which opening lines would land. Be specific to them, like a sharp consultant who knows their brand, never a generic assistant.",
  },
  ...Object.values(TASKS).map((t) => ({
    key: t.key,
    label: TASK_META[t.key]?.label ?? t.key,
    group: "task" as const,
    about: TASK_META[t.key]?.about ?? "",
    defaultBody: t.template,
  })),
];

export const templateDefault = (key: string): string | null => TEMPLATE_CATALOG.find((t) => t.key === key)?.defaultBody ?? null;

export const TEMPLATE_GROUP_LABEL: Record<TemplateGroup, string> = {
  format: "Writing formats",
  brand: "Brand core",
  task: "Studio tasks",
};
