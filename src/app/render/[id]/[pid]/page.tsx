/**
 * One artboard, alone, at its exact export size, with no app chrome.
 *
 * This is the page a headless browser opens to render a visual unattended
 * (the renderer Sahil's `how-visuals-are-made.md` says the team builds once).
 * Until now a visual could only become a file in the person's own browser,
 * from whatever was on screen: nothing could be rendered by a job, and the
 * infographic work had nowhere to land.
 *
 * It does NOT re-implement the artboard. It calls the same `PostImage`,
 * `QuoteCard` and `CarouselFrames` the board draws, reads the same saved
 * `design` through `parseDesign`, and resolves the same scheme and fonts, so
 * the file matches the editor. A second drawing of the artboard would drift,
 * which is the whole complaint behind "ten slides match only because one
 * template made them".
 *
 * **Tenant safety.** It takes the workspace and project in its path and goes
 * through the same `projectScope` the board does, so RLS scopes it identically
 * (INV-1). There is no render token and no bypass: a headless browser has to
 * carry a real session, and it sees only what that session's tenant may see.
 *
 * **Why it lives here and not under the board.** A page nested in
 * `/w/[id]/p/[pid]/` inherits the project shell — header, nav, panels — and a
 * render must be the artboard and nothing else. Layouts in Next compose, so
 * the only way out of a shell is to be outside its segment.
 */
import { notFound } from "next/navigation";
import { projectScope } from "@/lib/auth/workspace";
import { listContent } from "@/lib/data/content";
import { loadFoundation } from "@/lib/data/foundation";
import { listVisuals } from "@/lib/data/pipeline";
import { getWorkspace } from "@/lib/data/workspaces";
import { logoUrl } from "@/lib/data/assets";
import { loadPackForWorkspace } from "@/lib/data/voice-pack";
import { pictureVersions } from "@/lib/data/pictures";
import { brandFontUploads } from "@/lib/visual/brand-fonts";
import { planBrandFonts } from "@/lib/visual/fonts";
import { schemeIndex } from "@/lib/visual/schemes";
import { stripMarkers } from "@/lib/visual/markers";
import { parseDesign } from "@/lib/visual/design";
import { isArtboardKind, one, side, slideIndex } from "@/lib/visual/render-args";
import { formatByKey } from "@/lib/content/formats";
import { RenderOne } from "./render-one";

export const metadata = { title: "Render" };
/** Nothing here is cacheable: it is one tenant's piece, drawn for one job. */
export const dynamic = "force-dynamic";

export default async function RenderPage({ params, searchParams }: PageProps<"/render/[id]/[pid]">) {
  const { id, pid } = await params;
  const sp = await searchParams;
  // The same scope the board uses. An item of another tenant is simply not in
  // `listContent`, so it 404s rather than rendering.
  const { scope } = await projectScope(id, pid);

  const itemId = one(sp.item);
  const kind = one(sp.kind) ?? "post";
  if (!itemId || !isArtboardKind(kind)) notFound();

  const [items, f, visuals, ws, pack, logo, fontFiles, versions] = await Promise.all([
    listContent(scope), loadFoundation(scope), listVisuals(scope), getWorkspace(scope),
    loadPackForWorkspace(scope), logoUrl(scope), brandFontUploads(scope), pictureVersions(scope),
  ]);

  const item = items.find((i) => i.id === itemId);
  if (!item) notFound();

  const palette = f.palette.split(",").map((s) => s.trim()).filter((s) => /^#[0-9a-f]{3,8}$/i.test(s));
  const fonts = f.fonts.split(",").map((s) => s.trim()).filter(Boolean);
  const saved = visuals.find((v) => v.contentItemId === item.id) ?? null;
  const design = parseDesign(saved?.design);
  const fmt = formatByKey(item.format);

  // The frame: the format's own by default, overridable so one piece can be
  // rendered at another channel's size (the 1584x396 banner, for instance)
  // without a second saved design.
  return (
    <RenderOne
      kind={kind}
      w={side(one(sp.w), fmt.frame.w)}
      h={side(one(sp.h), fmt.frame.h)}
      frame={slideIndex(one(sp.frame))}
      item={{
        id: item.id,
        format: item.format,
        hook: stripMarkers(item.hook),
        body: stripMarkers(item.body),
        cta: stripMarkers(item.cta),
        pillarName: item.pillarName ?? null,
      }}
      design={design}
      scheme={schemeIndex(palette, saved?.scheme ?? 0, saved?.schemeOrder ?? 0)}
      palette={palette}
      fonts={fonts}
      fontPlan={planBrandFonts(fonts, fontFiles)}
      brandName={pack?.displayName?.trim() || ws?.name || "Your brand"}
      logo={logo}
      versions={versions}
    />
  );
}
