/**
 * Loading a brain from a folder of .md files into the database.
 *
 * Sahil keeps the brain as files and edits it as files. The database is where
 * generation reads it from (his answer, 16 December), which means he needs a
 * way to put his edits in that does not involve a developer. This is that way:
 * run it again and it reconciles.
 *
 * It reports rather than hides. A file with no label block is a working note,
 * not product knowledge, and is listed as skipped with the reason -- so a
 * brain file that is simply missing its labels shows up as a line to fix
 * instead of quietly never reaching generation.
 *
 * Server-only. Writes as the admin, because the shared brain is writable by no
 * workspace (migration 0032).
 */
import "server-only";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import type { PoolClient } from "pg";
import { NotABrainFile, brainPath, parseBrainFile } from "./parse";

/** Shelves of working notes, not product knowledge. Skipped unless asked for. */
export const WORKING_SHELVES = ["00-planning"];

export interface ImportedFile {
  path: string;
  title: string;
  kind: string;
  /** new: not seen before. changed: the file differs. same: nothing to do. */
  state: "new" | "changed" | "same";
}

export interface SkippedFile {
  path: string;
  why: string;
}

export interface ImportReport {
  imported: ImportedFile[];
  skipped: SkippedFile[];
  removed: string[];
  byKind: Record<string, number>;
  byShelf: Record<string, number>;
}

/** Every .md file under a folder, in a stable order, ignoring macOS leftovers. */
export async function brainFilesUnder(root: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string): Promise<void> => {
    for (const e of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      // __MACOSX and ._ files ride along in zips and are not brain files.
      if (e.name === "__MACOSX" || e.name.startsWith("._")) continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) await walk(p);
      else if (e.name.endsWith(".md")) out.push(p);
    }
  };
  await walk(root);
  return out;
}

export interface ImportOptions {
  /** A workspace's own brain. Left out, this is the shared System Brain. */
  tenantId?: string | null;
  /** Take the working shelves too. Off by default, and rarely what is wanted. */
  includeWorking?: boolean;
  /**
   * Remove rows whose file is no longer in the folder. On by default, so the
   * database says what the folder says -- a drill he deleted stops being used.
   */
  prune?: boolean;
}

/**
 * Read a brain folder into `brain_files`.
 *
 * The caller supplies the client, already in whatever session it needs, so
 * this makes no decision about who is allowed to write.
 */
export async function importBrain(c: PoolClient, root: string, opts: ImportOptions = {}): Promise<ImportReport> {
  const tenantId = opts.tenantId ?? null;
  const report: ImportReport = { imported: [], skipped: [], removed: [], byKind: {}, byShelf: {} };
  const seen = new Set<string>();

  for (const file of await brainFilesUnder(root)) {
    const path = brainPath(relative(root, file));
    const shelf = path.split("/")[0];
    if (!opts.includeWorking && WORKING_SHELVES.includes(shelf)) {
      report.skipped.push({ path, why: "working shelf" });
      continue;
    }

    const text = await readFile(file, "utf8");
    let parsed;
    try {
      parsed = parseBrainFile(text);
    } catch (e) {
      report.skipped.push({ path, why: e instanceof NotABrainFile ? e.message : "unreadable" });
      continue;
    }

    seen.add(path);
    const checksum = createHash("sha256").update(text).digest("hex");
    // The DO UPDATE is skipped when the file is byte-identical, so an
    // unchanged file returns no row at all. That is the whole of the change
    // detection: xmax tells an insert from an update, and "no row" tells both
    // from a file nobody has touched. Reading brain_files.checksum in
    // RETURNING cannot do it -- there it is already the new value, so nothing
    // ever looks changed.
    const r = await c.query<{ inserted: boolean }>(
      `INSERT INTO brain_files
         (tenant_id, path, title, shelf, kind, covers, use_when, dont_use_when, needs,
          produces, leads_to, connections, source, rights, last_checked, status, body, labels, checksum)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       ON CONFLICT (COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid), path)
       DO UPDATE SET
         title = EXCLUDED.title, shelf = EXCLUDED.shelf, kind = EXCLUDED.kind,
         covers = EXCLUDED.covers, use_when = EXCLUDED.use_when, dont_use_when = EXCLUDED.dont_use_when,
         needs = EXCLUDED.needs, produces = EXCLUDED.produces, leads_to = EXCLUDED.leads_to,
         connections = EXCLUDED.connections, source = EXCLUDED.source, rights = EXCLUDED.rights,
         last_checked = EXCLUDED.last_checked, status = EXCLUDED.status, body = EXCLUDED.body,
         labels = EXCLUDED.labels, checksum = EXCLUDED.checksum, imported_at = now()
       WHERE brain_files.checksum IS DISTINCT FROM EXCLUDED.checksum
       RETURNING (xmax = 0) AS inserted`,
      [
        tenantId, path, parsed.title, parsed.shelf, parsed.kind.toLowerCase(),
        parsed.covers ?? null, parsed.useWhen ?? null, parsed.dontUseWhen ?? null, parsed.needs ?? null,
        parsed.produces ?? null, parsed.leadsTo ?? null, parsed.connections ?? null,
        parsed.source ?? null, parsed.rights ?? null, parsed.lastChecked ?? null, parsed.status ?? null,
        parsed.body, JSON.stringify(parsed.labels), checksum,
      ],
    );
    const kind = parsed.kind.toLowerCase();
    const state = r.rows.length === 0 ? "same" : r.rows[0].inserted ? "new" : "changed";
    report.imported.push({ path, title: parsed.title, kind, state });
    report.byKind[kind] = (report.byKind[kind] ?? 0) + 1;
    report.byShelf[shelf] = (report.byShelf[shelf] ?? 0) + 1;
  }

  if (opts.prune !== false) {
    const gone = await c.query<{ path: string }>(
      `DELETE FROM brain_files
        WHERE COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid)
            = COALESCE($1::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
          AND NOT (path = ANY($2::text[]))
        RETURNING path`,
      [tenantId, [...seen]],
    );
    report.removed = gone.rows.map((g) => g.path);
  }
  return report;
}
