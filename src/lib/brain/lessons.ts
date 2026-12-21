/**
 * Lessons (shelf 11): what a real job taught, kept per workspace.
 *
 * The diagram's last pipeline step is "Ship and log -- to history/ and
 * Lessons", and until now only history was written: a piece shipped and
 * nothing was learned from it. This closes that loop. A lesson is written when
 * a piece ships, and the most recent few are read back into the next write so
 * the brain carries forward what the last jobs showed.
 *
 * Where they live. A lesson is "from real jobs" -- this workspace's jobs -- so
 * it is stored with the workspace's own tenant_id, not in the shared System
 * Brain (which carries no client's work). The schema already allows a per-
 * workspace brain file (migration 0032: "room for a workspace's own file
 * later"); this is the first thing that writes one.
 *
 * What a lesson holds is deliberately plain for a first cut: the job that
 * shipped, dated, and that the facts check passed. The content is structured,
 * not model-written, so it costs nothing and cannot be flaky -- the same stance
 * the ship gate takes. Distilling a sharper craft lesson from a job is a later
 * pass, and a human (or the Librarian) can rewrite these in place by path.
 *
 * Server-only.
 */
import "server-only";
import { createHash } from "node:crypto";
import { withTenantSession, type SessionScope } from "@/db/session";

export interface LessonInput {
  /** The shipped content item, so a re-ship updates rather than duplicates. */
  itemId: string;
  /** The platform the piece was for, e.g. "linkedin". */
  channel: string;
  /** The recipe that ran, if one did. */
  recipe: string | null;
  topic: string | null;
}

export interface RecentLesson {
  path: string;
  title: string;
  body: string;
}

/** YYYY-MM-DD, the way the other `last checked` dates read. */
export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** The shelf lessons live on, matched by the loader to read them back. */
export const LESSON_SHELF = "11-lessons";

export interface LessonRecord {
  path: string;
  title: string;
  body: string;
  labels: Record<string, string>;
}

/**
 * The lesson a shipped piece becomes -- pure, so it can be held to a string
 * without a database. The importer writes bytes; this decides what one job's
 * lesson reads as, and the write below only persists it.
 */
export function lessonRecord(input: LessonInput, date = today()): LessonRecord {
  const recipeLine = input.recipe
    ? `It ran the ${input.recipe} recipe.`
    : "No recipe fitted; it was written from the format card.";
  const topicLine = input.topic ? ` Topic: ${input.topic}.` : "";
  return {
    path: `${LESSON_SHELF}/${date}-${input.itemId}.md`,
    title: `A ${input.channel} piece shipped — ${date}`,
    body: `A ${input.channel} piece shipped clean — the facts check passed. ${recipeLine}${topicLine}`,
    labels: { Shelf: LESSON_SHELF, Kind: "lesson", Channel: input.channel, Date: date, ...(input.recipe ? { Recipe: input.recipe } : {}) },
  };
}

/**
 * Write a lesson for a piece that just shipped.
 *
 * No-op without a workspace: a lesson is a workspace's own, and there is
 * nothing to learn into the shared brain here. Idempotent on the item, so
 * re-shipping the same piece reconciles its one lesson rather than piling up.
 */
export async function writeLesson(scope: SessionScope, input: LessonInput): Promise<void> {
  if (!scope.tenantId) return;
  const rec = lessonRecord(input);
  const checksum = createHash("sha256").update(`${rec.path}\n${rec.body}`).digest("hex");

  await withTenantSession(scope, async (c) => {
    await c.query(
      `INSERT INTO brain_files (tenant_id, path, title, shelf, kind, body, labels, checksum)
       VALUES ($1, $2, $3, '11-lessons', 'lesson', $4, $5, $6)
       ON CONFLICT (COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid), path)
       DO UPDATE SET title = EXCLUDED.title, body = EXCLUDED.body,
         labels = EXCLUDED.labels, checksum = EXCLUDED.checksum, imported_at = now()`,
      [scope.tenantId, rec.path, rec.title, rec.body, JSON.stringify(rec.labels), checksum],
    );
  });
}

/**
 * The most recent lessons this workspace has, newest first.
 *
 * Recency is the relevance: these are read back into the next write so it
 * carries what the last jobs showed, and the cap keeps the load lean the way
 * the brain's own load-order rule asks (`a lean load writes better`).
 */
export async function recentLessons(scope: SessionScope, limit = 3): Promise<RecentLesson[]> {
  if (!scope.tenantId) return [];
  return withTenantSession(scope, async (c) =>
    (
      await c.query<RecentLesson>(
        `SELECT path, title, body FROM brain_files
           WHERE tenant_id = app_current_tenant() AND shelf = $2
           ORDER BY imported_at DESC LIMIT $1`,
        [limit, LESSON_SHELF],
      )
    ).rows,
  );
}
