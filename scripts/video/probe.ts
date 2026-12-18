import "dotenv/config";
import { browserPath } from "@/lib/visual/render";
import { renderSessionCookie } from "@/lib/auth";
import { adminPool } from "@/db/pool";

const BASE = (process.env.APP_URL ?? "http://localhost:3001").replace(/\/+$/, "");
async function main(): Promise<void> {
  const pool = adminPool();
  const u = (await pool.query<{ id: string; tenant_id: string }>("SELECT id, tenant_id FROM users WHERE email=$1", ["demo@client.test"])).rows[0];
  const pr = (await pool.query<{ id: string }>(`SELECT p.id FROM projects p LEFT JOIN content_items c ON c.project_id=p.id WHERE p.tenant_id=$1 GROUP BY p.id ORDER BY count(c.id) DESC LIMIT 1`, [u.tenant_id])).rows[0];
  const { launch } = await import("puppeteer-core");
  const b = await launch({ executablePath: browserPath()!, headless: true, args: ["--no-sandbox"] });
  const { hostname } = new URL(BASE);
  for (const path of [`/w/${u.tenant_id}/p/${pr.id}/visual`]) {
    const page = await b.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    const c = await renderSessionCookie(u.id);
    await page.setCookie({ ...c, domain: hostname, path: "/", httpOnly: true });
    await page.goto(BASE + path, { waitUntil: "networkidle2" }).catch(() => {});
    await new Promise((r) => setTimeout(r, 3500));
    const info = await page.evaluate(() => ({
      buttons: [...document.querySelectorAll("button")].map((e) => {
        const r = e.getBoundingClientRect();
        return `${(e.textContent ?? "").trim().slice(0, 34)}|${Math.round(r.left)},${Math.round(r.top)}|${r.width > 0 ? "vis" : "hid"}`;
      }).filter((s) => !s.startsWith("|")),
      ranges: [...document.querySelectorAll("input[type=range],[role=slider]")].map((e) => {
        const r = e.getBoundingClientRect();
        return `${e.tagName}.${(e as HTMLElement).className.toString().slice(0,40)}|${Math.round(r.left)},${Math.round(r.top)} w${Math.round(r.width)} h${Math.round(r.height)}`;
      }),
      fields: [...document.querySelectorAll("input,textarea")].map((e) => {
        const r = e.getBoundingClientRect();
        return `${(e as HTMLInputElement).type}:${(e as HTMLInputElement).placeholder || (e as HTMLElement).getAttribute("aria-label") || "?"}|${Math.round(r.left)},${Math.round(r.top)}`;
      }),
    }));
    console.log(`\n=== ${path}`);
    console.log("BUTTONS:", info.buttons.slice(0, 40).join("\n  "));
    console.log("RANGES :", info.ranges.join("\n  "));
    await page.close();
  }
  await b.close(); await pool.end();
}
void main().catch((e) => { console.error(e); process.exit(1); });
