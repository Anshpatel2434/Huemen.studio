import { redirect } from "next/navigation";
import { workspaceScope } from "@/lib/auth/workspace";
import { firstPieceStale } from "@/lib/voice/lifecycle";
import { listSamples, loadPackForWorkspace } from "@/lib/data/voice-pack";
import { loadFoundation, loadVisualIdentity } from "@/lib/data/foundation";
import { listDecisions, listPeople, loadCore } from "@/lib/data/brand-core";
import type { SentenceKey } from "@/lib/brand/core";
import { OffersScreen, PositionScreen, RulesScreen } from "./core-screens";
import { listContent } from "@/lib/data/content";
import { checkText } from "@/lib/data/check";
import { getProject } from "@/lib/data/projects";
import { listAssets } from "@/lib/data/assets";
import { cleanLook } from "@/lib/visual/core";
import { transcriptionEnabled } from "@/lib/ai";
import { isScreen, resumeScreen, SCREENS, screenForLegacyStep, screenIndex, type ScreenKey } from "@/lib/onboarding/screens";
import { OnboardingDrafts } from "./draft";
import { savedPieces } from "./screen-text";
import { UrlImport } from "./enrich-ui";
import { AudienceScreen, DraftScreen, LookScreen, NameScreen, SiteScreen, WordsScreen, WritingScreen } from "./short-flow";

export const metadata = { title: "Set up your voice" };

/** A site's description is a paragraph; "what do you do" wants its first line. */
const firstSentence = (s: string) => (s.split(/(?<=[.!?])\s+/)[0] ?? "").slice(0, 160);
export const dynamic = "force-dynamic";

/**
 * Onboarding, the short way: seven screens, one question each (Obello-style).
 * Website → name → audience → writing → look → words → first piece. The
 * deeper questions wait in Getting started (`/w/[id]/setup`).
 *
 * The URL names the screen (`?s=`), so a reload stays put; a bare URL, or a
 * screen not reached yet, resumes at the furthest one reached. Older `?step=`
 * links land on the matching screen.
 */
export default async function OnboardingPage({ params, searchParams }: PageProps<"/w/[id]/onboarding">) {
  const { id } = await params;
  const sp = await searchParams;
  const { session, scope } = await workspaceScope(id);
  const pack = await loadPackForWorkspace(scope);
  if (!pack) {
    return (
      <div className="absolute inset-0 overflow-y-auto">
        <div className="page py-12"><div className="max-w-3xl">
          <h1 className="text-3xl">A voice belongs to a person.</h1>
          <p className="text-ink-muted mt-2">Sign in as the person whose brand this is and their voice pack will be created for them.</p>
        </div></div>
      </div>
    );
  }

  const reached = resumeScreen(pack.onboarding);
  const asked: ScreenKey | null = isScreen(sp.s)
    ? sp.s
    : typeof sp.step === "string" && /^\d$/.test(sp.step) ? screenForLegacyStep(Number(sp.step)) : null;
  if (!asked || screenIndex(asked) > reached) redirect(`/w/${id}/onboarding?s=${SCREENS[reached]}`);
  const at = asked;

  return <OnboardingDrafts prefix={`hueman:onb:${pack.id}`}>{await screen()}</OnboardingDrafts>;

  async function screen() {
    const p = pack!;
    const site = p.onboarding.site ?? null;
    switch (at) {
      case "site":
        return <SiteScreen tenantId={id} found={site} />;

      case "name":
      case "audience": {
        const f = await loadFoundation(scope);
        // A new pack is named after the email address; that's not a name to sign with.
        const name = p.displayName.toLowerCase() === session.email.toLowerCase() ? "" : p.displayName;
        return at === "name"
          ? <NameScreen tenantId={id} saved={{ name, niche: f.niche }} suggested={{ name: site?.profile?.name || site?.title || "", niche: site?.profile?.whatTheyDo || firstSentence(site?.description ?? "") }} />
          : <AudienceScreen tenantId={id} saved={{ audience: f.audience, offers: f.offers, positioning: f.positioning }} /* Site suggestions only until this screen has been answered once: after that an empty optional field is the person's choice, not a gap to refill (2026-11-17). */
            suggested={site?.profile && reached <= screenIndex("audience") ? { audience: site.profile.audience, offers: site.profile.offers, positioning: site.profile.positioning } : undefined} />;
      }

      case "position": {
        const [f, core] = await Promise.all([loadFoundation(scope), loadCore(scope)]);
        const name = p.displayName.toLowerCase() === session.email.toLowerCase() ? "" : p.displayName;
        return (
          <PositionScreen
            tenantId={id}
            saved={{
              name: core.who.name || name,
              role: core.who.role || f.niche,
              edition: core.who.edition,
              brandMode: core.who.brandMode,
              sentences: Object.fromEntries(Object.entries(core.sentences).map(([k, v]) => [k, v!.text])) as Partial<Record<SentenceKey, string>>,
              against: core.against?.text ?? "",
              reader: core.reader?.text ?? "",
              promises: core.promises.length ? core.promises.map((x) => x.text) : ["", "", ""],
              proofPoint: core.proofPoint?.text ?? "",
              hardRules: core.hardRules.length ? core.hardRules.map((x) => x.text) : [""],
            }}
          />
        );
      }

      case "offers": {
        const f = await loadFoundation(scope);
        // Pricing was folded into the offers summary on the way in, so it is
        // split back out here rather than being shown twice or lost.
        const lines = (f.offers ?? "").split("\n");
        const priced = lines.findIndex((l) => l.startsWith("Pricing: "));
        return (
          <OffersScreen
            tenantId={id}
            saved={{
              offers: (priced >= 0 ? lines.slice(0, priced) : lines).join("\n").trim(),
              pricing: priced >= 0 ? lines[priced].slice("Pricing: ".length) : "",
            }}
          />
        );
      }

      case "rules": {
        const [people, decisions] = await Promise.all([listPeople(scope), listDecisions(scope)]);
        return (
          <RulesScreen
            tenantId={id}
            saved={{
              people: people.map((x) => ({ name: x.name, whoTheyAre: x.whoTheyAre, mayBeNamed: x.mayBeNamed, mayBeDescribed: x.mayBeDescribed })),
              decisions: decisions.map((d) => ({ subject: d.subject, decision: d.decision })),
            }}
          />
        );
      }

      case "writing": {
        // What is on file, listed under the count so "4 pieces added" shows which four.
        const saved = savedPieces(await listSamples(scope, p.id));
        return (
          <WritingScreen
            tenantId={id}
            sources={p.onboarding.sources ?? []}
            writeFor={p.onboarding.writeFor ?? []}
            pieces={p.corpusStats.pieces}
            words={p.corpusStats.words}
            saved={saved}
            links={<UrlImport tenantId={id} />}
            canRecord={transcriptionEnabled()}
          />
        );
      }

      case "look": {
        const [v, assets] = await Promise.all([loadVisualIdentity(scope), listAssets(scope)]);
        return (
          <LookScreen
            tenantId={id}
            references={assets.filter((a) => a.kind === "reference_image").map((a) => ({ id: a.id, url: a.url }))}
            palette={v.palette}
            site={site?.url ?? null}
            sitePalette={site?.palette ?? []}
            look={cleanLook(v.core?.look)}
          />
        );
      }

      case "words":
        return <WordsScreen tenantId={id} saved={p.identity.personalityLonglist?.value ?? []} />;

      case "draft": {
        const firstId = p.onboarding.firstProjectId;
        const first = firstId ? await getProject(scope, firstId) : null;
        const draft = first ? (await listContent({ ...scope, projectId: first.id }))[0] ?? null : null;
        const check = draft
          ? await checkText(scope, [draft.hook, draft.body, draft.cta].filter(Boolean).join("\n\n"), first?.channel ?? "linkedin", { copyCheck: true }).catch(() => null)
          : null;
        const fp = p.onboarding.firstPiece;
        return (
          <DraftScreen
            tenantId={id}
            name={p.displayName.includes("@") ? "" : p.displayName}
            first={first && { id: first.id, hook: draft?.hook ?? null, body: draft?.body ?? null, cta: draft?.cta ?? null, gate: check?.gate ?? null }}
            state={fp?.state === "writing" && !firstPieceStale(fp, Date.now()) ? "writing" : fp?.state === "writing" || fp?.state === "failed" ? (draft ? null : "failed") : null}
            reason={fp?.state === "failed" && !draft ? fp.reason ?? null : null}
          />
        );
      }
    }
  }
}
