/**
 * Fetching the brain files one run needs.
 *
 * `select` decides what; this reads it. The two are apart so the deciding can
 * be held to a string in a test without a database, and so the rule that
 * governs the choosing (`01-operating-rules/load-order.md`) lives in one file
 * rather than being spread through SQL.
 *
 * What comes back goes to the one context builder (INV-2). No module stitches
 * the brain into a prompt itself.
 *
 * Server-only.
 */
import "server-only";
import { withTenantSession, type SessionScope } from "@/db/session";
import { drillsNamedIn, selectBrain, type BrainIndexEntry, type BrainTask, type Gap } from "./select";
import { recentLessons } from "./lessons";

/** Lessons ride into writing and rewriting, not into a check or a reply. */
const LEARNS: BrainTask[] = ["write", "rewrite"];
/** How many recent lessons one run carries. Lean on purpose (load-order rule). */
const LESSON_LIMIT = 3;

/** This workspace's recent lessons, as files the brain hands over. */
async function lessonFiles(scope: SessionScope, task: BrainTask): Promise<LoadedBrainFile[]> {
  if (!LEARNS.includes(task)) return [];
  const lessons = await recentLessons(scope, LESSON_LIMIT);
  return lessons.map((l) => ({
    path: l.path,
    title: l.title,
    kind: "lesson",
    why: "a recent job",
    useWhen: null,
    dontUseWhen: null,
    body: l.body,
  }));
}

export interface LoadedBrainFile {
  path: string;
  title: string;
  kind: string;
  /** Why it is in this load, from the selector. */
  why: string;
  useWhen: string | null;
  dontUseWhen: string | null;
  body: string;
}

export interface LoadedBrain {
  files: LoadedBrainFile[];
  /** Named by the job, not held by the brain. Carried, never filled in. */
  gaps: Gap[];
  /**
   * Held by the brain, left out of this run to keep it lean.
   *
   * Apart from `gaps` on purpose. A file the brain has not got and a file we
   * chose not to send are different facts about a piece, and the first is the
   * one the load-order rule is about. Calling both a gap would tell the model
   * the brain is missing drills it actually has.
   */
  trimmed: string[];
}

export interface LoadBrainInput {
  task: BrainTask;
  format?: string | null;
  recipe?: string | null;
  /** Stop past this many characters of body. */
  budget?: number;
}

/**
 * How much method one run may carry, in characters of body.
 *
 * Measured rather than picked: a point-of-view post for LinkedIn comes to
 * about 42,800 characters -- the house rule, the recipe, the format card and
 * the fifteen drills the recipe names -- which is roughly eleven thousand
 * tokens. That is what "the drills the recipe names" costs, and it is still
 * nothing like the whole craft shelf, which is 37 drills. A budget under it
 * does not make the load lean; it makes it arbitrary, dropping whichever
 * drills happen to come last in the recipe.
 */
export const DEFAULT_BUDGET = 48_000;

/**
 * The shared brain's index: every file's labels, without the bodies.
 *
 * Read from a tenant session like everything else. The System Brain rows are
 * `tenant_id IS NULL` and readable by every workspace (migration 0032), which
 * is how generation reaches them at all.
 */
export async function brainIndex(scope: SessionScope): Promise<BrainIndexEntry[]> {
  return withTenantSession(scope, async (c) =>
    (
      await c.query<BrainIndexEntry>(
        `SELECT path, kind, shelf, title FROM brain_files
          WHERE tenant_id IS NULL ORDER BY path`,
      )
    ).rows,
  );
}

/** The files a run needs, in the order the rule gives. */
export async function loadBrain(scope: SessionScope, input: LoadBrainInput): Promise<LoadedBrain> {
  const index = await brainIndex(scope);
  const lessons = await lessonFiles(scope, input.task);
  if (index.length === 0) {
    // Said plainly rather than generating as though the brain were there:
    // every piece would be built from the brief alone and nothing would say so.
    // The workspace's own lessons still ride, if it has any -- they are its
    // jobs, not the shared brain, and do not depend on an import having run.
    return { files: lessons, trimmed: [], gaps: [{ what: "the System Brain", lacks: "no craft, rules or format cards are in this run; nothing has been imported" }] };
  }

  const chosen = selectBrain(index, input);
  const gaps = [...chosen.gaps];
  const wanted = chosen.files.map((f) => f.path);
  const why = new Map(chosen.files.map((f) => [f.path, f.why]));

  // The recipe's own drills, resolved after it is read: the names are in its
  // body, so they cannot be known before the fetch.
  if (input.recipe && wanted.includes(input.recipe)) {
    const recipe = await bodies(scope, [input.recipe]);
    const body = recipe[0]?.body ?? "";
    const { paths, missing } = drillsNamedIn(body, index);
    for (const p of paths) {
      if (!why.has(p)) {
        why.set(p, "a drill the recipe names");
        wanted.push(p);
      }
    }
    for (const m of missing) gaps.push({ what: m, lacks: "a step of the recipe has no drill behind it" });
  }

  const rows = await bodies(scope, wanted);
  const order = new Map(wanted.map((p, i) => [p, i]));
  const files: LoadedBrainFile[] = [];
  const trimmed: string[] = [];
  let spent = 0;
  const budget = input.budget ?? DEFAULT_BUDGET;

  for (const r of rows.sort((a, b) => (order.get(a.path) ?? 0) - (order.get(b.path) ?? 0))) {
    if (spent + r.body.length > budget && files.length > 0) {
      // Said, not silently dropped: a run that left out half the method
      // should say so where anyone reading the log can see it.
      trimmed.push(r.path);
      continue;
    }
    spent += r.body.length;
    files.push({ ...r, why: why.get(r.path) ?? "" });
  }
  // Lessons come after the method: the craft is how the piece is made, the
  // lessons are what the last jobs showed about making it. Few and small, so
  // they ride outside the trim rather than pushing a drill out of the load.
  return { files: [...files, ...lessons], gaps, trimmed };
}

async function bodies(
  scope: SessionScope,
  paths: string[],
): Promise<{ path: string; title: string; kind: string; useWhen: string | null; dontUseWhen: string | null; body: string }[]> {
  if (paths.length === 0) return [];
  return withTenantSession(scope, async (c) =>
    (
      await c.query<{ path: string; title: string; kind: string; useWhen: string | null; dontUseWhen: string | null; body: string }>(
        `SELECT path, title, kind, use_when AS "useWhen", dont_use_when AS "dontUseWhen", body
           FROM brain_files
          WHERE tenant_id IS NULL AND path = ANY($1::text[])`,
        [paths],
      )
    ).rows,
  );
}
