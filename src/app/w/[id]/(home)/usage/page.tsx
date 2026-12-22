import { workspaceScope } from "@/lib/auth/workspace";
import { loadUsage } from "@/lib/data/insights";
import { DocPage } from "@/components/doc-page";
import { Badge, Meter } from "@/components/ui";

export const metadata = { title: "Usage" };

export default async function UsagePage({ params }: PageProps<"/w/[id]/usage">) {
  const { id } = await params;
  const { scope, session } = await workspaceScope(id);
  const u = await loadUsage(scope);
  // Model names and timings help an admin or coach; to a client they are noise.
  const staff = session.role !== "client";
  const max = Math.max(1, ...u.daily.map((d) => d.n));
  const capPct = u.caps.textHard ? Math.round((u.textThisMonth / u.caps.textHard) * 100) : null;
  const reset = new Date();
  reset.setMonth(reset.getMonth() + 1, 1);
  const resetLabel = reset.toLocaleDateString("en-GB", { day: "numeric", month: "long" });

  const stats: [string, string][] = [
    ["Text generations", String(u.textThisMonth)],
    ["Images", String(u.imagesThisMonth)],
    // Failed-call and active-user counts help an admin; to a client they are a row of zeros.
    ...(staff
      ? ([["Failed calls", String(u.errorsThisMonth)], ["Active users", String(u.activeUsers)]] as [string, string][])
      : []),
    ["Last activity", u.lastActivity ? new Date(u.lastActivity).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "–"],
  ];
  const statCols = staff ? "md:grid-cols-5" : "md:grid-cols-3";

  return (
    <DocPage back={`/w/${id}`} backLabel="Projects" eyebrow="Usage" title="Usage" accent="this month." sub="Every draft, check, rewrite and suggestion counts here. Your coach or admin sets the monthly limit." width={1000}>
      <div className="border-t border-hairline pt-6">
        <div className={`grid grid-cols-2 ${statCols} gap-4`}>
          {stats.map(([k, v]) => (
            <div key={k}>
              <p className="text-xs text-ink-muted">{k}</p>
              <p className="text-xl mt-1 tabular-nums">{v}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-4 border-t border-hairline pt-6">
        <div className="flex items-center justify-between">
          <p className="font-medium">Generations · last 14 days</p>
          <span className="text-xs text-ink-faint">peak {max}</span>
        </div>
        <div className="mt-5 h-40 flex items-end gap-1.5">
          {u.daily.map((d, i) => {
            // Ink carries the series; the accent marks only today's bar.
            const today = i === u.daily.length - 1;
            return (
              <div key={d.day} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group">
                <span className="text-xs text-ink-faint opacity-0 group-hover:opacity-100 tabular-nums">{d.n}</span>
                <div className={`w-full rounded-t-xs transition-all group-hover:brightness-110 ${today ? "bg-accent" : "bg-ink"}`} style={{ height: `${(d.n / max) * 100}%`, minHeight: d.n ? 3 : 1, opacity: d.n ? 1 : 0.2 }} />
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex justify-between text-xs text-ink-faint"><span>{u.daily[0]?.day}</span><span>{u.daily[u.daily.length - 1]?.day}</span></div>
      </div>

      <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4 pb-10">
        <div className="border-t border-hairline pt-6">
          <p className="font-medium">Caps</p>
          {u.caps.textHard || u.caps.textSoft ? (
            <div className="mt-4">
              <div className="flex justify-between text-sm mb-1.5"><span>Text</span><span className="tabular-nums">{u.textThisMonth} / {u.caps.textHard ?? "∞"}</span></div>
              <Meter value={capPct ?? 0} tone={capPct !== null && u.caps.textSoft && u.textThisMonth >= u.caps.textSoft ? "accent" : "ink"} />
              <p className="text-xs text-ink-faint mt-2">Soft warning at {u.caps.textSoft ?? "–"}, hard stop at {u.caps.textHard ?? "–"}. Resets {resetLabel}.</p>
            </div>
          ) : (
            <p className="text-sm text-ink-muted mt-2">No caps set for this workspace. Admins set a soft warning and a hard stop per workspace. Usage resets {resetLabel}.</p>
          )}
        </div>
        <div className="border-t border-hairline pt-6">
          <p className="font-medium">Recent calls</p>
          {u.recent.length === 0 ? (
            <p className="text-sm text-ink-muted mt-2">No generations yet.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {u.recent.map((r, i) => (
                <li key={i} className="flex items-center gap-2 text-sm">
                  <Badge tone={r.status === "ok" ? "ok" : "accent"}>{r.status}</Badge>
                  <span className="capitalize">{r.kind}</span>
                  <span className="text-ink-faint truncate flex-1">{staff ? r.model : ""}</span>
                  {staff && <span className="text-ink-faint tabular-nums">{r.latencyMs ?? "–"} ms</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </DocPage>
  );
}
