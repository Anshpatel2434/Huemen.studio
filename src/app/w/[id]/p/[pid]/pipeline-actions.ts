"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actionProjectScope } from "@/lib/auth/workspace";
import { deleteVisuals, generateVisuals, saveDesign } from "@/lib/data/pipeline";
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
