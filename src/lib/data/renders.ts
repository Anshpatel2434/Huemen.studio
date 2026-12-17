/**
 * Turning a visual into a file.
 *
 * Until now a visual existed only as a design: `image_assets` held the layout,
 * the scheme and the tweaks, and `storage_key` was null on every row of kind
 * `single`, `quote_card` and `carousel_frame`. The picture behind a visual had
 * a file; the visual itself never did, because it was only ever drawn in
 * somebody's browser. This fills that column in.
 *
 * So a render is not a new asset. It is the file the visual always implied,
 * written onto the row that already describes it — which is why a second
 * render replaces the file rather than making a version. The design is the
 * thing with history; the file is derived from it.
 */
import "server-only";
import { randomUUID } from "node:crypto";
import { withTenantSession } from "@/db/session";
import { appSignedUrl, storage, tenantKey } from "@/lib/storage";
import { logGeneration } from "@/lib/ai";
import { renderArtboard, NoBrowser, browserPath } from "@/lib/visual/render";
import type { ArtboardKind } from "@/lib/visual/design";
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
  opts: { contentItemId: string; artboard: ArtboardKind; width?: number; height?: number; frame?: number },
): Promise<RenderResult> {
  if (!scope.tenantId || !scope.userId) throw new RenderRefused("No workspace to render in.");
  const model = browserPath()?.split(/[\\/]/).pop() ?? "none";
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
      frame: opts.frame,
    });
  } catch (e) {
    return fail(e);
  }

  try {
    const key = tenantKey(scope.tenantId, "renders", `${randomUUID()}.png`);
    await storage().put(key, out.png, "image/png");

    const assetId = await withTenantSession(scope, async (c) => {
      const r = await c.query<{ id: string }>(
        `UPDATE image_assets
            SET storage_key = $1, width = $2, height = $3, status = 'ready'
          WHERE project_id = $4 AND content_item_id = $5 AND kind = $6
          RETURNING id`,
        [key, out.width, out.height, scope.projectId, opts.contentItemId, ASSET_KIND[opts.artboard]],
      );
      if (!r.rows[0]) throw new RenderRefused("That visual is not on this project.");
      return r.rows[0].id;
    });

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
    (await c.query<{ content_item_id: string; kind: string; width: number; height: number; storage_key: string }>(
      `SELECT content_item_id, kind, width, height, storage_key FROM image_assets
        WHERE project_id = $1 AND kind <> 'picture' AND storage_key IS NOT NULL
        ORDER BY content_item_id, kind`,
      [scope.projectId],
    )).rows,
  );
  const out: RenderedFile[] = [];
  for (const r of rows) {
    const artboard = ARTBOARD_OF[r.kind];
    if (!artboard) continue;
    out.push({ contentItemId: r.content_item_id, artboard, width: r.width, height: r.height, url: appSignedUrl(r.storage_key, 8 * 60 * 60) });
  }
  return out;
}

/** Whether this server can render at all, for a UI that would rather say so than fail one at a time. */
export { canRender } from "@/lib/visual/render";
