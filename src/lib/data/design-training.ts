/**
 * A design system that learns (T7, migration 0035).
 *
 * "It can be trainable, and we can tell them they can train the design
 * system." / "That problem is a fundamental problem: our system is not
 * learning at all." -- 03:21-04:06.
 *
 * Deliberately the same shape as the voice half (lib/data/training): count
 * what a person keeps correcting, and at a threshold offer it back as a
 * proposal they say yes to. Nothing changes behind their back, and the client
 * has one pattern to keep rather than two.
 *
 * What is counted is the DESTINATION of the correction, not the correction:
 * "the type size was set to 110%" four times is sayable back to a person --
 * "make it your default?" -- where "the type size was changed" is not.
 *
 * Server-only.
 */
import "server-only";
import { withTenantSession } from "@/db/session";
import { DEFAULT_TWEAKS, parseDesign, type Tweaks } from "@/lib/visual/design";
import type { WorkspaceScope } from "./projects";

/**
 * How many times before it is offered back. Four, the same as the voice
 * threshold (EDIT_THRESHOLD), and past his own "three times makes a pattern"
 * so a proposal is never made off a run of experiments.
 */
export const DESIGN_THRESHOLD = 4;

/** The tweaks worth learning. Logo size and scrim are per-picture decisions, so they are left out. */
const LEARNABLE = ["scale", "align", "accent", "background"] as const;
type Learnable = (typeof LEARNABLE)[number];

export const TWEAK_LABEL: Record<Learnable, string> = {
  scale: "Type size",
  align: "Alignment",
  accent: "Accent",
  background: "Background",
};

/** A stored value back in words, so a proposal reads like a sentence. */
export function sayValue(kind: string, value: string): string {
  if (kind === "scale") return `${Math.round(Number(value) * 100)}%`;
  if (kind === "align") return value === "center" ? "centred" : "left";
  return value;
}

export function sayProposal(kind: string, value: string, count: number): string {
  const label = TWEAK_LABEL[kind as Learnable] ?? kind;
  return `You have set ${label.toLowerCase()} to ${sayValue(kind, value)} on ${count} pieces.`;
}

/**
 * Record a design someone saved, against the defaults it started from.
 *
 * Only what differs from the default is counted: a person who leaves a tweak
 * alone is not telling us anything, and counting agreement would propose the
 * default back to them.
 */
export async function recordDesignChange(scope: WorkspaceScope, tweaks: Tweaks, defaults: Tweaks = DEFAULT_TWEAKS): Promise<void> {
  const moved = LEARNABLE.filter((k) => String(tweaks[k]) !== String(defaults[k]));
  if (!moved.length) return;
  await withTenantSession(scope, async (c) => {
    for (const kind of moved) {
      await c.query(
        `INSERT INTO design_signals (tenant_id, kind, value, count)
         VALUES ($1, $2, $3, 1)
         ON CONFLICT (tenant_id, kind, value) DO UPDATE
           SET count = design_signals.count + 1,
               updated_at = now(),
               status = CASE
                 WHEN design_signals.status = 'counting' AND design_signals.count + 1 >= $4 THEN 'proposed'
                 ELSE design_signals.status END`,
        [scope.tenantId, kind, String(tweaks[kind]), DESIGN_THRESHOLD],
      );
    }
  });
}

export interface DesignProposal {
  id: string;
  kind: string;
  value: string;
  count: number;
  /** The proposal as a sentence, ready to put on a card. */
  says: string;
}

export async function listDesignProposals(scope: WorkspaceScope): Promise<DesignProposal[]> {
  return withTenantSession(scope, async (c) => {
    const rows = (
      await c.query<{ id: string; kind: string; value: string; count: number }>(
        `SELECT id, kind, value, count FROM design_signals
          WHERE status = 'proposed' ORDER BY count DESC, updated_at DESC LIMIT 6`,
      )
    ).rows;
    return rows.map((r) => ({ ...r, says: sayProposal(r.kind, r.value, r.count) }));
  });
}

/**
 * The person's answer. Yes writes the value into their workspace defaults, so
 * the next piece starts there; no leaves the row behind as `declined`, so the
 * same correction does not come back the moment it happens once more.
 *
 * The write lands on `visual_identities.core.defaults`, beside `core.tokens`:
 * jsonb, which migration 0016 chose so the shape could grow without a
 * migration for every field.
 */
export async function decideDesignProposal(scope: WorkspaceScope, id: string, accept: boolean): Promise<boolean> {
  return withTenantSession(scope, async (c) => {
    const row = (
      await c.query<{ kind: string; value: string }>(
        `UPDATE design_signals SET status = $2, updated_at = now()
          WHERE id = $1 AND status = 'proposed' RETURNING kind, value`,
        [id, accept ? "applied" : "declined"],
      )
    ).rows[0];
    if (!row) return false;
    if (!accept) return true;
    // Numbers stay numbers in the stored defaults; everything else is a
    // word. JSON.stringify gives each its right jsonb literal, so a scale
    // reads back as 1.1 and an alignment as "center".
    const value: number | string = row.kind === "scale" ? Number(row.value) : row.value;
    if (row.kind === "scale" && !Number.isFinite(value as number)) return true;
    // jsonb_set creates only the LAST element of the path, so with no
    // `defaults` object to nest into it returns the row unchanged and the
    // answer is silently lost (caught by the smoke, 18 December). The parent
    // is made first.
    const written = await c.query(
      `UPDATE visual_identities
          SET core = jsonb_set(
                CASE WHEN COALESCE(core, '{}'::jsonb) ? 'defaults'
                     THEN COALESCE(core, '{}'::jsonb)
                     ELSE COALESCE(core, '{}'::jsonb) || '{"defaults":{}}'::jsonb END,
                ARRAY['defaults', $1::text], $2::jsonb, true),
              updated_at = now()`,
      [row.kind, JSON.stringify(value)],
    );
    // No visual identity yet means there is nowhere to keep the answer. Say
    // so rather than reporting a change that did not happen.
    return (written.rowCount ?? 0) > 0;
  });
}

/**
 * The defaults this workspace has been trained to, over the house ones.
 *
 * Read when a piece gets its first visual set, which is what makes an accepted
 * proposal mean anything: without this, "applied" writes a value nothing ever
 * reads. A piece that already has a design keeps it -- training changes where
 * the next piece starts, never what is already drawn.
 */
export async function learnedTweaks(scope: WorkspaceScope): Promise<Tweaks> {
  const stored = await withTenantSession(scope, async (c) =>
    (
      await c.query<{ defaults: unknown }>(
        `SELECT core->'defaults' AS defaults FROM visual_identities
          WHERE core ? 'defaults' ORDER BY updated_at DESC LIMIT 1`,
      )
    ).rows[0]?.defaults,
  );
  if (!stored || typeof stored !== "object") return DEFAULT_TWEAKS;
  // parseDesign does the clamping and the vetting; this only has to hand it
  // the right shape, so a junk stored value cannot reach an artboard.
  return parseDesign({ tweaks: { ...DEFAULT_TWEAKS, ...(stored as Record<string, unknown>) } }).tweaks;
}
