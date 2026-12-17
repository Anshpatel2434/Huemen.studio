/**
 * Turning a visual into a file.
 *
 * A visual used to exist only as a design: `image_assets` held the layout, the
 * scheme and the tweaks, and no file, because it was only ever drawn in
 * somebody's browser.
 *
 * A render is a child row of that design (migration 0031), the way a picture
 * is: `parent_id` names the design, `params.frame` says which slide it is. One
 * row per file, because a carousel is eight images and not one — putting a
 * list of keys inside the design row's JSON would hide what exists and leave
 * orphans behind every time a piece is edited down to fewer slides.
 *
 * Re-rendering replaces, it does not version. The design is the thing with
 * history; a file derived from it in three seconds is not worth keeping twice.
 */
import "server-only";
import { randomUUID } from "node:crypto";
import { withTenantSession } from "@/db/session";
import { appSignedUrl, storage, tenantKey } from "@/lib/storage";
import { logGeneration } from "@/lib/ai";
import { renderArtboard, NoBrowser, browserPath } from "@/lib/visual/render";
import { ARTBOARDS, type ArtboardKind } from "@/lib/visual/design";
import { slidesOf } from "@/lib/visual/slides";
import type { ProjectScope } from "./projects";

/** The `image_assets.kind` each artboard is stored as. */
export const ASSET_KIND: Record<ArtboardKind, string> = {
  post: "single",
  quote: "quote_card",
  carousel: "carousel_frame",
};

/** The artboard each stored row is, the other way round. */
export const ARTBOARD_OF: Record<string, ArtboardKind | undefined> = {
  single: "post",
  quote_card: "quote",
  carousel_frame: "carousel",
};

export class RenderRefused extends Error {}

export interface RenderResult {
  assetId: string;
  width: number;
  height: number;
  bytes: number;
  ms: number;
}

/** How many frames this piece's carousel comes to; 1 for anything else. */
export function frameCount(artboard: ArtboardKind, copy: { hook: string; body: string; cta?: string | null }): number {
  // The board counts slides the same way, from the same function, so a file
  // per slide means a file per slide somebody can actually see.
  return artboard === "carousel" ? slidesOf({ hook: copy.hook, body: copy.body, cta: copy.cta ?? "" }).length : 1;
}

/**
 * Render one visual and keep the file.
 *
 * Every outcome is written to `generation_logs` before this returns, success
 * or not (AGENTS.md §3: no silent failures). A render is logged as kind
 * `render`, never `image`: it costs CPU, not credits, and the audit trail must
 * not read as though a paid image model was called.
 */
export async function renderVisual(
  scope: ProjectScope,
  opts: {
    contentItemId: string;
    artboard: ArtboardKind;
    width?: number;
    height?: number;
    /** Which slide. Always 0 for a post or a quote card. */
    frame?: number;
    /**
     * How many slides this carousel now has. Given on frame 0, any later
     * frames left over from a longer version are removed, so a piece edited
     * from eight slides down to five does not keep three files nobody can see.
     */
    frames?: number;
  },
): Promise<RenderResult> {
  if (!scope.tenantId || !scope.userId) throw new RenderRefused("No workspace to render in.");
  const model = browserPath()?.split(/[\\/]/).pop() ?? "none";
  const frame = opts.frame ?? 0;
  const started = Date.now();

  const fail = async (e: unknown): Promise<never> => {
    const message = e instanceof Error ? e.message : "The render failed.";
    await logGeneration(scope, {
      kind: "render", model, imageCount: 0, latencyMs: Date.now() - started,
      // A render that ran out of time is told apart from one that broke: the
      // first is worth retrying unchanged, the second is not.
      status: /timed? ?out|Timeout|exceeded/i.test(message) ? "timeout" : "error",
      error: message, contentItemId: opts.contentItemId,
    }).catch(() => null);
    throw e instanceof NoBrowser ? e : new RenderRefused(message);
  };

  let out;
  try {
    out = await renderArtboard({
      userId: scope.userId,
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      itemId: opts.contentItemId,
      kind: opts.artboard,
      width: opts.width,
      height: opts.height,
      frame,
    });
  } catch (e) {
    return fail(e);
  }

  try {
    const key = tenantKey(scope.tenantId, "renders", `${randomUUID()}.png`);
    await storage().put(key, out.png, "image/png");

    const { assetId, replaced } = await withTenantSession(scope, async (c) => {
      const design = (
        await c.query<{ id: string }>(
          `SELECT id FROM image_assets
            WHERE project_id = $1 AND content_item_id = $2 AND kind = $3 AND parent_id IS NULL
            LIMIT 1`,
          [scope.projectId, opts.contentItemId, ASSET_KIND[opts.artboard]],
        )
      ).rows[0];
      if (!design) throw new RenderRefused("That visual is not on this project.");

      // The files this render makes redundant: this frame's previous one, and
      // on frame 0 any frame past the end of the carousel as it stands now.
      const stale = (
        await c.query<{ id: string; storage_key: string | null }>(
          `DELETE FROM image_assets
            WHERE parent_id = $1 AND kind = 'render'
              AND ((params->>'frame')::int = $2 OR ($3::int IS NOT NULL AND (params->>'frame')::int >= $3))
            RETURNING id, storage_key`,
          [design.id, frame, frame === 0 && opts.frames ? opts.frames : null],
        )
      ).rows;

      const id = (
        await c.query<{ id: string }>(
          `INSERT INTO image_assets
             (tenant_id, project_id, content_item_id, kind, model, params, aspect_ratio,
              storage_key, width, height, status, created_by, parent_id, is_current)
           VALUES ($1,$2,$3,'render',$4,$5,$6,$7,$8,$9,'ready',$10,$11,true) RETURNING id`,
          [
            scope.tenantId, scope.projectId, opts.contentItemId, model,
            JSON.stringify({ frame, artboard: opts.artboard }),
            `${out.width}:${out.height}`, key, out.width, out.height, scope.userId, design.id,
          ],
        )
      ).rows[0].id;
      return { assetId: id, replaced: stale.map((r) => r.storage_key).filter((k): k is string => !!k) };
    });

    // After the row is gone, never before: a file deleted for a write that
    // then fails would leave a row pointing at nothing.
    for (const old of replaced) await storage().delete(old).catch(() => undefined);

    await logGeneration(scope, {
      kind: "render", model, imageCount: 1, latencyMs: out.ms,
      status: "ok", contentItemId: opts.contentItemId,
    }).catch(() => null);

    return { assetId, width: out.width, height: out.height, bytes: out.png.length, ms: out.ms };
  } catch (e) {
    return fail(e);
  }
}

export interface RenderedFile {
  contentItemId: string;
  artboard: ArtboardKind;
  /** Which slide, 0-based. Always 0 for a post or a quote card. */
  frame: number;
  /** How many files this artboard came to, so a frame can be named "2 of 6". */
  of: number;
  width: number;
  height: number;
  url: string;
}

/**
 * The files that have been kept, with a link to each.
 *
 * The link is signed and short-lived, and the key it points at is tenant-
 * prefixed, so it unlocks one file in one workspace and only for a while.
 */
export async function renderedFiles(scope: ProjectScope): Promise<RenderedFile[]> {
  const rows = await withTenantSession(scope, async (c) =>
    (await c.query<{ content_item_id: string; artboard: string; frame: number; width: number; height: number; storage_key: string }>(
      `SELECT content_item_id, params->>'artboard' AS artboard,
              COALESCE((params->>'frame')::int, 0) AS frame, width, height, storage_key
         FROM image_assets
        WHERE project_id = $1 AND kind = 'render' AND storage_key IS NOT NULL
        ORDER BY content_item_id, params->>'artboard', (params->>'frame')::int`,
      [scope.projectId],
    )).rows,
  );
  // How many files each artboard came to, so a carousel frame can say which
  // of how many it is without the page counting them again.
  const total = new Map<string, number>();
  for (const r of rows) total.set(`${r.content_item_id}:${r.artboard}`, (total.get(`${r.content_item_id}:${r.artboard}`) ?? 0) + 1);

  const out: RenderedFile[] = [];
  for (const r of rows) {
    if (!ARTBOARDS.includes(r.artboard as ArtboardKind)) continue;
    const artboard = r.artboard as ArtboardKind;
    out.push({
      contentItemId: r.content_item_id, artboard, frame: r.frame,
      of: total.get(`${r.content_item_id}:${r.artboard}`) ?? 1,
      width: r.width, height: r.height, url: appSignedUrl(r.storage_key, 8 * 60 * 60),
    });
  }
  return out;
}

/** Whether this server can render at all, for a UI that would rather say so than fail one at a time. */
export { canRender } from "@/lib/visual/render";
