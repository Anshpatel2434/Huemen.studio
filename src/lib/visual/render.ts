/**
 * Renders one artboard to a PNG, with no person present.
 *
 * A headless browser opens the artboard's own page (`/render/[id]/[pid]`),
 * waits for it to say it has settled, and photographs the frame. That is the
 * whole renderer: the artboard is drawn by the same components the editor
 * draws, so the file and the screen cannot disagree.
 *
 * **Why a browser at all.** Every text block on an artboard is measured and
 * stepped down until it fits its room (`Fit`, in visual-layouts). That needs a
 * real layout engine. An HTML-to-SVG renderer such as Satori does its own
 * layout, so it would have to reimplement the fitting and would still disagree
 * with the editor — which is the drift complaint, reintroduced by the renderer.
 *
 * **Server-only, and it carries a real session.** The page is behind the same
 * `projectScope` as the board, so the browser signs in as the person the job
 * runs for (`renderSessionCookie`, two minutes). There is no render token and
 * no unauthenticated path to a tenant's artboards (INV-1).
 *
 * **The browser is config, not code** (AGENTS.md §3): `RENDER_BROWSER_PATH`
 * says which executable to drive. Locally that is an installed Chrome or Edge;
 * on a server it is whatever Chromium that platform provides. Nothing in this
 * file knows or cares which.
 */
import "server-only";
import { existsSync } from "node:fs";
import type { Browser } from "puppeteer-core";
import { renderSessionCookie } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { renderUrl } from "./render-args";
import type { ArtboardKind } from "./design";

/** How long the page gets to load, lay out, load its fonts and fit its text. */
const READY_TIMEOUT_MS = 25_000;
/** How long the whole render gets, browser launch included. */
export const RENDER_TIMEOUT_MS = 45_000;
/** The attribute the page sets when it has settled (render-one.tsx). */
const READY = "data-render-ready";

/** Where a browser usually lives, when the environment has not said. */
const LIKELY = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

export class NoBrowser extends Error {
  constructor() {
    super("No browser to render with. Set RENDER_BROWSER_PATH to a Chrome or Chromium executable.");
    this.name = "NoBrowser";
  }
}

/**
 * The browser this server renders with, or null if it has none. Checked
 * rather than assumed, so the UI can say "rendering is not set up here"
 * instead of every render failing one at a time.
 */
export function browserPath(): string | null {
  const set = process.env.RENDER_BROWSER_PATH?.trim();
  if (set) return existsSync(set) ? set : null;
  return LIKELY.find((p) => existsSync(p)) ?? null;
}

export const canRender = (): boolean => browserPath() !== null;

export interface RenderRequest {
  /** Who it renders as. Their role, email and home tenant are read from the account. */
  userId: string;
  /**
   * The workspace the piece belongs to. Not always the person's own: a coach
   * renders an assigned client's piece, and `projectScope` on the page makes
   * exactly that check.
   */
  tenantId: string;
  projectId: string;
  itemId: string;
  kind: ArtboardKind;
  /** Overrides the format's own frame: a banner at 1584x396, say. */
  width?: number;
  height?: number;
  /** Which carousel slide. */
  frame?: number;
}

export interface Rendered {
  png: Buffer;
  width: number;
  height: number;
  /** How long the whole render took, for generation_logs. */
  ms: number;
}

/**
 * Draw one artboard and return its PNG.
 *
 * Throws rather than returning something wrong: a render that half-worked is
 * a file with fallback fonts and unfitted text, and nobody can tell by looking.
 * AGENTS.md: no silent failures — a failed render is a visible, retryable state.
 */
export async function renderArtboard(req: RenderRequest): Promise<Rendered> {
  const exe = browserPath();
  if (!exe) throw new NoBrowser();

  // A size that is not a whole positive number never reaches the browser: it
  // comes back as an unreadable protocol error ("Failed to deserialize
  // params.width") rather than anything a caller could act on.
  const px = (v: number | undefined): number | undefined =>
    typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : undefined;
  const width = px(req.width);
  const height = px(req.height);

  const started = Date.now();
  const env = getEnv();
  const base = env.APP_URL.replace(/\/+$/, "");
  const url = base + renderUrl(req.tenantId, req.projectId, {
    item: req.itemId, kind: req.kind, w: width, h: height, frame: px(req.frame) ?? req.frame,
  });

  const { launch } = await import("puppeteer-core");
  let browser: Browser | null = null;
  try {
    browser = await launch({
      executablePath: exe,
      headless: true,
      // No sandbox on a container that has no user namespaces; harmless
      // locally, and the only page this browser ever opens is our own.
      args: ["--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars", "--force-device-scale-factor=1"],
      timeout: RENDER_TIMEOUT_MS,
    });

    const page = await browser.newPage();
    const cookie = await renderSessionCookie(req.userId);
    const { hostname } = new URL(base);
    await page.setCookie({ ...cookie, domain: hostname, path: "/", httpOnly: true, secure: base.startsWith("https:") });

    // Big enough that nothing is clipped; the screenshot is of the frame, not the page.
    await page.setViewport({ width: Math.min(2000, (width ?? 1080) + 40), height: 1200, deviceScaleFactor: 1 });
    const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: READY_TIMEOUT_MS });
    if (res && res.status() >= 400) throw new Error(`The artboard page answered ${res.status()}. The piece may not be this workspace's.`);

    await page.waitForFunction(
      `document.documentElement.getAttribute(${JSON.stringify(READY)}) !== null`,
      { timeout: READY_TIMEOUT_MS, polling: 100 },
    );
    const state = await page.evaluate(`document.documentElement.getAttribute(${JSON.stringify(READY)})`);
    if (state !== "1") {
      const why = await page.evaluate("window.__renderError || 'the artboard did not settle'");
      throw new Error(String(why));
    }

    const frame = await page.$('[data-part="background"]');
    if (!frame) throw new Error("The artboard rendered nothing to photograph.");
    const box = await frame.boundingBox();
    if (!box || box.width < 1 || box.height < 1) throw new Error("The artboard has no size.");

    const png = Buffer.from(await frame.screenshot({ type: "png", omitBackground: false }));
    return { png, width: Math.round(box.width), height: Math.round(box.height), ms: Date.now() - started };
  } finally {
    // Always: a browser left running is a leak that outlives the request.
    await browser?.close().catch(() => {});
  }
}
