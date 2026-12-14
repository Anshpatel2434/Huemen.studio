/**
 * Small pieces the library and Brand home both show for a project: its voice
 * band pill and "edited 3 days ago". No hooks, so either side can render them.
 */
import type { Stage } from "@/lib/projects/stages";

export type Project = {
  id: string; name: string; stage: Stage; updatedAt: string; createdAt: string; completeness: number; niche: string | null;
  palette: string[]; pillarCount: number; contentCount: number; firstHook: string | null; starred: boolean;
  format: string | null; contentStatus: string | null;
  voiceGate: "pass" | "fail" | null;
};

export const STATUS_LABEL: Record<string, string> = { none: "No copy yet", draft: "Draft", edited: "Edited", approved: "Approved" };
export const GATE_LABEL: Record<string, string> = { pass: "Clear", fail: "Needs fixing", unchecked: "Not checked" };
const GATE_TONE: Record<string, string> = {
  pass: "bg-ok-soft text-ok", fail: "bg-warn-soft text-warn", unchecked: "bg-ground text-ink-faint",
};

/**
 * The card says whether the piece is clear or needs fixing. It used to say a
 * number out of a hundred, which the client's own rules forbid: a score hides
 * which thing is wrong. What is wrong is on the piece, named, where it can be
 * fixed. (14 December.)
 */
export function GatePill({ p }: { p: Project }) {
  if (!p.contentStatus) return null;
  const g = p.voiceGate ?? "unchecked";
  return (
    <span className={`label-mono inline-flex items-center gap-1.5 h-5 px-2 rounded-full shrink-0 ${GATE_TONE[g]}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden="true" />
      {GATE_LABEL[g]}
    </span>
  );
}

export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(1, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60); if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24); if (d < 30) return `${d} day${d === 1 ? "" : "s"} ago`;
  const mo = Math.round(d / 30); return mo < 12 ? `${mo} month${mo === 1 ? "" : "s"} ago` : `${Math.round(mo / 12)} year ago`;
}
