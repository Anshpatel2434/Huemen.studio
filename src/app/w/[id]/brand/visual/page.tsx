import { Download } from "lucide-react";
import { workspaceScope } from "@/lib/auth/workspace";
import { loadVisualIdentity } from "@/lib/data/foundation";
import { listAssets } from "@/lib/data/assets";
import { DocPage } from "@/components/doc-page";
import { StyleGuide } from "@/components/style-guide";
import { loadPackForWorkspace } from "@/lib/data/voice-pack";
import { listProjects } from "@/lib/data/projects";
import { getWorkspace } from "@/lib/data/workspaces";
import { btnClass } from "@/components/btn";
import { TEMPLATE_KIT, cleanLook } from "@/lib/visual/core";
import { listDesignProposals } from "@/lib/data/design-training";
import { decideDesignProposalAction } from "./training-actions";

export const metadata = { title: "Visual" };

/**
 * Brand core › Visual: the Visual Core (Layer 1, M9). Palette with what each
 * colour is for, fonts, logo, layout grid, motifs, photo style and reference
 * designs, read off the website or set by hand. Every visual reads it, and it
 * downloads as a token file for a designer or another tool.
 */
export default async function VisualPage({ params }: PageProps<"/w/[id]/brand/visual">) {
  const { id } = await params;
  const { scope } = await workspaceScope(id);
  const [visual, assets, pack, projects, ws, proposals] = await Promise.all([
    loadVisualIdentity(scope), listAssets(scope), loadPackForWorkspace(scope), listProjects(scope), getWorkspace(scope),
    listDesignProposals(scope),
  ]);
  // The preview is written in their own words: their name and a real first line.
  const brandName = pack && !pack.displayName.includes("@") ? pack.displayName : ws?.name ?? "Your brand";
  const hook = projects.find((p) => p.firstHook)?.firstHook ?? "Say the specific thing, not the safe thing.";
  return (
    <DocPage
      eyebrow="Brand core · Style guide"
      title="Your"
      accent="hue."
      sub="Colours and what each is for, fonts, layout, motifs and the designs that look like you. Set once; every visual reads them."
      action={<a href={`/w/${id}/brand/visual/tokens`} className={btnClass("secondary", "sm")}><Download size={14} aria-hidden="true" /> Download tokens (JSON)</a>}
    >
      {/* The guide opens with its own tool strip (shortcuts, Save), ruled top and bottom. */}
      <section>
        <StyleGuide tenantId={id} initial={visual} look={cleanLook(visual.core?.look)} references={assets.filter((a) => a.kind === "reference_image").map((a) => ({ id: a.id, url: a.url }))} brandName={brandName} hook={hook} />
      </section>
      {proposals.length ? (
        <section className="border-t border-hairline pt-6 mt-10">
          <p className="label-mono text-ink-faint mb-1">What it has noticed</p>
          <p className="text-sm text-ink-muted mb-4">
            You keep changing these by hand. Say yes and the next piece starts there. Nothing changes until you do.
          </p>
          <ul className="space-y-2">
            {proposals.map((p) => (
              <li key={p.id} className="bg-field rounded-xl px-4 py-3">
                <p className="text-sm">{p.says} <span className="text-ink-faint">Make it your default?</span></p>
                <span className="flex gap-2 mt-3">
                  <form action={decideDesignProposalAction.bind(null, id, p.id, true)}>
                    <button type="submit" className={btnClass("primary", "sm")}>Yes, learn it</button>
                  </form>
                  <form action={decideDesignProposalAction.bind(null, id, p.id, false)}>
                    <button type="submit" className={btnClass("secondary", "sm")}>No, leave it</button>
                  </form>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="border-t border-hairline pt-6 mt-10">
        <p className="label-mono text-ink-faint mb-3">The template kit</p>
        <ul className="flex flex-wrap gap-2">
          {TEMPLATE_KIT.map((t) => (
            <li key={t.key} className="bg-field rounded-xl px-4 py-3 text-sm"><span className="font-medium">{t.label}</span> <span className="text-ink-faint">{t.width}×{t.height}</span></li>
          ))}
        </ul>
      </section>
    </DocPage>
  );
}
