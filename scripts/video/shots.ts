/**
 * Capture one screenshot per task, from the running app, as files on disk.
 *
 * Reuses what the renderer already uses (lib/visual/render browserPath, the
 * render session cookie), so this adds no dependency and signs in the same way
 * a render job does. Writes PNGs only; the stitch is a separate step.
 */
import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { browserPath } from "@/lib/visual/render";
import { renderSessionCookie } from "@/lib/auth";
import { adminPool } from "@/db/pool";

const OUT = process.argv[2] ?? "scripts/video/out";
const BASE = (process.env.APP_URL ?? "http://localhost:3001").replace(/\/+$/, "");
const W = 1440, H = 900;

interface Shot { id: string; task: string; title: string; path: (ctx: Ctx) => string; as?: "client" | "admin"; wait?: number; }
interface Ctx { tenantId: string; projectId: string; }

const SHOTS: Shot[] = [
  { id: "01-t1", task: "T1", title: "Hueman, spelled right, everywhere", path: () => `/login`, as: "client" },
  { id: "02-t3", task: "T3", title: "The dashboard, after the density pass", path: (c) => `/w/${c.tenantId}` },
  { id: "03-t2", task: "T2", title: "The serif italic does one job: the tail of a headline", path: (c) => `/w/${c.tenantId}` },
  { id: "04-t9", task: "T9", title: "Onboarding builds the whole brand core", path: (c) => `/w/${c.tenantId}/onboarding` },
  { id: "05-t9b", task: "T9", title: "Nothing is settled until someone confirms it", path: (c) => `/w/${c.tenantId}/brand` },
  { id: "06-t5", task: "T5", title: "The knowledge shelf: what a draft is allowed to know", path: (c) => `/w/${c.tenantId}/brand/knowledge` },
  { id: "07-t4", task: "T4", title: "The brand check reads the mechanics, not the shape", path: (c) => `/w/${c.tenantId}/check` },
  { id: "08-t10", task: "T10", title: "Request to piece, as one named pipeline", path: (c) => `/w/${c.tenantId}/create` },
  { id: "09-t10b", task: "T10", title: "Every piece records the stages it passed", path: (c) => `/w/${c.tenantId}/p/${c.projectId}/content` },
  { id: "10-t7", task: "T7", title: "A trainable design system", path: (c) => `/w/${c.tenantId}/p/${c.projectId}/visual`, wait: 5000 },
  { id: "11-t12", task: "T12", title: "Offers, pillars and the plan", path: (c) => `/w/${c.tenantId}/plan/offers` },
  { id: "12-t13", task: "T13", title: "Exports carry no Okra marks", path: (c) => `/w/${c.tenantId}/p/${c.projectId}/export` },
];

async function main(): Promise<void> {
  const exe = browserPath();
  if (!exe) throw new Error("No Chrome found. Set RENDER_BROWSER_PATH.");
  mkdirSync(OUT, { recursive: true });

  const pool = adminPool();
  const who = await pool.query<{ id: string; tenant_id: string; role: string; email: string }>(
    "SELECT id, tenant_id, role, email FROM users WHERE email = ANY($1) ORDER BY array_position($1, email)",
    [["demo@client.test", "admin@hueman.studio"]],
  );
  const client = who.rows.find((r) => r.email === "demo@client.test");
  const admin = who.rows.find((r) => r.email === "admin@hueman.studio");
  if (!client) throw new Error("No demo@client.test. Run npm run db:seed.");

  // The busiest project, not the newest: a project started a minute ago has
  // no content to show, and these shots are meant to show the work.
  const proj = await pool.query<{ id: string }>(
    `SELECT p.id FROM projects p
       LEFT JOIN content_items c ON c.project_id = p.id
      WHERE p.tenant_id = $1
      GROUP BY p.id
      ORDER BY count(c.id) DESC, p.created_at DESC
      LIMIT 1`, [client.tenant_id],
  );
  const ctx: Ctx = { tenantId: client.tenant_id, projectId: proj.rows[0]?.id ?? "" };
  console.log(`tenant ${ctx.tenantId}  project ${ctx.projectId || "(none)"}`);

  const { launch } = await import("puppeteer-core");
  const browser = await launch({
    executablePath: exe, headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars", "--force-device-scale-factor=1"],
  });
  const { hostname } = new URL(BASE);
  const manifest: { file: string; task: string; title: string }[] = [];

  try {
    for (const s of SHOTS) {
      const user = s.as === "admin" && admin ? admin : client;
      const page = await browser.newPage();
      await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
      if (s.path(ctx) !== "/login") {
        const cookie = await renderSessionCookie(user.id);
        await page.setCookie({ ...cookie, domain: hostname, path: "/", httpOnly: true, secure: BASE.startsWith("https:") });
      }
      const url = BASE + s.path(ctx);
      // The "what's new" window is first-visit only and a render session is
      // always a first visit, so it covered the very screens being shown.
      // Marked seen before the app boots rather than clicked away after.
      await page.evaluateOnNewDocument(() => {
        try { window.localStorage.setItem("hueman_seen_projects", "1"); } catch { /* private mode */ }
      });
      try {
        await page.goto(url, { waitUntil: "networkidle2", timeout: 45000 });
      } catch { await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 }); }
      await new Promise((r) => setTimeout(r, s.wait ?? 2500));
      const file = join(OUT, `${s.id}.png`);
      await page.screenshot({ path: file as `${string}.png` });
      manifest.push({ file: `${s.id}.png`, task: s.task, title: s.title });
      console.log(`  ✓ ${s.id}  ${s.title}`);
      await page.close();
    }
  } finally {
    await browser.close();
    await pool.end();
  }
  writeFileSync(join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log(`\n${manifest.length} shots in ${OUT}`);
}
void main().catch((e) => { console.error(e); process.exit(1); });
