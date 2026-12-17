/**
 * Renders one artboard with a real headless browser and writes the PNG, so
 * the renderer can be checked end to end without a job queue or a person.
 *
 *   npm run smoke:render -- <email> <projectId> <itemId> [kind] [w] [h]
 *
 * Needs the dev server running at APP_URL and a browser on the machine
 * (RENDER_BROWSER_PATH, or one of the usual places).
 */
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { getAccount, findAccountByEmail } from "@/lib/data/auth";
import { browserPath, renderArtboard } from "@/lib/visual/render";
import { renderVisual } from "@/lib/data/renders";
import type { ArtboardKind } from "@/lib/visual/design";

async function main() {
  const argv = process.argv.slice(2);
  const flags = argv.filter((a) => a.startsWith("--"));
  const [email, projectId, itemId, kind = "post", w, h] = argv.filter((a) => !a.startsWith("--"));
  if (!email || !projectId || !itemId) {
    console.error("usage: npm run smoke:render -- <email> <projectId> <itemId> [kind] [w] [h]");
    process.exit(2);
  }

  const exe = browserPath();
  console.log("browser:", exe ?? "NONE — set RENDER_BROWSER_PATH");
  if (!exe) process.exit(1);

  const found = await findAccountByEmail(email);
  const a = found ? await getAccount(found.id) : null;
  if (!a) { console.error(`no account for ${email}`); process.exit(1); }

  // --save takes the whole path a job takes: render, keep the file, fill in
  // the visual's row, write the generation_logs line.
  if (flags.includes("--save")) {
    const r = await renderVisual(
      { tenantId: a.tenantId, userId: a.id, isPlatformAdmin: true, projectId },
      { contentItemId: itemId, artboard: kind as ArtboardKind, width: w ? Number(w) : undefined, height: h ? Number(h) : undefined },
    );
    console.log(`✓ saved  asset=${r.assetId}  ${r.width}×${r.height}  ${r.bytes} bytes  ${r.ms}ms`);
    return;
  }

  const out = await renderArtboard({
    userId: a.id, tenantId: a.tenantId,
    projectId, itemId, kind: kind as ArtboardKind,
    width: w ? Number(w) : undefined,
    height: h ? Number(h) : undefined,
  });

  const name = `render-${kind}-${out.width}x${out.height}.png`;
  writeFileSync(name, out.png);
  console.log(`✓ ${name}  ${out.width}×${out.height}  ${out.png.length} bytes  ${out.ms}ms`);
}

main().catch((e) => { console.error("✗", e instanceof Error ? e.message : e); process.exit(1); });
