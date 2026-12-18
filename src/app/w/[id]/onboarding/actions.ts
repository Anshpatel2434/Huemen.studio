"use server";

/**
 * Onboarding actions (Flow 1). Each one is small and saves immediately, so a
 * person can leave at any point and come back to exactly where they were.
 */
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { actionActor } from "@/lib/auth/workspace";
import { parseCore, SENTENCES, type CoreLine, type SentenceKey, type BRAND_MODES, type EDITIONS } from "@/lib/brand/core";
import { saveCore, savePerson, saveDecision } from "@/lib/data/brand-core";
import { loadFoundation } from "@/lib/data/foundation";
import {
  answer, completeOnboarding, dropOpener, finishIngest, ingestPieces, markIngesting, requirePack, resolveCard, resumeStep,
  saveAbout, saveDials, setBenchmarks, setGuardrailRule, setNeverWords, setSources, setWorkMode, setWriteFor,
  updateOnboarding, type About,
} from "@/lib/data/onboarding";
import { LATER_COOKIE } from "./gate";
import { addSamples } from "@/lib/data/voice-pack";
import { generatePillars } from "@/lib/data/pipeline";
import { proposeTopics, startPiece, ownDraft, coWrite } from "@/lib/data/create";
import { generateContent, listContent } from "@/lib/data/content";
import { firstPieceStale } from "@/lib/voice/lifecycle";
import { checkProject } from "@/lib/data/check";
import { getProject, unlockStage } from "@/lib/data/projects";
import { formatByKey, FORMATS } from "@/lib/content/formats";
import type { IngestedPiece } from "@/lib/voice/ingest";
import type { Answer } from "@/lib/voice/answers";
import type { DialKey, LanguageMix, Proof, Story, WorkMode } from "@/lib/voice/types";
import {
  pairsFor, previewFor, saveInfluences, saveLanguages, savePicks, saveBeliefs, saveProofs, saveStories, suggestAnswers, type DialPick,
} from "@/lib/data/enrich";
import { importFromUrl, WebImportError } from "@/lib/integrations/web";
import { readSite } from "@/lib/integrations/site";
import { crawl, scriptOnly } from "@/lib/integrations/crawl";
import { extractDetails, profileFrom } from "@/lib/integrations/site-details";
import { proofsFromSite, type SitePicks } from "@/lib/onboarding/site-proofs";
import { loadVisualIdentity, saveVisualIdentity } from "@/lib/data/foundation";
import { listAssets } from "@/lib/data/assets";
import { listPillars } from "@/lib/data/planning";
import { LEGACY_STEP, screenIndex, type ScreenKey } from "@/lib/onboarding/screens";
import { userMessage } from "@/lib/ai/errors";
import { MIN_SPOKEN_WORDS, wordsIn } from "@/lib/onboarding/spoken";

const refresh = (t: string) => revalidatePath(`/w/${t}`, "layout");

// ---- step 0: about you --------------------------------------------------------

/** Saves "About you" and opens the step they'd reached before (step 1 the first time). */
export async function aboutAction(tenantId: string, about: About) {
  const { scope, actor } = await actionActor(tenantId);
  await saveAbout(scope, actor, await requirePack(scope), about);
  refresh(tenantId);
  redirect(`/w/${tenantId}/onboarding?step=${resumeStep((await requirePack(scope)).onboarding)}`);
}

/**
 * "Finish later": the studio opens for the rest of this sitting. The next
 * sign-in brings them back to the step they reached, so later never becomes never.
 */
export async function finishLaterAction(tenantId: string) {
  await actionActor(tenantId);
  (await cookies()).set(LATER_COOKIE, tenantId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 8 * 60 * 60 });
  redirect(`/w/${tenantId}`);
}

// ---- step 1: add samples ------------------------------------------------------

export async function saveSourcesAction(tenantId: string, sources: string[], writeFor: string[]) {
  const { scope, actor } = await actionActor(tenantId);
  const pack = await requirePack(scope);
  await setSources(scope, pack, sources);
  await setWriteFor(scope, actor, await requirePack(scope), writeFor);
  refresh(tenantId);
}

/**
 * One file or paste at a time, so the browser can show real per-file progress
 * (design system §15.2: "Determinate progress, per file").
 */
export async function ingestAction(tenantId: string, pieces: IngestedPiece[], source: "paste" | "upload" | "export") {
  const { scope } = await actionActor(tenantId);
  const pack = await requirePack(scope);
  // Bounded per call: a mailbox export is sampled, never hoarded (file 06 §1).
  const added = await ingestPieces(scope, pack, pieces.slice(0, 400), source);
  // The heartbeat: a batch that stops arriving was interrupted (lifecycle `ingestStalled`).
  await markIngesting(scope, await requirePack(scope));
  return added;
}

/**
 * A batch cut off by a reload or a closed tab: what arrived is saved but not
 * measured. Measure it now, so the checkpoint is "everything that landed".
 */
export async function resumeIngestAction(tenantId: string) {
  const { scope } = await actionActor(tenantId);
  const pack = await requirePack(scope);
  if (pack.onboarding.scan?.state !== "ingesting") return null;
  const result = await finishIngest(scope, pack);
  refresh(tenantId);
  return { pieces: result.stats.pieces };
}

/** "Learning": re-measure everything once the batch is in. */
export async function finishIngestAction(tenantId: string) {
  const { scope } = await actionActor(tenantId);
  const result = await finishIngest(scope, await requirePack(scope));
  refresh(tenantId);
  return { pieces: result.stats.pieces, words: result.stats.words, changes: result.changes };
}

/** G5: not much writing yet. Three spoken answers, typed or transcribed. */
export async function voiceNotesAction(tenantId: string, notes: string[]) {
  const { scope } = await actionActor(tenantId);
  const pack = await requirePack(scope);
  // The same rule the screen shows (lib/onboarding/spoken), so what it promised is what is kept.
  const bodies = notes.map((n) => n.trim()).filter((n) => wordsIn(n) >= MIN_SPOKEN_WORDS);
  await addSamples(scope, pack.id, bodies.map((body) => ({ body, channel: "spoken", kind: "spoken" as const, source: "voice_note" as const })));
  await finishIngest(scope, await requirePack(scope));
  refresh(tenantId);
  return bodies.length;
}

// ---- step 2: confirm your voice ----------------------------------------------

export async function answerAction(tenantId: string, questionId: string, value: Answer, opts: { spoken?: boolean } = {}) {
  const { scope, actor } = await actionActor(tenantId);
  await answer(scope, actor, await requirePack(scope), questionId, value, { spoken: !!opts.spoken });
  refresh(tenantId);
}

export async function dialsAction(tenantId: string, dials: Partial<Record<DialKey, number>>) {
  const { scope, actor } = await actionActor(tenantId);
  await saveDials(scope, actor, await requirePack(scope), dials);
  refresh(tenantId);
}

export async function cardAction(tenantId: string, cardId: string, option: string, dropItems: string[] = []) {
  const { scope, actor } = await actionActor(tenantId);
  await resolveCard(scope, actor, await requirePack(scope), cardId, option, dropItems);
  refresh(tenantId);
}

export async function benchmarksAction(tenantId: string, sampleIds: string[]) {
  const { scope } = await actionActor(tenantId);
  await setBenchmarks(scope, await requirePack(scope), sampleIds);
  refresh(tenantId);
}

export async function goToStepAction(tenantId: string, step: number) {
  const { scope } = await actionActor(tenantId);
  await updateOnboarding(scope, await requirePack(scope), { step });
  refresh(tenantId);
  redirect(`/w/${tenantId}/onboarding?step=${step}`);
}

// ---- step 3: set your hue ----------------------------------------------------

/**
 * Pillars from the brief and the strategy answers. `intent=next` saves the
 * answers and moves on to the payoff, so Continue never drops what was typed.
 */
// ---- step 4: the payoff --------------------------------------------------------

/**
 * The first piece: on a topic from their own core, for the first platform they
 * chose, written the way they chose to work. It becomes their first project.
 * Made once: a reload shows the same piece rather than making another.
 */
export async function firstPieceAction(tenantId: string): Promise<string> {
  const { scope } = await actionActor(tenantId);
  let pack = await requirePack(scope);
  const o = pack.onboarding;
  if (o.firstProjectId) {
    // Being written by a request that's still alive (a reload mid-write lands
    // here): the same piece, never a second one.
    if (o.firstPiece?.state === "writing" && !firstPieceStale(o.firstPiece, Date.now())) return o.firstProjectId;
    // Already written, or theirs to write: nothing to do.
    const hasDraft = (await listContent({ ...scope, projectId: o.firstProjectId })).length > 0;
    if (hasDraft || pack.workMode === "check") return o.firstProjectId;
    // Otherwise the write failed or died: try again, into the same project.
  }

  const platform = o.writeFor?.[0] ?? "linkedin";
  const format = FORMATS.find((f) => f.platform === platform)?.key ?? "linkedin_post";
  let projectId = o.firstProjectId ?? null;
  let topicTitle = projectId ? (await getProject(scope, projectId))?.name ?? "" : "";
  if (!projectId) {
    // The short flow asks nothing about pillars up front; the first piece still
    // comes from one, made from the brief and the writing.
    try {
      if (!(await listPillars(scope)).length) await generatePillars(scope).catch(() => 0);
      const [topic] = await proposeTopics(scope);
      topicTitle = topic?.title ?? "What I'd tell myself starting out";
      projectId = await startPiece(scope, { topic: topicTitle, format, pillarName: topic?.pillar });
      await unlockStage({ ...scope, projectId }, "content");
    } catch (e) {
      // Picking the topic can hit the same limits as the writing: say why here too.
      await updateOnboarding(scope, pack, { firstPiece: { state: "failed", at: new Date().toISOString(), reason: userMessage(e) } }).catch(() => undefined);
      refresh(tenantId);
      throw e;
    }
  }
  // The checkpoint goes down before the slow part.
  await updateOnboarding(scope, pack, { firstProjectId: projectId, step: 4, firstPiece: { state: "writing", at: new Date().toISOString() } });
  pack = await requirePack(scope);

  const p = { ...scope, projectId };
  const pillarId = (await getProject(p, projectId))?.pillarId ?? null;
  try {
    if (pack.workMode === "cowrite") {
      await coWrite(p, { format, topic: topicTitle, pillarId });
    } else if (pack.workMode === "ghostwrite") {
      await generateContent(p, { format, topic: topicTitle, pillarId });
    }
    // "Check mine" makes no draft: the person writes, and the check reads it.
    // Scored now, so the dashboard card shows the same band the payoff did.
    await checkProject(p).catch(() => undefined);
    await updateOnboarding(scope, await requirePack(scope), { firstPiece: { state: "done", at: new Date().toISOString() } });
  } catch (e) {
    // The reason is kept with the checkpoint: a thrown message never reaches the
    // browser in production, and "didn't come through" alone hid a daily limit.
    await updateOnboarding(scope, await requirePack(scope), { firstPiece: { state: "failed", at: new Date().toISOString(), reason: userMessage(e) } });
    refresh(tenantId);
    throw e;
  }
  refresh(tenantId);
  return projectId;
}

export async function workModeAction(tenantId: string, mode: WorkMode) {
  const { scope, actor } = await actionActor(tenantId);
  await setWorkMode(scope, actor, await requirePack(scope), mode);
  refresh(tenantId);
}

/**
 * "Yes, that's me": the last item on the spec's definition of done, and the
 * end of the flow. They land in their studio, with their first piece in it.
 * "Edit it first" finishes the same way and opens that piece instead, so the
 * studio doesn't send them back into onboarding afterwards.
 */
export async function finishOnboardingAction(fd: FormData) {
  const tenantId = String(fd.get("tenantId"));
  const { scope } = await actionActor(tenantId);
  const pack = await requirePack(scope);
  await completeOnboarding(scope, pack);
  (await cookies()).delete(LATER_COOKIE);
  refresh(tenantId);
  const piece = String(fd.get("editPiece") ?? "");
  redirect(/^[0-9a-f-]{36}$/i.test(piece) ? `/w/${tenantId}/p/${piece}/content` : `/w/${tenantId}?ready=1`);
}

/** Their own writing, checked: shown on the payoff screen. */
export async function ownDraftForFirstPieceAction(tenantId: string, text: string) {
  const { scope } = await actionActor(tenantId);
  const pack = await requirePack(scope);
  const projectId = pack.onboarding.firstProjectId;
  if (!projectId || !text.trim()) return;
  const format = FORMATS.find((f) => f.platform === (pack.onboarding.writeFor?.[0] ?? "linkedin"))?.key ?? "linkedin_post";
  await ownDraft({ ...scope, projectId }, { format: formatByKey(format).key, topic: "", text });
  await checkProject({ ...scope, projectId }).catch(() => undefined);
  refresh(tenantId);
}

// ---- training state, and the Voice Mirror edited in place ---------------------

/** §15.2 "Ingesting": set when the browser starts reading files. */
export async function markIngestingAction(tenantId: string) {
  const { scope } = await actionActor(tenantId);
  await markIngesting(scope, await requirePack(scope));
}

export async function neverWordsAction(tenantId: string, words: string[]) {
  const { scope, actor } = await actionActor(tenantId);
  await setNeverWords(scope, actor, await requirePack(scope), words);
  refresh(tenantId);
}

export async function dropOpenerAction(tenantId: string, example: string) {
  const { scope, actor } = await actionActor(tenantId);
  await dropOpener(scope, actor, await requirePack(scope), example);
  refresh(tenantId);
}

export async function guardrailAction(tenantId: string, id: string, rule: string) {
  const { scope, actor } = await actionActor(tenantId);
  await setGuardrailRule(scope, actor, await requirePack(scope), id, rule);
  refresh(tenantId);
}

// ---- asking less, learning more ------------------------------------------------

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

async function attempt<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await fn() };
  } catch (e) {
    return { ok: false, error: e instanceof WebImportError ? e.message : userMessage(e) };
  }
}

/** Core answers proposed from their writing and brief, as one-tap confirms. */
export async function suggestionsAction(tenantId: string, force = false) {
  const { scope } = await actionActor(tenantId);
  const r = await attempt(async () => suggestAnswers(scope, await requirePack(scope), { force }));
  refresh(tenantId);
  return r;
}

export async function pairsAction(tenantId: string) {
  const { scope } = await actionActor(tenantId);
  return attempt(async () => pairsFor(scope, await requirePack(scope)));
}

export async function picksAction(tenantId: string, picks: DialPick[]) {
  const { scope, actor } = await actionActor(tenantId);
  await savePicks(scope, actor, await requirePack(scope), picks);
  refresh(tenantId);
}

/** The live preview: one paragraph in their voice as it stands right now. */
export async function previewAction(tenantId: string) {
  const { scope } = await actionActor(tenantId);
  return attempt(async () => previewFor(scope, await requirePack(scope)));
}

export async function storiesAction(tenantId: string, stories: Story[]) {
  const { scope, actor } = await actionActor(tenantId);
  await saveStories(scope, actor, await requirePack(scope), stories);
  refresh(tenantId);
}

export async function beliefsAction(tenantId: string, beliefs: string[]) {
  const { scope, actor } = await actionActor(tenantId);
  await saveBeliefs(scope, actor, await requirePack(scope), beliefs);
  refresh(tenantId);
}

export async function proofsAction(tenantId: string, proofs: Proof[]) {
  const { scope, actor } = await actionActor(tenantId);
  await saveProofs(scope, actor, await requirePack(scope), proofs);
  refresh(tenantId);
}

export async function influencesAction(tenantId: string, v: { admire: string[]; avoid: string[] }) {
  const { scope, actor } = await actionActor(tenantId);
  await saveInfluences(scope, actor, await requirePack(scope), v);
  refresh(tenantId);
}

export async function languagesAction(tenantId: string, v: LanguageMix) {
  const { scope, actor } = await actionActor(tenantId);
  await saveLanguages(scope, actor, await requirePack(scope), v);
  refresh(tenantId);
}

/**
 * Their own writing from links: a website, blog, Substack, Medium or a podcast
 * feed with transcripts. One link at a time so the page can show progress.
 */
export async function importUrlAction(tenantId: string, url: string, ownWriting: boolean) {
  const { scope } = await actionActor(tenantId);
  return attempt(async () => {
    // The tick box is the consent; the server holds the line, not the button.
    if (ownWriting !== true) throw new WebImportError("Tick the box to confirm this is your own writing first.");
    const pack = await requirePack(scope);
    const { pieces, note } = await importFromUrl(url);
    const added = await addSamples(
      scope,
      pack.id,
      pieces.map((p) => ({ body: p.body, channel: p.channel, visibility: "public" as const, source: "url" as const, publishedAt: p.publishedAt, externalId: p.externalId, note: p.title })),
    );
    return { added, found: pieces.length, note };
  });
}

// ---- the short flow (one question per screen) ----------------------------------

/**
 * Move to a screen and record it as reached. The old step is kept in step
 * with it, so the dashboard gate and older links still agree.
 */
export async function advanceAction(tenantId: string, to: ScreenKey) {
  const { scope } = await actionActor(tenantId);
  await updateOnboarding(scope, await requirePack(scope), { screen: screenIndex(to), step: LEGACY_STEP[to] });
  refresh(tenantId);
  redirect(`/w/${tenantId}/onboarding?s=${to}`);
}

/**
 * Screen 1, first step: their home page (lib/integrations/site), up to three
 * stylesheets, and the plan of pages worth reading next (its sitemap and its
 * own links, minus what robots.txt asks us to leave), all behind the SSRF
 * guard. The name and description become the defaults on the next screens;
 * colours and fonts go into the hue when it has none yet.
 */
export async function siteAction(tenantId: string, url: string) {
  const { scope } = await actionActor(tenantId);
  return attempt(async () => {
    const raw = url.trim();
    if (!raw) throw new WebImportError("Add your website first.");
    let read;
    try {
      read = await readSite(raw);
    } catch (e) {
      // Say why when we know (not public, unusual port, too slow, not a page).
      if (e instanceof WebImportError) throw e;
      throw new WebImportError("We couldn't open that site. Check the address, or carry on without it.");
    }
    const at = new Date().toISOString();
    const site = { url: read.url, title: read.title, description: read.description, palette: read.palette, fonts: read.fonts, logo: read.logo, dark: read.dark, at, plan: read.plan };
    const pack = await requirePack(scope);
    const prev = pack.onboarding.site;
    await updateOnboarding(scope, pack, { site });
    const v = await loadVisualIdentity(scope);
    // Colours and fonts that are still exactly what the previous site read gave
    // are that site's, not the person's: a new site replaces them. Anything the
    // person changed or set themselves stays (2026-11-17 test: reading a second
    // site kept the first site's palette and fonts mixed in).
    const same = (a: unknown[], b: unknown[] | undefined) => !!b && a.length === b.length && a.every((x, i) => JSON.stringify(x) === JSON.stringify(b[i]));
    await saveVisualIdentity(scope, {
      ...v,
      palette: !v.palette.length || same(v.palette, prev?.palette) ? site.palette : v.palette,
      fonts: !v.fonts.length || same(v.fonts, prev?.fonts) ? site.fonts : v.fonts,
      core: { ...(v.core ?? {}), site: { url: read.url, logo: read.logo, at } },
    });
    refresh(tenantId);
    return { site, pages: read.plan.length };
  });
}

/** Time for the page reads; the rest of the request is parsing and one save. */
const CRAWL_BUDGET_MS = 20_000;

/**
 * Screen 1, second step: the planned pages, read a few at a time inside a
 * budget (lib/integrations/crawl), then what they say, by rules alone (no
 * model, lib/integrations/site-details): services, projects, testimonials,
 * client logos, contact and socials, each with the page it came from. The
 * plan comes from the saved site, never from the browser, and stays on that site.
 */
export async function sitePagesAction(tenantId: string) {
  const { scope } = await actionActor(tenantId);
  return attempt(async () => {
    const pack = await requirePack(scope);
    const site = pack.onboarding.site;
    if (!site) throw new WebImportError("Read your website first.");
    const host = new URL(site.url).host.replace(/^www\./, "");
    const plan = (site.plan ?? [{ url: site.url, kind: "home" as const }]).filter((p) => {
      try { return new URL(p.url).host.replace(/^www\./, "") === host; } catch { return false; }
    });
    const read = await crawl(plan, { budgetMs: CRAWL_BUDGET_MS });
    if (!read.pages.length) throw new WebImportError("We couldn't read any pages on that site. Carry on, and fill in the next screens yourself.");
    const details = { ...extractDetails(read.pages, { title: site.title, description: site.description }), scriptOnly: read.pages.filter((p) => scriptOnly(p.html)).length };
    const profile = profileFrom(details);
    await updateOnboarding(scope, pack, { site: { ...site, title: site.title || details.name, details, profile } });
    refresh(tenantId);
    return { details, profile, skipped: read.skipped.length };
  });
}

/**
 * The projects and testimonials the person ticked on screen 1, kept as facts
 * they can stand behind (identity.proofs, which every draft's context carries).
 * Picks are positions in the saved read, so only what the site said is saved;
 * facts already there stay, and the same one is never added twice.
 */
export async function siteProofsAction(tenantId: string, picks: SitePicks) {
  const { scope, actor } = await actionActor(tenantId);
  return attempt(async () => {
    const pack = await requirePack(scope);
    const details = pack.onboarding.site?.details;
    if (!details) throw new WebImportError("Read your website first.");
    const had = pack.identity.proofs?.value ?? [];
    const add = proofsFromSite(details, picks).filter((p) => !had.some((h) => h.claim.trim().toLowerCase() === p.claim.trim().toLowerCase()));
    if (add.length) await saveProofs(scope, actor, pack, [...had, ...add]);
    refresh(tenantId);
    return { added: add.length };
  });
}

/** Screen 2: their name and what they do (both required on the screen). */
export async function nameAction(tenantId: string, v: { name: string; niche: string }) {
  const { scope, actor } = await actionActor(tenantId);
  await saveAbout(scope, actor, await requirePack(scope), { name: v.name, niche: v.niche });
  await advanceAction(tenantId, "audience");
}

/** Screen 3: who it's for, what they offer, and (optionally) why them. */
export async function audienceAction(tenantId: string, v: { audience: string; offers: string; positioning: string }) {
  const { scope, actor } = await actionActor(tenantId);
  await saveAbout(scope, actor, await requirePack(scope), { audience: v.audience, offers: v.offers, positioning: v.positioning });
  await advanceAction(tenantId, "position");
}

/**
 * The CORE (T9). His four sentences, what the work stands against, the reader,
 * the promises, the proof point and the hard rules.
 *
 * Everything written here is marked `candidate`, never `passed`. His rule is
 * that a passed line names the test it survived and who ran it; an answer typed
 * into a form has done neither. Confirming lines is a later, deliberate act --
 * and until then the context block carries each one labelled as open, which is
 * exactly what he asked for.
 */
export interface CoreForm {
  name: string;
  role: string;
  edition: (typeof EDITIONS)[number] | null;
  brandMode: (typeof BRAND_MODES)[number] | null;
  sentences: Partial<Record<SentenceKey, string>>;
  against: string;
  reader: string;
  promises: string[];
  proofPoint: string;
  hardRules: string[];
}

export async function positionAction(tenantId: string, v: CoreForm) {
  const { scope } = await actionActor(tenantId);
  const said = (t: string): CoreLine | null => (t.trim() ? { text: t.trim(), mark: "candidate" } : null);
  const core = parseCore({
    who: { name: v.name, role: v.role, edition: v.edition, brandMode: v.brandMode, valueWay: null },
    sentences: Object.fromEntries(SENTENCES.map((s) => [s.key, said(v.sentences[s.key] ?? "")]).filter(([, l]) => l)),
    against: said(v.against),
    reader: said(v.reader),
    promises: v.promises.map(said).filter(Boolean),
    proofPoint: said(v.proofPoint),
    hardRules: v.hardRules.map(said).filter(Boolean),
    builtFrom: `Answered in onboarding, ${new Date().toISOString().slice(0, 10)}.`,
  });
  await saveCore(scope, core);
  await advanceAction(tenantId, "writing");
}

/** What it sells and what it costs (T9). */
export async function offersAction(tenantId: string, v: { offers: string; pricing: string }) {
  const { scope, actor } = await actionActor(tenantId);
  const pack = await requirePack(scope);
  const about = await loadFoundation(scope);
  await saveAbout(scope, actor, pack, {
    audience: about.audience,
    positioning: about.positioning,
    // Pricing joins the offers summary rather than getting a column of its
    // own: his offers/ holds both, and the context block reads one field.
    offers: [v.offers.trim(), v.pricing.trim() ? `Pricing: ${v.pricing.trim()}` : ""].filter(Boolean).join("\n"),
  });
  await advanceAction(tenantId, "rules");
}

/** Relationships and decisions (T9): who may be named, and what is decided once. */
export async function rulesAction(
  tenantId: string,
  v: { people: { name: string; whoTheyAre: string; mayBeNamed: "yes" | "no" | "ask"; mayBeDescribed: boolean }[]; decisions: { subject: string; decision: string }[] },
) {
  const { scope } = await actionActor(tenantId);
  for (const p of v.people) {
    if (p.name.trim()) await savePerson(scope, { ...p, theirYesOn: null, notes: "" });
  }
  for (const d of v.decisions) await saveDecision(scope, { ...d, why: "" });
  await advanceAction(tenantId, "draft");
}

/**
 * Screen 5: the first two colours (ground and accent). The rest of the palette,
 * fonts and notes stay as they are; every design uploaded is a reference.
 */
export async function lookAction(tenantId: string, colours: string[]) {
  const { scope } = await actionActor(tenantId);
  const v = await loadVisualIdentity(scope);
  const ok = colours.filter((c) => /^#[0-9a-f]{6}$/i.test(c));
  // The two colours REPLACE the palette's first two. Keeping the replaced ones
  // pushed the old accent into third place, which the default scheme draws as
  // its background, so an edited accent never showed (2026-11-17 round-two test).
  const palette = [...ok, ...v.palette.slice(ok.length).filter((c) => !ok.some((o) => o.toLowerCase() === c.toLowerCase()))].slice(0, 8);
  const references = (await listAssets(scope)).filter((a) => a.kind === "reference_image").map((a) => a.id);
  await saveVisualIdentity(scope, { ...v, palette, core: { ...(v.core ?? {}), references } });
  await advanceAction(tenantId, "words");
}

/** Screen 6: the words that sound like them (C5). */
export async function wordsAction(tenantId: string, picks: string[]) {
  const { scope, actor } = await actionActor(tenantId);
  await answer(scope, actor, await requirePack(scope), "C5", picks, { spoken: false });
  await advanceAction(tenantId, "offers");
}

/** The Getting started window opens itself once; after that it waits on the home page. */
export async function guideSeenAction(tenantId: string) {
  const { scope } = await actionActor(tenantId);
  const pack = await requirePack(scope);
  if (!pack.onboarding.guideSeenAt) await updateOnboarding(scope, pack, { guideSeenAt: new Date().toISOString() });
}
