/**
 * Brand home: the workspace's front door. Kept deliberately plain -- a title,
 * the one nudge that matters right now (finish setup, the welcome, a
 * re-measure), and the recent work. Everything else a dashboard used to stack
 * here -- what to write next, what's planned, saved ideas, the brand core, this
 * month's usage -- lives one click away in the sidebar (Create, Plan, Brand
 * core, Usage). The home reads like a files list, not a cockpit.
 *
 * The full file browser (filters, grid/list, every project) is the library,
 * one click away at `?view=all`.
 */
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Alert, EmptyState } from "@/components/ui";
import { btnClass } from "@/components/btn";
import { STAGE_LABEL, stageIndex } from "@/lib/projects/stages";
import type { CoreCardFacts } from "@/lib/voice/core-card";
import { HomeActions, NewProjectButton } from "./home-actions";
import { GatePill, ago, type Project } from "./project-bits";
import { GettingStarted } from "./getting-started";
import type { GuideSection } from "@/lib/data/getting-started";

export interface BrandHomeProps {
  tenantId: string;
  workspaceName: string;
  now: number;
  projects: Project[];
  core: CoreCardFacts | null;
  /** The format suggestions start in (the person's first platform). */
  format: string | null;
  ideas: { id: string; rawText: string; pillarName: string | null }[];
  upcoming: { id: string; date: string; topic: string | null; pillarName: string | null }[];
  usage: { text: number; images: number; textCap: number | null; imageCap: number | null; resets: string };
  showWhatsNew: boolean;
  setupStep: number | null;
  rescanDays: number | null;
  justFinished: boolean;
  /** Getting started, once onboarding is done; `open` shows the window on arrival. */
  guide?: { sections: GuideSection[]; open: boolean } | null;
}

const Eyebrow = ({ children }: { children: React.ReactNode }) => <p className="label-mono text-ink-faint">{children}</p>;

export function BrandHome(props: BrandHomeProps) {
  const { tenantId, workspaceName, now, projects } = props;
  const recent = projects.slice(0, 9);
  const base = `/w/${tenantId}`;

  return (
    <div className="absolute inset-0 overflow-y-auto">
      <div className="page pt-8 pb-16 flex flex-col gap-8">
        <header className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <div className="flex-1 min-w-[16ch]">
            <h1 className="text-3xl">Write the <span className="serif-accent">next one.</span></h1>
          </div>
          {/* One window greets you at a time: the guide wins, and What's new
              waits for the next visit rather than stacking underneath it. */}
          <HomeActions
            tenantId={tenantId}
            projects={projects.map((p) => ({ id: p.id, name: p.name }))}
            showWhatsNew={props.showWhatsNew && !props.justFinished && !props.guide?.open}
          />
        </header>

        {/* The one thing that needs doing right now, if anything does. */}
        {props.justFinished && (
          <Alert tone="success" title="You're set up." action={<Link href={`${base}/create`} className={btnClass("primary", "sm")}>Write the next one</Link>}>
            Your voice is in every piece from here. Start your first below.
          </Alert>
        )}
        {props.guide && <GettingStarted tenantId={tenantId} sections={props.guide.sections} open={props.guide.open} />}
        {props.setupStep != null && (
          <Alert tone="info" title="Set up your voice" action={<Link href={`${base}/onboarding`} className={btnClass("primary", "sm")}>{props.setupStep > 0 ? "Carry on" : "Start"}</Link>}>
            Step {props.setupStep + 1} of 7. Until it&apos;s done, drafts won&apos;t sound much like you.
          </Alert>
        )}
        {props.rescanDays != null && props.setupStep == null && (
          <Alert tone="info" action={<Link href={`${base}/brand/voice?preview=1#remeasure`} className={btnClass("secondary", "sm")}>See what would change</Link>}>
            It&apos;s been {props.rescanDays} days since we measured your writing, and you&apos;ve published since. A fresh look keeps drafts close to how you sound now.
          </Alert>
        )}

        <section className="flex flex-col gap-4" aria-labelledby="recent-h">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="recent-h" className="text-xl">Recent pieces</h2>
            <Link href={`${base}?view=all`} className={btnClass("ghost", "sm")}>Open the library <ArrowRight size={15} aria-hidden="true" /></Link>
          </div>
          {recent.length === 0 ? (
            <div className="hu-card">
              <EmptyState title="Nothing written yet" sub="Start a project and it goes from idea to copy to visuals. Everything you make shows up here." action={<NewProjectButton tenantId={tenantId} />} />
            </div>
          ) : (
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {recent.map((p) => (
                <li key={p.id} className="min-w-0">
                  <Link href={`${base}/p/${p.id}`} className="hu-lift group h-full flex flex-col bg-paper border border-hairline rounded-md overflow-hidden">
                    <span className="flex-1 flex flex-col gap-3 p-5">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                        <span className="label-mono text-ink-faint truncate">{stageIndex(p.stage) + 1} · {STAGE_LABEL[p.stage]}</span>
                        <span className="shrink-0"><GatePill p={p} /></span>
                      </span>
                      <span className={`text-base leading-snug line-clamp-3 ${p.firstHook ? "font-medium" : "text-ink-muted"}`}>
                        {p.firstHook ?? (p.niche ? `For ${p.niche}` : "No copy yet. Open it to write the first draft.")}
                      </span>
                      <span className="mt-auto flex items-center gap-2 text-sm text-ink-faint min-w-0">
                        <span className="truncate text-ink-muted">{p.name}</span>
                        <span aria-hidden="true">·</span>
                        <span className="shrink-0">{ago(p.updatedAt, now)}</span>
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <Eyebrow>{projects.length} project{projects.length === 1 ? "" : "s"} in {workspaceName}</Eyebrow>
      </div>
    </div>
  );
}
