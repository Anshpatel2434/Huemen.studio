/**
 * Stage one: pick the recipe and the format.
 *
 * The format is ours and known. The recipe is his, and choosing it is the
 * judgement `08-playbooks` is written for: each recipe states when it is for
 * and when it is not, in prose, so the candidates go to the model with their
 * own conditions attached (lib/ai/tasks recipeSelector).
 *
 * Server-only.
 */
import "server-only";
import { withTenantSession } from "@/db/session";
import { loadBrandContext } from "@/lib/context/context-loader";
import type { WorkspaceScope } from "@/lib/data/projects";
import { runTask } from "@/lib/ai";
import { recipeSelector } from "@/lib/ai/tasks";
import { FORMAT_CARD } from "@/lib/brain/select";
import { formatIsDocument } from "@/lib/content/formats";

export interface RecipeCandidate {
  path: string;
  title: string;
  covers: string | null;
  useWhen: string | null;
  dontUseWhen: string | null;
}

export interface Selection {
  format: string;
  /** The recipe his brain holds for this job, when one fits. */
  recipe: string | null;
  /** One line: which, and on what condition. Shown and logged. */
  why: string;
}

/**
 * The recipes that could apply, narrowed by platform before the model sees
 * them.
 *
 * A LinkedIn job is not shown the outreach recipe. This is not an optimisation
 * -- it is the same "read only what the job needs" the load order asks for,
 * one stage earlier.
 */
export async function recipeCandidates(scope: WorkspaceScope, format: string): Promise<RecipeCandidate[]> {
  const rows = await withTenantSession(scope, async (c) =>
    (
      await c.query<RecipeCandidate>(
        `SELECT path, title, covers, use_when AS "useWhen", dont_use_when AS "dontUseWhen"
           FROM brain_files
          WHERE tenant_id IS NULL AND kind = 'recipe'
          ORDER BY path`,
      )
    ).rows,
  );
  // His recipe paths carry the platform: linkedin-point-of-view-post. Where a
  // format has no platform word in common with any recipe, every recipe is a
  // candidate rather than none, because narrowing to nothing would silently
  // turn "which recipe" into "no recipe".
  const platform = format.split("_")[0];
  const narrowed = rows.filter((r) => r.path.includes(platform));
  if (narrowed.length) return narrowed;
  // ...except for a document. Every recipe he has written is for a post or an
  // audit, so asking which of them fits a proposal has one answer, and it
  // cost a strong-model call to hear it: asked four times on 17 December for
  // a guide, a proposal, a case study and a business document, the selector
  // said "no recipe" four times. The format card carries the instruction for
  // these instead. The moment he writes a recipe whose path names one of
  // them, this narrows to it and the selector runs again.
  return formatIsDocument(format) ? [] : rows;
}

/**
 * The recipe for this job, or none with a reason.
 *
 * No recipe is a working answer, not an error: the format card still carries
 * the instruction (docs/format-map.md), and the piece is written without a
 * recipe rather than under one whose conditions it does not meet.
 */
export async function selectRecipe(
  scope: WorkspaceScope,
  input: { format: string; topic?: string | null; notes?: string | null },
): Promise<Selection> {
  const card = FORMAT_CARD[input.format];
  const candidates = await recipeCandidates(scope, input.format);
  if (candidates.length === 0) {
    return {
      format: input.format,
      recipe: null,
      why: formatIsDocument(input.format)
        ? "his recipes are all for posts and audits, so the format card carries the instruction."
        : "His brain holds no recipes, so the format card carries the instruction.",
    };
  }

  const { recipe, why } = await runTask(scope, recipeSelector, {
    // The conditions are about the person, not the topic: "the foundation is
    // missing a position", "a card in the story bank marked may be told". So
    // the choice is made against their own context, through the one builder
    // (INV-2) like every other call. Without the method: choosing which
    // method to load is not a job the method can help with.
    context: await loadBrandContext(scope, "en", input.format.split("_")[0], "check"),
    taskInput: selectorInput(input, candidates, card),
    // The strong route, and measured rather than assumed. The cheap model
    // was tried here on 17 December: asked for a post about a meeting where
    // a client raised something, it chose the story recipe and quoted that
    // recipe's own condition -- "a card in the story bank marked may be
    // told" -- which was not true. That is the one failure this stage exists
    // to prevent: a condition laundered into a reason. The choice is a
    // judgement about whether conditions are met, so it is worth a call.
  });
  // Only a path he actually has. A selector that invents one would send the
  // loader hunting for a file and report a gap in his brain that is ours.
  const chosen = candidates.find((c) => c.path === recipe.trim());
  if (!chosen) {
    return {
      format: input.format,
      recipe: null,
      why: recipe.trim() ? `No recipe used: the selector named "${recipe.trim()}", which his brain does not hold.` : why || "No recipe fits this job.",
    };
  }
  return { format: input.format, recipe: chosen.path, why };
}

function selectorInput(
  input: { format: string; topic?: string | null; notes?: string | null },
  candidates: RecipeCandidate[],
  card: string | undefined,
): string {
  const lines = [`Format: ${input.format}`];
  if (card) lines.push(`Format card: ${card}`);
  if (input.topic?.trim()) lines.push(`Topic: ${input.topic.trim()}`);
  if (input.notes?.trim()) lines.push(`What the person said: ${input.notes.trim()}`);
  lines.push("", "Candidates:");
  for (const c of candidates) {
    lines.push(`- ${c.path} — ${c.title}`);
    if (c.covers?.trim()) lines.push(`  Covers: ${c.covers.trim()}`);
    if (c.useWhen?.trim()) lines.push(`  Use when: ${c.useWhen.trim()}`);
    if (c.dontUseWhen?.trim()) lines.push(`  Don't use when: ${c.dontUseWhen.trim()}`);
  }
  return lines.join("\n");
}
