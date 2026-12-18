/**
 * Compose each screenshot into a 1920x1080 frame with its caption.
 *
 * Done in the browser rather than with a drawing library so the captions use
 * the same type as the product, and so a frame can be opened and looked at
 * before it is ever encoded.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { browserPath } from "@/lib/visual/render";

const DIR = process.argv[2] ?? "scripts/video/out";
const OUT = join(DIR, "frames");
const W = 1920, H = 1080;

interface Item { file: string; task: string; title: string; }

const INK = "#08080A", PAPER = "#FFFFFF", ACCENT = "#FF3429", MUTED = "#8A8F98";
const FONT = `-apple-system, "Segoe UI", Inter, system-ui, sans-serif`;
const SERIF = `"Iowan Old Style", "Palatino Linotype", Georgia, serif`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const page = (body: string) => `<!doctype html><meta charset="utf-8"><style>
  *{margin:0;padding:0;box-sizing:border-box}
  html,body{width:${W}px;height:${H}px;background:${INK};color:${PAPER};
    font-family:${FONT};-webkit-font-smoothing:antialiased;overflow:hidden}
  .wrap{width:${W}px;height:${H}px;display:flex;flex-direction:column}
  .shot{flex:1;display:flex;align-items:center;justify-content:center;padding:56px 72px 24px}
  .shot img{max-width:100%;max-height:100%;border:1px solid rgba(255,255,255,.14);border-radius:10px;
    box-shadow:0 30px 90px rgba(0,0,0,.55)}
  .bar{height:150px;padding:0 72px;display:flex;align-items:center;gap:28px;
    border-top:1px solid rgba(255,255,255,.10)}
  .tag{font-size:19px;letter-spacing:.16em;text-transform:uppercase;color:${ACCENT};
    border:1px solid ${ACCENT};border-radius:999px;padding:10px 20px;white-space:nowrap}
  .cap{font-size:36px;line-height:1.25;font-weight:450;letter-spacing:-.012em}
  .ser{font-family:${SERIF};font-style:italic}
  .mark{margin-left:auto;font-size:21px;color:${MUTED};letter-spacing:.04em;white-space:nowrap}
  .card{height:${H}px;display:flex;flex-direction:column;justify-content:center;padding:0 150px;gap:30px}
  .eyebrow{font-size:21px;letter-spacing:.22em;text-transform:uppercase;color:${MUTED}}
  h1{font-size:104px;line-height:1.02;font-weight:500;letter-spacing:-.03em}
  .lede{font-size:31px;line-height:1.45;color:#C9CDD4;max-width:25ch}
  .rule{width:92px;height:3px;background:${ACCENT}}
  .rows{display:flex;gap:70px;margin-top:22px}
  .n{font-size:62px;font-weight:500;letter-spacing:-.03em}
  .nl{font-size:19px;letter-spacing:.14em;text-transform:uppercase;color:${MUTED};margin-top:10px}
</style>${body}`;

const shotFrame = (dataUri: string, it: Item) => page(`<div class="wrap">
  <div class="shot"><img src="${dataUri}"></div>
  <div class="bar">
    <span class="tag">${esc(it.task)}</span>
    <span class="cap">${esc(it.title)}</span>
    <span class="mark">Hueman.studio</span>
  </div></div>`);

const titleCard = () => page(`<div class="card">
  <p class="eyebrow">The Brand Professor · Build review</p>
  <h1>Thirteen tasks,<br>and <span class="ser">what came of them.</span></h1>
  <div class="rule"></div>
  <p class="lede">Every screen that follows is the running app, captured today — not a mock-up.</p>
</div>`);

const endCard = (n: string) => page(`<div class="card">
  <p class="eyebrow">Where it stands</p>
  <h1>All thirteen,<br><span class="ser">worked through.</span></h1>
  <div class="rule"></div>
  <div class="rows">
    <div><div class="n">${n}</div><div class="nl">tests passing</div></div>
    <div><div class="n">368</div><div class="nl">cross-tenant checks</div></div>
    <div><div class="n">104</div><div class="nl">test files</div></div>
  </div>
  <p class="lede" style="margin-top:14px">Open boxes are named in the tracker, not hidden.</p>
</div>`);

async function main(): Promise<void> {
  const exe = browserPath();
  if (!exe) throw new Error("No Chrome found.");
  mkdirSync(OUT, { recursive: true });
  const items: Item[] = JSON.parse(readFileSync(join(DIR, "manifest.json"), "utf8"));

  const { launch } = await import("puppeteer-core");
  const browser = await launch({ executablePath: exe, headless: true, args: ["--no-sandbox", "--force-device-scale-factor=1"] });
  const page_ = await browser.newPage();
  await page_.setViewport({ width: W, height: H, deviceScaleFactor: 1 });

  const shoot = async (html: string, name: string) => {
    await page_.setContent(html, { waitUntil: "load" });
    await new Promise((r) => setTimeout(r, 260));
    await page_.screenshot({ path: join(OUT, name) as `${string}.png` });
    console.log(`  ✓ ${name}`);
  };

  const order: string[] = [];
  await shoot(titleCard(), "f000.png"); order.push("f000.png");
  let n = 1;
  for (const it of items) {
    const b64 = readFileSync(join(DIR, it.file)).toString("base64");
    const name = `f${String(n).padStart(3, "0")}.png`;
    await shoot(shotFrame(`data:image/png;base64,${b64}`, it), name);
    order.push(name); n++;
  }
  await shoot(endCard("1629"), `f${String(n).padStart(3, "0")}.png`);
  order.push(`f${String(n).padStart(3, "0")}.png`);

  await browser.close();
  writeFileSync(join(OUT, "order.json"), JSON.stringify(order, null, 2));
  console.log(`\n${order.length} frames in ${OUT}`);
}
void main().catch((e) => { console.error(e); process.exit(1); });
