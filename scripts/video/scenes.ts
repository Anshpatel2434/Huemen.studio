/**
 * Record the app being driven, one webm per scene.
 *
 * A slideshow of screenshots is not a demo: it shows that screens exist, not
 * that they work. This drives the real app with a real pointer -- typing,
 * clicking, waiting for a draft to stream -- and records what happens.
 *
 * It never touches image generation: that is RunPod, and RunPod costs money.
 * Text is Groq, which is the free tier, and two scenes use no model at all.
 */
import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "puppeteer-core";
import { browserPath } from "@/lib/visual/render";
import { renderSessionCookie } from "@/lib/auth";
import { adminPool } from "@/db/pool";

const DIR = process.argv[2] ?? "scripts/video/out";
const ONLY = process.argv[3];
const BASE = (process.env.APP_URL ?? "http://localhost:3001").replace(/\/+$/, "");
const W = 1440, H = 900;

/**
 * Chrome's screencast already draws the real pointer, so nothing fake is
 * added for it. What it does not draw is the click itself, and a demo where
 * things change with no visible cause is hard to follow -- so a ring pings
 * where each click lands.
 */
const CURSOR = `
(() => {
  if (document.getElementById («__ring»)) return;
  const r = document.createElement('div');
  r.id = '__ring';
  r.style.cssText = 'position:fixed;left:0;top:0;width:36px;height:36px;border-radius:999px;' +
    'border:2px solid #FF3429;opacity:0;z-index:2147483647;pointer-events:none;' +
    'transform:translate(-18px,-18px) scale(.4);transition:opacity .3s ease,transform .3s ease';
  document.body.appendChild(r);
  window.__cur = (x, y) => { r.style.left = x + 'px'; r.style.top = y + 'px'; };
  window.__ping = () => { r.style.opacity = '1'; r.style.transform = 'translate(-18px,-18px) scale(1)';
    setTimeout(() => { r.style.opacity = '0'; r.style.transform = 'translate(-18px,-18px) scale(.4)'; }, 340); };
})()`.replace(/«/g, "'").replace(/»/g, "'");

/**
 * Wait until the page stops changing, then move on.
 *
 * A fixed sleep after "Draft it" left 28 seconds of frozen screen in the
 * first cut: the draft finished streaming and the scene sat there until the
 * timer ran out. Generation time is not knowable in advance, so this watches
 * the text instead of guessing -- it returns once the page has held still for
 * `calm`, or when `cap` is reached, whichever comes first.
 */
async function settle(page: Page, cap = 45000, calm = 2100): Promise<void> {
  const step = 700;
  let last = "", still = 0, spent = 0;
  while (spent < cap) {
    await sleep(step);
    spent += step;
    const now = await page.evaluate(() => document.body.innerText.length + "|" + document.body.innerText.slice(-80));
    if (now === last) { still += step; if (still >= calm) return; } else { still = 0; last = now; }
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class Driver {
  constructor(private page: Page) {}
  private x = W / 2; private y = H / 2;

  async arm(): Promise<void> { await this.page.evaluate(CURSOR); await this.page.mouse.move(this.x, this.y); }

  /** Moves in steps so the pointer is followable, not teleporting. */
  async to(x: number, y: number): Promise<void> {
    const steps = 22;
    for (let i = 1; i <= steps; i++) {
      const nx = this.x + ((x - this.x) * i) / steps, ny = this.y + ((y - this.y) * i) / steps;
      await this.page.mouse.move(nx, ny);
      await this.page.evaluate((a, b) => (window as unknown as { __cur: (x: number, y: number) => void }).__cur(a, b), nx, ny);
      await sleep(11);
    }
    this.x = x; this.y = y;
  }

  /**
   * The first match that is actually on the page, scrolled into view and then
   * measured again. Measuring once and hoping was the bug: the knowledge
   * form's Add button sits at y=1179 on a 900-tall viewport, so every probe
   * for it came back empty while the button was plainly there.
   */
  async find(text: string, tag = "*"): Promise<{ x: number; y: number } | null> {
    const idx = await this.page.evaluate((t, g) => {
      const all = [...document.querySelectorAll(g)];
      const hit = all.findIndex((e) => {
        const r = e.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("");
        const label = (e.getAttribute("aria-label") ?? "") + (e.getAttribute("placeholder") ?? "");
        return (own + label).trim().toLowerCase().includes(t.toLowerCase());
      });
      if (hit < 0) return -1;
      all[hit].scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
      return hit;
    }, text, tag);
    if (idx < 0) return null;
    await sleep(600);
    return this.page.evaluate((g, i) => {
      const e = [...document.querySelectorAll(g)][i];
      if (!e) return null;
      const r = e.getBoundingClientRect();
      if (r.top < 0 || r.top > window.innerHeight - 10) return null;
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    }, tag, idx);
  }

  /** The piece's body: the tallest textarea on screen, not whichever came last. */
  async bodyField(): Promise<{ x: number; y: number } | null> {
    return this.page.evaluate(() => {
      const areas = [...document.querySelectorAll("textarea")]
        .map((e) => ({ e, r: e.getBoundingClientRect() }))
        .filter((a) => a.r.height > 40 && a.r.top >= 0 && a.r.top < window.innerHeight)
        .sort((a, b) => b.r.height - a.r.height);
      if (!areas.length) return null;
      const r = areas[0].r;
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    });
  }

  async click(text: string, tag = "button, a, [role=button], label"): Promise<boolean> {
    const at = await this.find(text, tag);
    if (!at) { console.log(`      · no "${text}"`); return false; }
    await this.to(at.x, at.y);
    await sleep(170);
    await this.page.evaluate(() => (window as unknown as { __ping: () => void }).__ping());
    await this.page.mouse.click(at.x, at.y);
    await sleep(260);
    return true;
  }

  /** The last match, for when an earlier element shares the same words. */
  async clickLast(text: string, tag = "button"): Promise<boolean> {
    const idx = await this.page.evaluate((t, g) => {
      const all = [...document.querySelectorAll(g)];
      let last = -1;
      all.forEach((e, i) => {
        const r = e.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return;
        const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("");
        if (own.trim().toLowerCase().includes(t.toLowerCase())) last = i;
      });
      if (last >= 0) all[last].scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
      return last;
    }, text, tag);
    if (idx < 0) { console.log(`      · no last "${text}"`); return false; }
    await sleep(600);
    const at = await this.page.evaluate((g, i) => {
      const e = [...document.querySelectorAll(g)][i];
      const r = e.getBoundingClientRect();
      if (r.top < 0 || r.top > window.innerHeight - 10) return null;
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    }, tag, idx);
    if (!at) return false;
    await this.clickAt(at.x, at.y);
    return true;
  }

  async clickAt(x: number, y: number): Promise<void> {
    await this.to(x, y); await sleep(150);
    await this.page.evaluate(() => (window as unknown as { __ping: () => void }).__ping());
    await this.page.mouse.click(x, y); await sleep(220);
  }

  /** Types at human speed: the point is to be read, not to be fast. */
  async write(s: string, ms = 42): Promise<void> { await this.page.keyboard.type(s, { delay: ms }); }

  async focus(placeholder: string): Promise<boolean> {
    const at = await this.find(placeholder, "input, textarea");
    if (!at) { console.log(`      · no field "${placeholder}"`); return false; }
    await this.clickAt(at.x, at.y);
    return true;
  }

  async drag(from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
    await this.to(from.x, from.y);
    await this.page.mouse.down();
    const steps = 20;
    for (let i = 1; i <= steps; i++) {
      const nx = from.x + ((to.x - from.x) * i) / steps, ny = from.y + ((to.y - from.y) * i) / steps;
      await this.page.mouse.move(nx, ny);
      await this.page.evaluate((a, b) => (window as unknown as { __cur: (x: number, y: number) => void }).__cur(a, b), nx, ny);
      await sleep(28);
    }
    await this.page.mouse.up();
    this.x = to.x; this.y = to.y;
    await sleep(500);
  }

  async scroll(by: number): Promise<void> {
    await this.page.mouse.wheel({ deltaY: by });
    await sleep(700);
  }
}

interface Ctx { tenantId: string; projectId: string; itemId: string; }
interface Scene {
  id: string; task: string; title: string;
  url: (c: Ctx) => string;
  play: (d: Driver, p: Page, c: Ctx) => Promise<void>;
}

const SCENES: Scene[] = [
  {
    id: "s1", task: "T3", title: "The dashboard, after the density pass",
    url: (c) => `/w/${c.tenantId}`,
    play: async (d) => { await sleep(900); await d.scroll(360); await d.scroll(340); await sleep(600); await d.scroll(-700); await sleep(700); },
  },
  {
    id: "s2", task: "T5", title: "A note goes on the shelf, and every draft reads it",
    url: (c) => `/w/${c.tenantId}/brand/knowledge`,
    play: async (d) => {
      await sleep(800);
      if (await d.focus("What is it?")) { await d.write("How I price a workshop"); await sleep(400); }
      const about = await d.find("One line", "p");
      if (about) { /* the About field sits above its hint */ }
      if (await d.focus("When should a draft reach for this?")) {
        await d.write("Any piece that talks about working with me."); await sleep(500);
      }
      await d.click("Add", "button"); await sleep(2200);
    },
  },
  {
    id: "s3", task: "T10 · T2", title: "A request becomes a piece, written live",
    url: (c) => `/w/${c.tenantId}/create`,
    play: async (d, p) => {
      await sleep(1000);
      if (await d.focus("What's it about")) {
        await d.write("Why most founders confuse being busy with being in demand", 34);
        await sleep(800);
      }
      await d.click("Start", "button");
      // Start opens Ideate, not a draft. Stopping there was the first cut's
      // mistake: it showed a request being made and called it a piece being
      // written. Carry on through the angle to the Content step, which is
      // where the copy actually streams in.
      await settle(p, 9000, 1200);
      await d.click("The mistake most people make", "*");
      await sleep(1200);
      await d.click("Save and open Content", "button, a");
      await settle(p, 10000, 1200);
      // Content opens on a choice of who writes it. "Draft it" appears twice:
      // once on the mode chip, once on the button that starts the draft.
      await d.clickLast("Draft it", "button");
      await settle(p, 45000);
      await sleep(1200);
    },
  },
  {
    id: "s4", task: "T4 · T11", title: "The facts gate refuses a claim nothing supports",
    url: (c) => `/w/${c.tenantId}/p/${c.projectId}/content?item=${c.itemId}`,
    play: async (d, p) => {
      await settle(p, 6000, 1000);
      const body = await d.bodyField();
      if (body) {
        await d.clickAt(body.x, body.y);
        await p.keyboard.down("Control"); await p.keyboard.press("KeyA"); await p.keyboard.up("Control");
        await sleep(350);
        await d.write("We cut deployment time by 73% for over 400 enterprise clients last year.", 28);
        await sleep(1100);
      } else { console.log("      · no body field"); }
      await d.click("Approve", "button");
      await settle(p, 9000, 1200);
      await sleep(2600);
    },
  },
  {
    id: "s5", task: "T7", title: "The legibility floor is a measurement, not an opinion",
    url: (c) => `/w/${c.tenantId}/p/${c.projectId}/visual`,
    play: async (d, p) => {
      // The design panel opens with the piece: nothing to click first, and the
      // Type size control is a role=slider div, not a native range input.
      await settle(p, 6000, 1200);
      const track = await p.evaluate(() => {
        const el = [...document.querySelectorAll('[role=slider]')]
          .map((e) => ({ e, r: e.getBoundingClientRect() }))
          .find((a) => a.r.width > 40 && a.r.top >= 0 && a.r.top < window.innerHeight);
        if (!el) return null;
        return {
          left: Math.round(el.r.left + 10),
          mid: Math.round(el.r.left + el.r.width * 0.35),
          y: Math.round(el.r.top + el.r.height / 2),
        };
      });
      if (track) {
        await d.drag({ x: track.mid, y: track.y }, { x: track.left, y: track.y });
        // Long enough to read the score falling, not long enough to stall.
        await settle(p, 6000, 1200);
        await sleep(1800);
      } else { console.log("      · no type-size slider in view"); }
    },
  },
];

async function main(): Promise<void> {
  const exe = browserPath();
  if (!exe) throw new Error("No Chrome found.");
  const OUT = join(DIR, "clips");
  mkdirSync(OUT, { recursive: true });

  const pool = adminPool();
  const who = await pool.query<{ id: string; tenant_id: string }>(
    "SELECT id, tenant_id FROM users WHERE email = $1", ["demo@client.test"],
  );
  if (!who.rows[0]) throw new Error("No demo@client.test. Run npm run db:seed.");
  const proj = await pool.query<{ id: string }>(
    `SELECT p.id FROM projects p LEFT JOIN content_items c ON c.project_id = p.id
      WHERE p.tenant_id = $1 GROUP BY p.id ORDER BY count(c.id) DESC, p.created_at DESC LIMIT 1`,
    [who.rows[0].tenant_id],
  );
  // A draft to demonstrate the gate on. The board reads ?item= from the URL
  // and opens that piece's inspector, so the scene deep-links instead of
  // hunting for a card on a canvas drawn at 35%.
  const item = await pool.query<{ id: string }>(
    `SELECT id FROM content_items WHERE project_id = $1 AND status <> 'approved'
      ORDER BY updated_at DESC LIMIT 1`, [proj.rows[0]?.id ?? ""],
  );
  const ctx: Ctx = {
    tenantId: who.rows[0].tenant_id,
    projectId: proj.rows[0]?.id ?? "",
    itemId: item.rows[0]?.id ?? "",
  };
  console.log(`tenant ${ctx.tenantId}  project ${ctx.projectId}  item ${ctx.itemId}`);

  const { launch } = await import("puppeteer-core");
  const browser = await launch({
    executablePath: exe, headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars", "--force-device-scale-factor=1",
           `--window-size=${W},${H}`],
  });
  const { hostname } = new URL(BASE);
  const made: { file: string; task: string; title: string }[] = [];

  try {
    for (const s of SCENES) {
      if (ONLY && ONLY !== s.id) continue;
      console.log(`  ${s.id}  ${s.title}`);
      const page = await browser.newPage();
      await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
      const cookie = await renderSessionCookie(who.rows[0].id);
      await page.setCookie({ ...cookie, domain: hostname, path: "/", httpOnly: true, secure: BASE.startsWith("https:") });
      await page.evaluateOnNewDocument(() => {
        try { window.localStorage.setItem("hueman_seen_projects", "1"); } catch { /* private mode */ }
      });
      try { await page.goto(BASE + s.url(ctx), { waitUntil: "networkidle2", timeout: 45000 }); }
      catch { await page.goto(BASE + s.url(ctx), { waitUntil: "domcontentloaded", timeout: 45000 }); }
      await sleep(1600);

      const d = new Driver(page);
      await d.arm();
      const file = join(OUT, `${s.id}.webm`);
      const rec = await page.screencast({ path: file as `${string}.webm` });
      try { await s.play(d, page, ctx); } catch (e) { console.log(`      ! ${(e as Error).message}`); }
      await sleep(900);
      await rec.stop();
      made.push({ file: `${s.id}.webm`, task: s.task, title: s.title });
      console.log(`      recorded`);
      await page.close();
    }
  } finally {
    await browser.close();
    // The s3 recording creates a real project. It is real work by the app,
    // but it is not the user's, so it does not get left behind.
    const gone = await pool.query(
      `DELETE FROM projects WHERE tenant_id = $1 AND name ILIKE $2 RETURNING id`,
      [ctx.tenantId, "%confuse being busy%"],
    );
    if (gone.rowCount) console.log(`  cleaned up ${gone.rowCount} recording project(s)`);
    await pool.end();
  }
  if (!ONLY) writeFileSync(join(OUT, "clips.json"), JSON.stringify(made, null, 2));
  console.log(`\n${made.length} clips in ${OUT}`);
}
void main().catch((e) => { console.error(e); process.exit(1); });
