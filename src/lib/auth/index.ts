/**
 * Auth (brief §05): a signed, httpOnly session cookie. People prove who they
 * are with a one-time link sent to their email (lib/auth/tokens, lib/mail);
 * AUTH_DRIVER=dev adds one-click sign-in for seeded accounts and shows links
 * on screen, for local work only. The rest of the app depends only on `Session`.
 *
 * Email-invite flow only in v1. No public sign-up (brief §02).
 *
 * Server-only.
 */
import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getEnv } from "@/lib/env";
import { endSessions, getAccount } from "@/lib/data/auth";
import type { Session } from "./types";

const COOKIE = "hueman_session";
/** A session lasts a working day. The limit is inside the signed value, so a copied cookie stops working too. */
const MAX_AGE_S = 60 * 60 * 8;

/**
 * Onboarding's "Finish later": it lasts one sign-in, so starting or ending a
 * session clears it and the next sign-in resumes onboarding. A managed auth
 * provider must keep that: clear it in its own sign-in and sign-out hooks.
 */
export const ONBOARDING_LATER_COOKIE = "hueman_onb_later";

function sign(payload: string): string {
  return createHmac("sha256", getEnv().AUTH_SECRET).update(payload).digest("hex");
}

/** The signed value: who, until when, and the account's session_version at sign-in. */
type Signed = Session & { exp?: number; sv?: number };

function encode(session: Session, sv: number, ttlMs = MAX_AGE_S * 1000): string {
  const payload = Buffer.from(JSON.stringify({ ...session, sv, exp: Date.now() + ttlMs })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function decode(token: string): Signed | null {
  const [payload, mac] = token.split(".");
  if (!payload || !mac) return null;
  const expected = sign(payload);
  try {
    if (!timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  } catch {
    return null;
  }
  try {
    const s = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Signed;
    return typeof s.exp === "number" && s.exp > Date.now() ? s : null;
  } catch {
    return null;
  }
}

/**
 * Current session, or null. The single source of identity for the app.
 *
 * The cookie only says who signed in. The account is read again on every
 * request (once per render), so disabling a person, archiving their
 * workspace or changing their role takes effect at once, not at sign-out.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  const signed = token ? decode(token) : null;
  if (!signed) return null;
  const a = await getAccount(signed.userId);
  if (!a || a.status !== "active" || a.tenantStatus !== "active") return null;
  // Signed out since (here or on another device): this cookie is retired.
  if ((signed.sv ?? 0) !== a.sessionVersion) return null;
  return { userId: a.id, tenantId: a.tenantId, role: a.role, email: a.email };
});

export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) throw new Error("UNAUTHENTICATED");
  return s;
}

/**
 * Start a session for an account that has already proved who it is: a valid
 * one-time sign-in link, an accepted invite, or (dev only, gated by its
 * caller) the one-click sign-in for seeded accounts.
 */
export async function startSession(session: Session): Promise<void> {
  const jar = await cookies();
  const sv = (await getAccount(session.userId))?.sessionVersion ?? 0;
  jar.set(COOKIE, encode(session, sv), {
    httpOnly: true,
    sameSite: "lax",
    secure: getEnv().NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_S,
  });
  jar.delete(ONBOARDING_LATER_COOKIE);
}

/**
 * Sign out: end the session on the server, then clear the cookie. Raising the
 * account's session_version retires every copy of its session cookie (this
 * browser, other devices, a copied header), not only the one in this browser.
 */
/** The cookie the session lives in, for anything that has to set it outside a request. */
export const SESSION_COOKIE = COOKIE;

/**
 * How long a render session lasts. Long enough to draw one artboard, short
 * enough that a copy of it is worth nothing by the time anyone has it.
 */
export const RENDER_SESSION_MS = 2 * 60 * 1000;

/**
 * A session cookie for a headless browser to carry while it renders one
 * artboard (lib/visual/render).
 *
 * It is a REAL session, not a bypass, and that is the point: it is signed the
 * same way, and `getSession` checks it the same way — the account must still
 * be active, its workspace active, and its `session_version` unchanged. A
 * person signed out, disabled or archived cannot be rendered as. It differs
 * from an ordinary session only in lasting two minutes instead of a day.
 *
 * The alternative — a render endpoint that skips auth and takes a tenant id on
 * trust — is exactly the cross-tenant hole INV-1 exists to prevent. There is
 * no such path, and there should never be one.
 */
export async function renderSessionCookie(userId: string): Promise<{ name: string; value: string; expires: number }> {
  // Built from the account, never from what the caller believes. A job holds
  // a user id; the role, email and home tenant come from the row, so a cookie
  // cannot claim a tenant or a role the account does not have.
  const a = await getAccount(userId);
  if (!a || a.status !== "active" || a.tenantStatus !== "active") throw new Error("No account to render as.");
  const session: Session = { userId: a.id, tenantId: a.tenantId, role: a.role, email: a.email };
  return {
    name: COOKIE,
    value: encode(session, a.sessionVersion, RENDER_SESSION_MS),
    expires: Math.floor((Date.now() + RENDER_SESSION_MS) / 1000),
  };
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  const signed = token ? decode(token) : null;
  // Only a cookie that is still current may end the account's sessions: a
  // revoked or leaked copy must not be able to sign the person out again and
  // again (2026-11-17 round-two test).
  if (signed) {
    const a = await getAccount(signed.userId);
    if (a && (signed.sv ?? 0) === a.sessionVersion) await endSessions(a.id);
  }
  jar.delete(COOKIE);
  jar.delete(ONBOARDING_LATER_COOKIE);
}
