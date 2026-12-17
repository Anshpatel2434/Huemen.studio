"use client";

/**
 * "Make the files" — the whole set at once.
 *
 * The Visual page still draws each artboard in the browser and hands it over
 * instantly on a click, which is the better answer when you are looking at
 * one and want it now. This is for the other case: every image at once,
 * without waiting on the page, which is what the queue is for.
 *
 * JobStatus does the watching, the Try again and the refresh when it lands,
 * so there is nothing to invent here beyond starting it.
 */
import { useState, useTransition } from "react";
import { Alert } from "@/components/ui";
import { btnClass } from "@/components/btn";
import { JobStatus } from "@/components/job-status";
import type { JobView } from "@/lib/jobs/types";
import { renderImagesAction } from "./actions";

export function RenderImages({ tenantId, projectId, job, count }: { tenantId: string; projectId: string; job: JobView | null; count: number }) {
  const [started, setStarted] = useState<JobView | null>(job);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // A job already running is the one to show: starting a second would render
  // the same set twice.
  const live = started && (started.status === "queued" || started.status === "running");

  return (
    <div className="px-5 pb-5">
      {!live && (
        <button
          type="button"
          className={btnClass("secondary", "sm")}
          disabled={pending || count === 0}
          onClick={() =>
            start(async () => {
              setError(null);
              const r = await renderImagesAction(tenantId, projectId);
              if (r.ok) setStarted(r.job);
              else setError(r.error);
            })
          }
        >
          {pending ? "Starting…" : started ? "Make them again" : "Make the files here"}
        </button>
      )}
      {error && <Alert className="mt-3">{error}</Alert>}
      {started && <div className="mt-3"><JobStatus key={started.id} tenantId={tenantId} initial={started} /></div>}
    </div>
  );
}
