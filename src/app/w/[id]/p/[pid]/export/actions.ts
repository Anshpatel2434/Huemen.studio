"use server";

/**
 * Making the image files.
 *
 * The Visual page already draws each artboard in the browser and hands it
 * over on a click. This is the other case: all of them at once, without
 * anybody sitting there watching, which is what a queued render is for.
 */
import { actionProjectScope } from "@/lib/auth/workspace";
import { enqueueJob, getJob, startWorker } from "@/lib/jobs";
import type { JobView } from "@/lib/jobs/types";
import { canRender } from "@/lib/data/renders";

/** Same shape the other actions answer in. */
type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export async function renderImagesAction(tenantId: string, projectId: string): Promise<Result<{ job: JobView }>> {
  const scope = await actionProjectScope(tenantId, projectId);
  // Said once, plainly, rather than as nine identical failures.
  if (!canRender()) return { ok: false, error: "This server has no browser to render with. Download them from the Visual page instead." };
  const jobId = await enqueueJob(scope, "visual_render", { projectId }, { label: "Making the image files", maxAttempts: 3 });
  startWorker();
  // The job itself, not just its id: the page shows a real record rather than
  // a hand-made stand-in that could drift from the shape the poller returns.
  const job = await getJob(scope, jobId);
  if (!job) return { ok: false, error: "The render was queued but can't be found. Reload the page." };
  return { ok: true, job };
}
