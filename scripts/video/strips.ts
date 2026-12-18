/** The caption strip for each clip, plus the opening and closing cards. */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { browserPath } from "@/lib/visual/render";

const DIR = process.argv[2] ?? "scripts/video/out";
const OUT = join(DIR, "chrome");
const W = 1920, H = 1080, BAR = 150;
const INK = "#08080A", ACCENT = "#FF3429", MUTED = "#8A8F98";
const FONT = `-apple-system, "Segoe UI", Inter, system-ui, sans-serif`;
const SERIF = `"Iowan Old Style", "Palatino Linotype", Georgia, serif`;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const css = `*{margin:0;padding:0;box-sizing:border-box}
  body{font-family:${FONT};-webkit-font-smoothing:antialiased;color:#fff;overflow:hidden}
  .ser{font-family:${SERIF};font-style:italic}
  .eyebrow{font-size:21px;letter-spacing:.22em;text-transform:uppercase;color:${MUTED}}
  h1{font-size:100px;line-height:1.04;font-weight:500;letter-spacing:-.03em}
  .lede{font-size:30px;line-height:1.45;color:#C9CDD4;max-width:27ch}
  .rule{width:92px;height:3px;background:${ACCENT}}`;

const strip = (task: string, title: string) => `<!doctype html><meta charset="utf-8"><style>${css}
  body{width:${W}px;height:${BAR}px;background:${INK};border-top:1px solid rgba(255,255,255,.10)}
  .bar{height:${BAR}px;padding:0 72px;display:flex;align-items:center;gap:28px}
  .tag{font-size:19px;letter-spacing:.16em;text-transform:uppercase;color:${ACCENT};
    border:1px solid ${ACCENT};border-radius:999px;padding:10px 20px;white-space:nowrap}
  .cap{font-size:36px;line-height:1.25;font-weight:450;letter-spacing:-.012em}
  .mark{margin-left:auto;font-size:21px;color:${MUTED};letter-spacing:.04em}
</style><div class="bar"><span class="tag">${esc(task)}</span>
  <span class="cap">${esc(title)}</span><span class="mark">Hueman.studio</span></div>`;

const card = (inner: string) => `<!doctype html><meta charset="utf-8"><style>${css}
  body{width:${W}px;height:${H}px;background:${INK}}
  .card{height:${H}px;display:flex;flex-direction:column;justify-content:center;padding:0 150px;gap:30px}
  .rows{display:flex;gap:70px;margin-top:22px}
  .n{font-size:62px;font-weight:500;letter-spacing:-.03em}
  .nl{font-size:19px;letter-spacing:.14em;text-transform:uppercase;color:${MUTED};margin-top:10px}
</style><div class="card">${inner}</div>`;

const TITLE = card(`<p class="eyebrow">The Brand Professor · Build review</p>
  <h1>Thirteen tasks,<br>and <span class="ser">what came of them.</span></h1>
  <div class="rule"></div>
  <p class="lede">Recorded in the running app. Nothing here is a mock-up or a still.</p>`);

const END = card(`<p class="eyebrow">Where it stands</p>
  <h1>All thirteen,<br><span class="ser">worked through.</span></h1>
  <div class="rule"></div>
  <div class="rows">
    <div><div class="n">1629</div><div class="nl">tests passing</div></div>
    <div><div class="n">368</div><div class="nl">cross-tenant checks</div></div>
    <div><div class="n">104</div><div class="nl">test files</div></div>
  </div>
  <p class="lede" style="margin-top:14px">Open boxes are named in the tracker, not hidden.</p>`);


/** Between the app clips and the work that has no screen. */
const MID = card(`<p class="eyebrow">The other half</p>
  <h1>Some of it has<br><span class="ser">no screen.</span></h1>
  <div class="rule"></div>
  <p class="lede">Isolation, load order, selection, the judge. There is nothing
  to film, so here is what each one changed.</p>`);

/**
 * The changes with no screen, as a list rather than a recording.
 *
 * Filming a terminal proved these run, at the cost of eighty seconds of
 * someone else's command output. The claim is the useful part; the commands
 * that back each line are in `docs/manual-check.md`, for anyone who wants to
 * run them.
 */
const LEDGER: { label: string; claim: string }[] = [
  {
    label: "Tenant isolation",
    claim: "368 cross-tenant reads, every one denied. A new server action with no case fails the build.",
  },
  {
    label: "The load order · T8",
    claim: "A write loads 18 files and 42,779 characters. A reply loads one. Not the whole brain every time.",
  },
  {
    label: "Recipe selection · T10",
    claim: "It picks a recipe by the condition it meets, or returns none and says why. His refusals stand.",
  },
  {
    label: "The judge · T4",
    claim: "Findings about where a line sits: zero. It reads the mechanics, not the shape.",
  },
  {
    label: "One context builder",
    claim: "Version 14, pinned in a single place. Every module calls it; none assembles its own.",
  },
  {
    label: "The documents · T12 · T13",
    claim: "His format cards mapped to ours, three mismatches settled. His four questions answered.",
  },
];

const ledgerCard = (rows: typeof LEDGER, n: number, of: number) => card(`
  <p class="eyebrow">What changed, off screen &nbsp;·&nbsp; ${n} of ${of}</p>
  <div class="rule" style="margin:6px 0 10px"></div>
  <div class="led">${rows.map((r) => `<div class="row">
      <div class="lab">${esc(r.label)}</div>
      <div class="claim">${esc(r.claim)}</div>
    </div>`).join("")}</div>
  <style>
    .led{display:flex;flex-direction:column}
    .row{display:flex;gap:56px;align-items:baseline;padding:30px 0;
      border-bottom:1px solid rgba(255,255,255,.10)}
    .row:last-child{border-bottom:0}
    .lab{flex:0 0 400px;font-size:20px;letter-spacing:.14em;text-transform:uppercase;color:${ACCENT}}
    .claim{font-size:37px;line-height:1.3;font-weight:450;letter-spacing:-.015em;color:#fff}
  </style>`);

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  // The app scenes and the terminal clips are recorded by different scripts
  // and each writes its own manifest; the strips are the same either way.
  const read = (f: string) =>
    existsSync(join(DIR, "clips", f))
      ? (JSON.parse(readFileSync(join(DIR, "clips", f), "utf8")) as { file: string; task: string; title: string }[])
      : [];
  const clips = [...read("clips.json"), ...read("terminal.json")];
  const { launch } = await import("puppeteer-core");
  const b = await launch({ executablePath: browserPath()!, headless: true, args: ["--no-sandbox", "--force-device-scale-factor=1"] });
  const page = await b.newPage();

  const shoot = async (html: string, name: string, w: number, h: number) => {
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: "load" });
    await new Promise((r) => setTimeout(r, 220));
    await page.screenshot({ path: join(OUT, name) as `${string}.png`, omitBackground: false });
    console.log(`  ✓ ${name}`);
  };

  await shoot(TITLE, "title.png", W, H);
  await shoot(MID, "mid.png", W, H);
  const per = 3;
  const pages = Math.ceil(LEDGER.length / per);
  for (let i = 0; i < pages; i++)
    await shoot(ledgerCard(LEDGER.slice(i * per, i * per + per), i + 1, pages), `ledger-${i + 1}.png`, W, H);
  await shoot(END, "end.png", W, H);
  for (const c of clips) await shoot(strip(c.task, c.title), `${c.file.replace(".webm", "")}.png`, W, BAR);
  await b.close();
  writeFileSync(join(OUT, "clips.json"), JSON.stringify(clips, null, 2));
}
void main().catch((e) => { console.error(e); process.exit(1); });
