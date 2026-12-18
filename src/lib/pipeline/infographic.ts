/**
 * Making one infographic for a piece (T6).
 *
 * The run is his (07-visual-system/how-visuals-are-made.md): the piece is
 * written, the selector picks the kind, the format card gives the anatomy, the
 * person's tokens give the look, the model fills the shape, and we render it.
 * **Nothing here asks an image model to draw words.**
 *
 * Two of his rules are enforced in code rather than asked for in the prompt,
 * because a model told to be careful about numbers will say that it was:
 *
 *   "The chart is drawn from the real numbers. No numbers, no chart."
 *   "Every number is in facts/ with a source, and the source is on the image."
 *
 * A stat or chart whose figures are not in the piece is refused outright. A
 * made-up number on a designed card is worse than no card: it looks checked.
 *
 * Server-only.
 */
import "server-only";
import { withTenantSession } from "@/db/session";
import { loadBrandContext } from "@/lib/context/context-loader";
import { runTask } from "@/lib/ai";
import { makeInfographic } from "@/lib/ai/tasks";
import type { ProjectScope } from "@/lib/data/projects";
import { KIND_LAYOUT, parseInfographic, unsupportedFigures, type Infographic, type InfographicKind } from "@/lib/visual/infographic";
import { selectVisual, type VisualKind } from "@/lib/visual/selector";

export interface InfographicRun {
  info: Infographic;
  /** Why this kind, in his words, so the person can disagree with a reason. */
  because: string;
}

export async function makeOne(
  scope: ProjectScope,
  itemId: string,
  named?: InfographicKind | null,
): Promise<InfographicRun | { error: string }> {
  const piece = await withTenantSession(scope, async (c) =>
    (
      await c.query<{ hook: string | null; body: string | null; cta: string | null; channel: string; format: string }>(
        `SELECT hook, body, cta, channel, format FROM content_items WHERE id = $1 AND project_id = $2`,
        [itemId, scope.projectId],
      )
    ).rows[0],
  );
  if (!piece) return { error: "That piece is not in this project." };

  const copy = { hook: piece.hook ?? "", body: piece.body ?? "", cta: piece.cta ?? "" };
  const text = [copy.hook, copy.body, copy.cta].filter(Boolean).join("\n\n").trim();
  if (!text) return { error: "There is nothing written yet to draw." };

  // What this project drew recently, newest first: his tie-breaker, "do not
  // use the same kind three times running".
  const recent = await recentKinds(scope, itemId);

  const choice = selectVisual(copy, { named: named ?? null, recent });
  if ("none" in choice) return { error: choice.none };
  // The selector can answer "quote" or "carousel", which are drawn elsewhere.
  if (!isInfographicKind(choice.kind)) {
    return { error: `This piece suits a ${choice.kind === "quote" ? "quote card" : "carousel"}, which the Visual step already makes. ${choice.because}` };
  }

  const context = await loadBrandContext(scope, "en", piece.channel, "check");
  const raw = await runTask(scope, makeInfographic, {
    context,
    taskInput: infographicInput(text, choice.kind, piece.format),
    contentItemId: itemId,
  });

  const info = parseInfographic(raw);
  if (!info) return { error: "The shape that came back was not usable. Try again, or pick a different kind." };

  // His rule 8, measured. The piece and the brand context together are what
  // counts as a real number: a figure on file is as good as one in the copy.
  const missing = unsupportedFigures(info, `${text}\n${context.serialized}`);
  if (missing.length) {
    return {
      error: `${missing.join(", ")} ${missing.length === 1 ? "is not" : "are not"} in the piece or on file, and a number on a card reads as checked. Add it to the piece with its source, or pick a kind that does not print a figure.`,
    };
  }

  return { info, because: choice.because };
}

const isInfographicKind = (k: VisualKind): k is InfographicKind => k !== "quote" && k !== "carousel";

/** The kinds this project drew most recently, newest first. */
async function recentKinds(scope: ProjectScope, exceptItemId: string): Promise<VisualKind[]> {
  return withTenantSession(scope, async (c) =>
    (
      await c.query<{ kind: string }>(
        `SELECT params->'infographic'->>'kind' AS kind
           FROM image_assets
          WHERE project_id = $1 AND content_item_id <> $2 AND params ? 'infographic'
          ORDER BY created_at DESC LIMIT 4`,
        [scope.projectId, exceptItemId],
      )
    ).rows.map((r) => r.kind).filter((k): k is VisualKind => !!k),
  );
}

function infographicInput(text: string, kind: InfographicKind, format: string): string {
  return [
    `Format: ${format}`,
    `Kind: ${kind}`,
    `Layout: ${KIND_LAYOUT[kind]}`,
    "",
    "Piece:",
    text,
  ].join("\n");
}
