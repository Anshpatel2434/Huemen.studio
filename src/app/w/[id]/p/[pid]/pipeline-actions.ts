"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actionProjectScope } from "@/lib/auth/workspace";
import { deleteInfographic, deleteVisuals, generateVisuals, saveDesign, saveInfographic } from "@/lib/data/pipeline";
import { makeOne } from "@/lib/pipeline/infographic";
import { userMessage } from "@/lib/ai/errors";
import { parseInfographic, type InfographicKind } from "@/lib/visual/infographic";
import { parseDesign, type Design } from "@/lib/visual/design";
import { recordDesignChange } from "@/lib/data/design-training";
import { getProject } from "@/lib/data/projects";
import { stageIndex } from "@/lib/projects/stages";

async function ctx(fd: FormData) {
  const t = String(fd.get("tenantId"));
  const p = String(fd.get("projectId"));
  const scope = await actionProjectScope(t, p);
  const project = await getProject(scope, p);
  return { scope, project, base: `/w/${t}/p/${p}` };
}

/** Layout choice and live tweaks for one piece's visuals (and its scheme, when given). */
export async function saveDesignAction(tenantId: string, projectId: string, contentItemId: string, design: Design, scheme?: number): Promise<boolean> {
  const scope = await actionProjectScope(tenantId, projectId);
  const ok = await saveDesign(scope, contentItemId, design, scheme);
  // Count what they moved away from the defaults, so the design system can
  // learn (T7). Saving the design is the point of the call: a failure to
  // count must never lose the save.
  if (ok) {
    try {
      await recordDesignChange(scope, parseDesign(design).tweaks);
    } catch (e) {
      console.error("design signal not recorded", e);
    }
  }
  revalidatePath(`/w/${tenantId}/p/${projectId}/visual`);
  return ok;
}

/** Remove one piece's visuals from the Visual step. Its copy is untouched. */
export async function deleteVisualsAction(tenantId: string, projectId: string, contentItemId: string): Promise<void> {
  const scope = await actionProjectScope(tenantId, projectId);
  await deleteVisuals(scope, contentItemId);
  revalidatePath(`/w/${tenantId}/p/${projectId}`, "layout");
}

/** Visuals: build the visual set from the drafts. */
export async function generateVisualsAction(fd: FormData): Promise<void> {
  const { scope, project, base } = await ctx(fd);
  if (!project || stageIndex(project.stage) < stageIndex("content")) redirect(`${base}/content`);
  const n = await generateVisuals(scope, {
    scheme: Math.max(0, Number(fd.get("scheme") ?? 0)),
    approvedOnly: fd.get("approvedOnly") === "on",
  });
  revalidatePath(base, "layout");
  redirect(`${base}/visual?generated=${n}`);
}

/**
 * Make one infographic for a piece (T6). The kind is chosen by the selector
 * unless the person named one -- his card says not to run the selector then.
 */
export async function makeInfographicAction(
  tenantId: string,
  projectId: string,
  contentItemId: string,
  kind?: InfographicKind | null,
): Promise<{ error?: string; because?: string }> {
  const scope = await actionProjectScope(tenantId, projectId);
  let out;
  try {
    out = await makeOne(scope, contentItemId, kind ?? null);
  } catch (e) {
    return { error: userMessage(e) };
  }
  if ("error" in out) return { error: out.error };
  await saveInfographic(scope, contentItemId, out.info, 0);
  revalidatePath(`/w/${tenantId}/p/${projectId}/visual`);
  return { because: out.because };
}

/** An edit to the parts, made by hand on the canvas. */
export async function saveInfographicAction(
  tenantId: string,
  projectId: string,
  contentItemId: string,
  info: unknown,
): Promise<{ error?: string }> {
  const scope = await actionProjectScope(tenantId, projectId);
  const clean = parseInfographic(info);
  if (!clean) return { error: "That infographic has no title, or nothing in it." };
  await saveInfographic(scope, contentItemId, clean, 0);
  revalidatePath(`/w/${tenantId}/p/${projectId}/visual`);
  return {};
}

/** Take a piece's infographic away. */
export async function deleteInfographicAction(tenantId: string, projectId: string, contentItemId: string): Promise<void> {
  const scope = await actionProjectScope(tenantId, projectId);
  await deleteInfographic(scope, contentItemId);
  revalidatePath(`/w/${tenantId}/p/${projectId}/visual`);
}
