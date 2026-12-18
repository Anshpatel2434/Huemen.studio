"use client";

/**
 * The infographic templates (T6) -- his seven kinds, drawn as components.
 *
 * "Visuals are written as code and rendered. They are not generated as
 * pictures" (07-visual-system/how-visuals-are-made.md). These are the code.
 * The model supplies the parts (lib/visual/infographic); nothing here invents
 * content, and nothing here accepts markup from a model.
 *
 * Every size, gap, corner and letter-spacing comes from the workspace's own
 * token set (T7, lib/visual/tokens), so training the design system changes
 * these too, and the legibility floor measures what they actually draw.
 *
 * His layout rules, applied here rather than asked for:
 *  - rule 6, chart colours: the accent marks the ONE thing that matters,
 *    everything else neutral;
 *  - rule 7 and eye-reads check 3: never by colour alone, so an emphasised
 *    item also carries a mark or weight;
 *  - rule 5: nothing decorative. No grid lines, no borders, no chrome;
 *  - eye-reads check 1: a label sits nearer its own item than any other, which
 *    is why the gaps inside a group and between groups come from different
 *    steps of the one scale.
 */
import type { CSSProperties } from "react";
import { mix, paint, type Scheme } from "@/lib/visual/schemes";
import { TYPE_BASE, TYPE_UNIT, type Tweaks } from "@/lib/visual/design";
import { listIsTwoColumn, type Infographic, type InfographicItem } from "@/lib/visual/infographic";
import type { DesignTokens } from "@/lib/visual/tokens";
import { Frame } from "./visual-layouts";

/** The same ramp the other artboards draw with, and the floor measures. */
const fz = (n: number, t: Tweaks, base = TYPE_BASE) => `${((n * TYPE_UNIT * 100) / base * t.scale).toFixed(3)}cqw`;
/** A spacing step as a share of the frame, so the scale survives any canvas size. */
const sp = (px: number) => `${((px * 100) / TYPE_BASE).toFixed(3)}cqw`;
const MONO = "var(--font-mono)";

export interface InfoProps {
  info: Infographic;
  w: number;
  h: number;
  s: Scheme;
  t: Tweaks;
  tokens: DesignTokens;
  fonts: { display: string; body: string };
  brand: string;
  frameRef?: (el: HTMLDivElement | null) => void;
}

/** The one infographic entry point: his kind decides the layout. */
export function InfographicBoard(props: InfoProps) {
  const { info, w, h, s, t, tokens, fonts, brand, frameRef } = props;
  const p = paint(s, t, "normal");

  // Gaps from one scale: tight within a group, several steps between sections.
  // "The same gap everywhere reads as a template" -- his floor.
  const within = tokens.spacing.scale[2] ?? 12;
  const between = tokens.spacing.scale[5] ?? 32;
  const pad = tokens.spacing.scale[6] ?? 48;

  const body: CSSProperties = { fontFamily: fonts.body, lineHeight: tokens.leading.body, letterSpacing: `${tokens.tracking.body}em` };
  const ink = p.words;
  const quiet = { ...body, color: ink, opacity: 0.66 };

  return (
    <Frame w={w} h={h} bg={p.bg} fg={ink} frameRef={frameRef}>
      <div className="absolute inset-0 flex flex-col" style={{ padding: sp(pad), gap: sp(between) }}>
        {/* His rule 2: the title says the point, not the topic. It is the
            thing that stands out, so nothing else competes with it. */}
        <h2
          data-part="headline"
          style={{
            fontFamily: fonts.display,
            fontSize: fz(0.95, t),
            lineHeight: tokens.leading.heading,
            letterSpacing: `${tokens.tracking.heading}em`,
            color: ink,
            margin: 0,
          }}
        >
          {info.title}
        </h2>

        <div className="grow min-h-0 flex flex-col justify-center" style={{ gap: sp(within) }}>
          <Body {...props} p={p} within={within} between={between} body={body} ink={ink} />
        </div>

        <div className="flex items-end justify-between shrink-0" style={{ gap: sp(within) }}>
          <span className="uppercase truncate" style={{ ...quiet, fontFamily: MONO, fontSize: fz(0.6, t), letterSpacing: `${tokens.tracking.caps}em` }}>
            {brand}
          </span>
          {/* His check: "the source is on the image". Small, never hidden. */}
          {info.source ? (
            <span className="truncate text-right" style={{ ...quiet, fontSize: fz(0.6, t), maxWidth: "62%" }}>
              {info.source}
            </span>
          ) : null}
        </div>
      </div>
    </Frame>
  );
}

type BodyProps = InfoProps & {
  p: ReturnType<typeof paint>;
  within: number;
  between: number;
  body: CSSProperties;
  ink: string;
};

function Body(props: BodyProps) {
  switch (props.info.kind) {
    case "stat": return <Stat {...props} />;
    case "chart": return <Chart {...props} />;
    case "comparison": return <Comparison {...props} />;
    case "process": return <Ordered {...props} numbered />;
    case "timeline": return <Timeline {...props} />;
    case "list": return <Listing {...props} />;
    case "framework": return <Framework {...props} />;
  }
}

/** "One number, large. One line saying what it means." */
function Stat({ info, t, tokens, fonts, body, ink, p, within }: BodyProps) {
  const it = info.items[0];
  if (!it) return null;
  return (
    <div className="flex flex-col" style={{ gap: sp(within) }}>
      <span
        style={{
          fontFamily: fonts.display,
          // The top of the token scale: this is the thing that must dominate.
          fontSize: fz((tokens.typeScale.at(-1) ?? 3) * 0.95, t),
          lineHeight: tokens.leading.heading,
          letterSpacing: `${tokens.tracking.heading}em`,
          color: p.showMarks ? p.accent : ink,
        }}
      >
        {it.value || it.label}
      </span>
      <span style={{ ...body, color: ink, fontSize: fz(0.78, t) }}>{it.value ? it.label : ""}</span>
      {it.note ? <span style={{ ...body, color: ink, opacity: 0.66, fontSize: fz(0.66, t) }}>{it.note}</span> : null}
    </div>
  );
}

/**
 * "One chart, one point." Bars, because a bar is the one chart that reads at
 * a glance on a phone and needs no axis furniture. Labelled directly -- his
 * rule 3, "avoid a separate key where possible" -- so there is no legend.
 */
function Chart({ info, t, tokens, body, ink, p, within }: BodyProps) {
  const nums = info.items.map((i) => Number(String(i.value ?? "").replace(/[^\d.-]/g, "")));
  const max = Math.max(...nums.filter(Number.isFinite), 0) || 1;
  return (
    <div className="flex flex-col" style={{ gap: sp(within) }}>
      {info.items.map((it, i) => {
        const n = Number.isFinite(nums[i]) ? nums[i] : 0;
        // His rule 6: the accent marks the one that matters, the rest neutral.
        const marked = !!it.emphasis;
        return (
          <div key={`${it.label}-${i}`} className="flex flex-col" style={{ gap: sp(Math.max(2, tokens.spacing.scale[0] ?? 4)) }}>
            <div className="flex items-baseline justify-between" style={{ gap: sp(within) }}>
              {/* Never colour alone: the one that matters is also the heavier label. */}
              <span className="truncate" style={{ ...body, color: ink, fontSize: fz(0.68, t), fontWeight: marked ? 600 : 400 }}>{it.label}</span>
              <span style={{ ...body, color: ink, fontSize: fz(0.68, t), fontWeight: marked ? 600 : 400 }}>{it.value}</span>
            </div>
            <div
              aria-hidden="true"
              style={{
                height: sp(tokens.spacing.scale[2] ?? 12),
                width: `${Math.max(2, Math.min(100, (n / max) * 100))}%`,
                background: marked && p.showMarks ? p.accent : ink,
                opacity: marked ? 1 : 0.28,
                borderRadius: `${tokens.radius.sm}px`,
              }}
            />
          </div>
        );
      })}
    </div>
  );
}

/** "Two columns." */
function Comparison({ info, t, tokens, fonts, body, ink, p, within, between }: BodyProps) {
  const half = Math.ceil(info.items.length / 2);
  const cols: [InfographicItem[], InfographicItem[]] = [info.items.slice(0, half), info.items.slice(half)];
  const heads = info.sides ?? ["", ""];
  return (
    <div className="grid grid-cols-2" style={{ gap: sp(between) }}>
      {cols.map((col, c) => (
        <div key={c} className="flex flex-col" style={{ gap: sp(within) }}>
          {heads[c] ? (
            <span
              className="uppercase"
              style={{ fontFamily: MONO, fontSize: fz(0.6, t), letterSpacing: `${tokens.tracking.caps}em`, color: c === 1 && p.showMarks ? p.accent : ink, opacity: c === 1 ? 1 : 0.66 }}
            >
              {heads[c]}
            </span>
          ) : null}
          {col.map((it, i) => (
            <div key={`${it.label}-${i}`} className="flex flex-col">
              <span style={{ ...body, color: ink, fontSize: fz(0.72, t), fontWeight: it.emphasis ? 600 : 400, fontFamily: fonts.body }}>{it.label}</span>
              {it.note ? <span style={{ ...body, color: ink, opacity: 0.66, fontSize: fz(0.62, t) }}>{it.note}</span> : null}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** "One column, top to bottom, numbered." */
function Ordered({ info, t, tokens, fonts, body, ink, p, within, numbered }: BodyProps & { numbered?: boolean }) {
  return (
    <ol className="flex flex-col list-none p-0 m-0" style={{ gap: sp(within) }}>
      {info.items.map((it, i) => (
        <li key={`${it.label}-${i}`} className="flex items-baseline" style={{ gap: sp(tokens.spacing.scale[2] ?? 12) }}>
          {numbered ? (
            <span
              className="shrink-0 tabular-nums"
              style={{ fontFamily: fonts.display, fontSize: fz(0.72, t), color: it.emphasis && p.showMarks ? p.accent : ink, opacity: it.emphasis ? 1 : 0.45 }}
            >
              {String(i + 1).padStart(2, "0")}
            </span>
          ) : null}
          <span className="flex flex-col min-w-0">
            <span style={{ ...body, color: ink, fontSize: fz(0.72, t), fontWeight: it.emphasis ? 600 : 400 }}>{it.label}</span>
            {it.note ? <span style={{ ...body, color: ink, opacity: 0.66, fontSize: fz(0.62, t) }}>{it.note}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** "A line with dated points." */
function Timeline({ info, t, tokens, fonts, body, ink, p, within }: BodyProps) {
  return (
    <ol className="flex flex-col list-none p-0 m-0" style={{ gap: sp(within) }}>
      {info.items.map((it, i) => (
        <li key={`${it.label}-${i}`} className="flex items-baseline" style={{ gap: sp(tokens.spacing.scale[3] ?? 16) }}>
          <span
            className="shrink-0 uppercase tabular-nums"
            style={{ fontFamily: MONO, fontSize: fz(0.62, t), letterSpacing: `${tokens.tracking.caps}em`, color: it.emphasis && p.showMarks ? p.accent : ink, opacity: it.emphasis ? 1 : 0.55, minWidth: "22%" }}
          >
            {it.value || "—"}
          </span>
          <span className="flex flex-col min-w-0">
            <span style={{ ...body, color: ink, fontSize: fz(0.72, t), fontWeight: it.emphasis ? 600 : 400, fontFamily: fonts.body }}>{it.label}</span>
            {it.note ? <span style={{ ...body, color: ink, opacity: 0.66, fontSize: fz(0.62, t) }}>{it.note}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** "One column, or two for more than six items." */
function Listing(props: BodyProps) {
  const two = listIsTwoColumn(props.info.items.length);
  if (!two) return <Ordered {...props} />;
  const half = Math.ceil(props.info.items.length / 2);
  return (
    <div className="grid grid-cols-2" style={{ gap: sp(props.between) }}>
      <Ordered {...props} info={{ ...props.info, items: props.info.items.slice(0, half) }} />
      <Ordered {...props} info={{ ...props.info, items: props.info.items.slice(half) }} />
    </div>
  );
}

/** "Parts and how they relate." Stacked blocks, the related ones sharing a ground. */
function Framework({ info, t, tokens, fonts, body, ink, p, within }: BodyProps) {
  return (
    <div className="flex flex-col" style={{ gap: sp(within) }}>
      {info.items.map((it, i) => (
        <div
          key={`${it.label}-${i}`}
          className="flex flex-col"
          style={{
            padding: sp(tokens.spacing.scale[3] ?? 16),
            borderRadius: `${tokens.radius.md}px`,
            // Alike means the same kind: every part is styled one way, and the
            // one that carries the point is the one filled. The quiet parts
            // get a faint GROUND, never a faint block -- fading the whole
            // thing takes the words down with it, which is the exact failure
            // the legibility floor exists to stop.
            background: it.emphasis && p.showMarks ? p.accent : mix(p.bg, ink, 0.07),
          }}
        >
          <span style={{ ...body, fontFamily: fonts.display, fontSize: fz(0.72, t), color: it.emphasis ? p.bg : ink }}>{it.label}</span>
          {it.note ? <span style={{ ...body, fontSize: fz(0.62, t), color: it.emphasis ? p.bg : ink, opacity: 0.75 }}>{it.note}</span> : null}
        </div>
      ))}
    </div>
  );
}
