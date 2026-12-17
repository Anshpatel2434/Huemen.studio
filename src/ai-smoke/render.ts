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
import type { ArtboardKind } from "@/lib/visual/design";

async function main() {
  const [email, projectId, itemId, kind = "post", w, h] = process.argv.slice(2);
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

  const out = await renderArtboard({
    session: { userId: a.id, tenantId: a.tenantId, role: a.role, email: a.email },
    projectId, itemId, kind: kind as ArtboardKind,
    width: w ? Number(w) : undefined,
    height: h ? Number(h) : undefined,
  });

  const name = `render-${kind}-${out.width}x${out.height}.png`;
  writeFileSync(name, out.png);
  console.log(`✓ ${name}  ${out.width}×${out.height}  ${out.png.length} bytes  ${out.ms}ms`);
}

main().catch((e) => { console.error("✗", e instanceof Error ? e.message : e); process.exit(1); });
