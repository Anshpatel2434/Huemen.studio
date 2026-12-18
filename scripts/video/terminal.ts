/**
 * Record the command-line checks, one webm per clip.
 *
 * The UI scenes film the app being driven; these film the checks that have no
 * screen. The output is not a transcript replayed at a flattering speed: each
 * command is spawned while the recording runs and its stdout is piped into the
 * frame as it arrives, so a slow test run looks slow because it is.
 *
 * Nothing here spends money. The Runpod probe in `check:keys` is a free,
 * read-only call, and no clip generates an image.
 */
import "dotenv/config";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "puppeteer-core";
import { browserPath } from "@/lib/visual/render";

const DIR = process.argv[2] ?? "scripts/video/out";
const ONLY = process.argv[3];
const OUT = join(DIR, "clips");
const W = 1440, H = 900;
/**
 * How much scrollback to keep. The panel scrolls to the bottom after every
 * paint, so this is history, not what fits on screen.
 */
const ROWS = 500;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Terminals talk in escape codes; the frame only needs the words. */
function clean(s: string): string {
  return s
    .replace(/\u001b\][^\u0007\u001b]*(\u0007|\u001b\\)/g, "")
    .replace(/\u001b[[(][0-9;?]*[a-zA-Z]/g, "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
}

/**
 * A line buffer that honours a carriage return.
 *
 * Vitest redraws its progress on one line with `\r` rather than printing a new
 * one. Strip the escape codes and drop the `\r` and that redraw becomes a wall
 * of near-identical lines, so the return has to mean what it means: go back to
 * the start of this line and write over it.
 */
class Term {
  lines: string[] = [];
  private col = 0;
  write(chunk: string): void {
    for (const ch of clean(chunk)) {
      if (this.lines.length === 0) this.lines.push("");
      if (ch === "\n") { this.lines.push(""); this.col = 0; continue; }
      if (ch === "\r") { this.col = 0; continue; }
      const i = this.lines.length - 1;
      const cur = this.lines[i];
      this.lines[i] = cur.slice(0, this.col) + ch + cur.slice(this.col + 1);
      this.col++;
    }
  }
  line(text: string): void { this.lines.push(text); this.col = 0; }
}

/** A plain reading of each line: what passed, what refused, what was typed. */
function markup(lines: string[]): string {
  return lines.slice(-ROWS).map((l) => {
    const t = esc(l);
    if (/^\$ /.test(l)) return `<div class="cmd">${t}</div>`;
    // A passing test is green even when its name is about refusing something.
    // Reading "refused" as failure painted 184 of the cross-tenant passes red,
    // which is the opposite of what they prove.
    if (/[✓√]/.test(l) || /\b(passed|PASS)\b/.test(l)) return `<div class="ok">${t}</div>`;
    if (/[✗×]/.test(l) || /\b(FAIL|FAILED|failed|refused)\b/.test(l)) return `<div class="no">${t}</div>`;
    if (/^\s/.test(l)) return `<div class="dim">${t}</div>`;
    return `<div>${t}</div>`;
  }).join("");
}

const SHELL = `<!doctype html><meta charset="utf-8"><style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{width:${W}px;height:${H}px;background:#08080A;overflow:hidden;
    font-family:"Cascadia Mono","Consolas",ui-monospace,monospace;-webkit-font-smoothing:antialiased}
  .top{height:52px;display:flex;align-items:center;gap:14px;padding:0 24px;
    border-bottom:1px solid rgba(255,255,255,.10);color:#8A8F98;
    font-family:-apple-system,"Segoe UI",Inter,system-ui,sans-serif;font-size:15px;letter-spacing:.04em}
  .dot{width:10px;height:10px;border-radius:999px;background:#FF3429;opacity:.9}
  .body{height:848px;overflow:hidden;padding:22px 30px;font-size:21px;line-height:1.5;color:#C9CDD4;white-space:pre-wrap;word-break:break-word}
  .cmd{color:#fff}
  .cmd::first-line{color:#fff}
  .ok{color:#8FE3A2}
  .no{color:#FF6A60}
  .dim{color:#8A8F98}
</style><div class="top"><span class="dot"></span><span>Hueman_studio — checks</span></div>
<div class="body" id="b"></div>`;

/**
 * Paints run one at a time, in the order they were asked for.
 *
 * Each paint reads the buffer when it is called and sends that snapshot, so
 * two in flight at once can land out of order and leave an older frame on
 * screen. That is what swallowed the last line of a command's output: the
 * final paint was overwritten by a stale one started 70ms earlier.
 */
let queue: Promise<void> = Promise.resolve();
function paint(page: Page, t: Term): Promise<void> {
  const html = markup(t.lines);
  queue = queue.then(() =>
    page.evaluate((h: string) => {
      const b = document.getElementById("b");
      if (!b) return;
      b.innerHTML = h;
      // A terminal keeps the newest line in view. Short output sits at the
      // top; once it is taller than the panel, this follows it down.
      b.scrollTop = b.scrollHeight;
    }, html).catch(() => undefined),
  );
  return queue;
}

/** Type the command at the prompt, so the frame shows what is about to run. */
async function typeCmd(page: Page, t: Term, cmd: string): Promise<void> {
  t.line("$ ");
  for (const ch of cmd) {
    t.lines[t.lines.length - 1] += ch;
    await paint(page, t);
    await sleep(26);
  }
  t.line("");
  await paint(page, t);
  await sleep(420);
}

/** Run it for real, streaming stdout into the frame while it runs. */
function run(page: Page, t: Term, cmd: string): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(cmd, { shell: true, cwd: process.cwd(), env: process.env });
    let dirty = false;
    const tick = setInterval(() => { if (dirty) { dirty = false; void paint(page, t); } }, 70);
    const take = (d: Buffer) => { t.write(d.toString("utf8")); dirty = true; };
    child.stdout?.on("data", take);
    child.stderr?.on("data", take);
    child.on("close", (code) => {
      clearInterval(tick);
      void paint(page, t).then(() => resolve(code ?? 0));
    });
    child.on("error", () => { clearInterval(tick); resolve(-1); });
  });
}

interface Clip { id: string; task: string; title: string; cmds: string[] }

const CLIPS: Clip[] = [
  {
    id: "t1", task: "Ground rules", title: "No keys in the repo, and his files were never committed",
    cmds: [
      "npm run --silent check:keys",
      `git log --all --name-only --pretty= | grep -ciE "sahil_gandhi_files|huemen-handover"`,
    ],
  },
  {
    id: "t2", task: "T8", title: "The load order reads only what the job needs",
    cmds: [
      "npm run --silent brain:load -- write linkedin_post 08-playbooks/linkedin-point-of-view-post.md",
      "npm run --silent brain:load -- reply",
    ],
  },
  {
    id: "t3", task: "T10 · T8", title: "It picks a recipe by his own condition — or refuses, and says why",
    cmds: [
      `npm run --silent pipeline:select -- ${process.env.VIDEO_TENANT ?? ""} linkedin_post "what I noticed in a client meeting"`,
      `npm run --silent pipeline:select -- ${process.env.VIDEO_TENANT ?? ""} bio "who I am"`,
    ],
  },
  {
    id: "t4", task: "Invariant 1", title: "368 cross-tenant reads, every one of them denied",
    // The default reporter prints nothing until it is done, which is 39
    // seconds of frozen screen. Verbose streams a line per test, so the clip
    // shows 368 denials arriving rather than a still frame and a total.
    cmds: ["npx vitest run tests/cross-tenant-endpoints.test.ts --reporter=verbose"],
  },
];

async function main(): Promise<void> {
  const exe = browserPath();
  if (!exe) throw new Error("no Chrome found");
  mkdirSync(OUT, { recursive: true });
  const { launch } = await import("puppeteer-core");
  const browser = await launch({
    executablePath: exe, headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars",
           "--force-device-scale-factor=1", `--window-size=${W},${H}`],
  });
  const made: { file: string; task: string; title: string }[] = [];
  try {
    for (const c of CLIPS) {
      if (ONLY && ONLY !== c.id) continue;
      console.log(`  ${c.id}  ${c.title}`);
      const page = await browser.newPage();
      await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
      await page.setContent(SHELL, { waitUntil: "load" });
      const t = new Term();
      await sleep(700);
      const file = join(OUT, `${c.id}.webm`);
      const rec = await page.screencast({ path: file as `${string}.webm` });
      for (const cmd of c.cmds) {
        await typeCmd(page, t, cmd.replace(/\s+/g, " ").trim());
        const code = await run(page, t, cmd);
        console.log(`      exit ${code}`);
        t.line("");
        await paint(page, t);
        await sleep(1100);
      }
      await sleep(600);
      await rec.stop();
      await page.close();
      made.push({ file: `${c.id}.webm`, task: c.task, title: c.title });
      console.log(`      recorded`);
    }
  } finally {
    await browser.close();
  }
  if (!ONLY) writeFileSync(join(OUT, "terminal.json"), JSON.stringify(made, null, 2));
  console.log(`\n${made.length} terminal clips in ${OUT}`);
}
void main().catch((e) => { console.error(e); process.exit(1); });
