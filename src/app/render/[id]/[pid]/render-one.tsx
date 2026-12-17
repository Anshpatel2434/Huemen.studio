"use client";

/**
 * Draws one artboard at exact pixel size and then says so.
 *
 * The saying-so is the point. A headless browser cannot know when a visual is
 * finished: the brand fonts arrive over the network, and every text block is
 * then measured and stepped down to fit its room (`Fit` in visual-layouts).
 * A capture taken before both have settled gets fallback faces and unfitted
 * type — which is exactly the "it only matches because one template made it"
 * complaint, reintroduced by the renderer itself.
 *
 * So the page sets `data-render-ready="1"` on <html> once, and only once:
 *   1. the artboard has real size (it is laid out, not collapsed),
 *   2. every font family it uses has loaded, or 5s has passed,
 *   3. every picture in it has decoded,
 *   4. every `[data-fit]` block has been measured and carries its verdict.
 *
 * Pictures are not an afterthought. A visual whose heading is drawn into the
 * image ("with_text") has NO live text at all, so there is nothing to fit and
 * the text conditions pass the instant the page loads — an empty list is all
 * true. Photograph it before the picture decodes and the file is a blank
 * rectangle that looks like a rendering failure nobody can explain.
 * `window.__renderReady` mirrors it for a browser that prefers to poll.
 *
 * **Never on requestAnimationFrame.** Measured here on 17 December: a page can
 * report `visibilityState === "visible"` and `hidden === false` and still never
 * run a single animation frame, because nothing is being composited. That is
 * also how headless Chromium behaves, so a signal waiting on a frame waits for
 * ever and the job dies on a timeout with no reason. Everything below settles
 * on timers, which fire whether or not anything is painted.
 *
 * On failure it sets `data-render-ready="error"` rather than hanging, so a job
 * fails visibly instead of timing out silently (AGENTS.md: no silent failures).
 */
import { useEffect, useRef, useState } from "react";
import { fontsReady } from "@/lib/ui/png";
import { slidesOf } from "@/lib/visual/slides";
import { fontStack, type FontPlan } from "@/lib/visual/fonts";
import { schemesFrom } from "@/lib/visual/schemes";
import { DEFAULT_TWEAKS, type ArtboardKind, type Design } from "@/lib/visual/design";
import { BrandFonts } from "@/app/w/[id]/p/[pid]/visual/visual-panels";
import { CarouselFrames, PostImage, QuoteCard, type Fonts, type Picture, type RenderText } from "@/app/w/[id]/p/[pid]/visual/visual-layouts";

export type Version = Awaited<ReturnType<typeof import("@/lib/data/pictures").pictureVersions>>[number];

/** The attribute a headless browser waits on. */
export const READY_ATTR = "data-render-ready";
/** How long the artboard gets to lay out and fit its text before this gives up. */
const SETTLE_MS = 10_000;
const SETTLE_POLL_MS = 60;

export function RenderOne({
  kind, w, h, frame, item, design, scheme, palette, fonts, fontPlan, brandName, logo, versions,
}: {
  kind: ArtboardKind; w: number; h: number; frame: number;
  item: { id: string; format: string; hook: string; body: string; cta: string; pillarName: string | null };
  design: Design; scheme: number; palette: string[]; fonts: string[]; fontPlan: FontPlan;
  brandName: string; logo: string | null; versions: Version[];
}) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    const html = document.documentElement;
    const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

    (async () => {
      try {
        const node = box.current;
        if (!node) throw new Error("nothing to render");
        await fontsReady(node);
        if (stop) return;

        // Settle on timers, not frames. Fit measures in a layout effect and
        // again when the fonts land, so what is left is to watch until both
        // have happened: the frame has size, and every text block carries a
        // verdict. Two readings the same, so a block mid-measure is not read
        // as done.
        const deadline = Date.now() + SETTLE_MS;
        let same = 0;
        let last = "";
        for (;;) {
          if (stop) return;
          const frame = node.querySelector<HTMLElement>('[data-part="background"]');
          const sized = !!frame && frame.getBoundingClientRect().height > 1;
          const blocks = [...node.querySelectorAll("[data-fit]")];
          const verdicts = blocks.map((b) => b.getAttribute("data-fit") ?? "");
          // `complete` alone is true for a picture that failed too, so the
          // width is checked as well: a broken link must not read as ready.
          const pics = [...node.querySelectorAll("img")];
          const drawn = pics.every((i) => i.complete && i.naturalWidth > 0);
          const done = sized && drawn && verdicts.every(Boolean);
          const now = `${verdicts.join(",")}|${pics.filter((i) => i.complete).length}/${pics.length}`;
          same = done && now === last ? same + 1 : 0;
          last = now;
          if (same >= 2) break;
          if (Date.now() > deadline) {
            if (!sized) throw new Error("artboard never got a size");
            const bad = pics.filter((i) => !i.complete || i.naturalWidth === 0);
            if (bad.length) throw new Error(`picture never loaded (${bad.length} of ${pics.length})`);
            throw new Error(`text never settled (${verdicts.filter(Boolean).length} of ${blocks.length})`);
          }
          await sleep(SETTLE_POLL_MS);
        }

        html.setAttribute(READY_ATTR, "1");
        (window as unknown as { __renderReady?: boolean }).__renderReady = true;
      } catch (e) {
        if (stop) return;
        const why = e instanceof Error ? e.message : "render failed";
        setFailed(why);
        html.setAttribute(READY_ATTR, "error");
        (window as unknown as { __renderError?: string }).__renderError = why;
      }
    })();

    return () => { stop = true; };
  }, []);

  const schemes = schemesFrom(palette);
  const s = schemes[scheme] ?? schemes[0];
  const t = design.tweaks ?? DEFAULT_TWEAKS;
  const fp: Fonts = { display: fontStack(fonts[0], "var(--font-sans)"), accent: fontStack(fonts[1], "var(--font-serif)") };

  const slides = slidesOf(item);
  const text: RenderText = (slot) => (slot.kind === "slide" ? slides[slot.index]?.text ?? "" : item.hook);

  // The same picture the board would put here: the saved reference resolved
  // against every version, so a render matches what the person last chose.
  const ref = design.pictures?.[kind];
  const info = ref ? versions.find((v) => v.id === ref.id) : undefined;
  const picture: Picture = ref && info ? { url: info.url, mode: ref.mode, cutout: !!(ref.cutout ?? info.cutout) } : null;

  return (
    <div
      className="theme-light"
      style={{ width: w, margin: 0, padding: 0, background: "transparent", overflow: "hidden" }}
      data-render-box="1"
    >
      <BrandFonts plan={fontPlan} />
      <div ref={box} style={{ width: w }}>
        {kind === "post" ? (
          <PostImage layout={design.layouts.post} w={w} h={h} s={s} t={t} fonts={fp} brand={brandName}
            logo={logo} eyebrow={item.pillarName ?? undefined} text={text} picture={picture} />
        ) : kind === "quote" ? (
          <QuoteCard layout={design.layouts.quote} s={s} t={t} fonts={fp} brand={brandName}
            logo={logo} text={text} picture={picture} />
        ) : (
          // One frame, not the strip: a carousel is rendered a slide at a
          // time, so each file is exactly the channel's size. firstIndex and
          // total are what tell that lone frame it is "3 / 7" and not "1 / 1".
          <CarouselFrames layout={design.layouts.carousel} slides={[slides[frame]?.text ?? ""]}
            firstIndex={frame} total={slides.length}
            ctaIndex={slides.findIndex((sl) => sl.src.kind === "cta")} s={s} t={t} fonts={fp}
            frameWidth={w} text={text} cover={frame === 0 ? picture : null} brand={brandName} logo={logo} />
        )}
      </div>
      {failed && <p data-render-error style={{ font: "12px monospace", color: "#FF3429" }}>{failed}</p>}
    </div>
  );
}
