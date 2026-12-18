/**
 * The short onboarding (Obello-style): one question per screen.
 * Client-safe, so the screens and the page agree on order and names.
 *
 * The stored `onboarding.step` (0 About you · 1 Add samples · 2 Confirm · 3 Hue
 * · 4 First draft) is still written as screens are passed, so the dashboard
 * gate, the Voice page and older links keep working. `onboarding.screen` is
 * the furthest screen reached.
 */
import type { Onboarding } from "@/lib/voice/types";

/**
 * His order, and all of it (T9): "First the profile, then positioning, voice,
 * effects, look -- which is the design system -- offers, what it sells,
 * pricing, relationships, decisions, history." / "All these things should be
 * made in onboarding every time. Till then it will not work properly."
 *
 * site/name/audience are the profile; `position` is the CORE; writing/words
 * are the voice; `look` is the design system; `offers` is what it sells and
 * what it costs; `rules` is relationships and decisions. History is not asked
 * for -- it is what the system writes as pieces are approved.
 */
export const SCREENS = ["site", "name", "audience", "position", "writing", "look", "words", "offers", "rules", "draft"] as const;
export type ScreenKey = (typeof SCREENS)[number];
export const LAST_SCREEN = SCREENS.length - 1;

/** The old step each screen belongs to; `updateOnboarding` keeps the max. */
export const LEGACY_STEP: Record<ScreenKey, number> = { site: 0, name: 0, audience: 0, position: 0, writing: 1, look: 3, words: 2, offers: 2, rules: 2, draft: 4 };

/** Older `?step=` links (Settings, Check, the integrations callback) land on the matching screen. */
const FROM_LEGACY: ScreenKey[] = ["name", "writing", "words", "look", "draft"];
export const screenForLegacyStep = (step: number): ScreenKey => FROM_LEGACY[Math.min(4, Math.max(0, step))];

export const screenIndex = (k: ScreenKey) => SCREENS.indexOf(k);
export const isScreen = (v: unknown): v is ScreenKey => typeof v === "string" && (SCREENS as readonly string[]).includes(v);

/**
 * The furthest screen reached. Packs from before the short flow have no
 * `screen`; their old step stands in for it.
 */
export function resumeScreen(o: Onboarding): number {
  if (o.completedAt) return LAST_SCREEN;
  if (typeof o.screen === "number") return Math.min(LAST_SCREEN, Math.max(0, o.screen));
  if (!o.welcomedAt) return 0;
  const step = o.step ?? 1;
  // Named rather than numbered: these were positions in the seven-screen list
  // and silently pointed at the wrong screens once T9 added three more.
  return screenIndex(step >= 4 ? "draft" : step >= 2 ? "look" : "writing");
}
