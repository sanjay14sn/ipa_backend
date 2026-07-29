import { CookieOptions, Response } from "express";
import { SESSION_COOKIE, SessionRealm } from "./session";
import { LEGACY_AUTH_COOKIES } from "./auth.types";

/**
 * Single cookie helper for all three realms. Set and clear share the SAME
 * attributes — Express only clears a cookie whose attributes match, and the
 * old split helpers (admin honored COOKIE_DOMAIN, franchisee/CI did not)
 * left stale duplicates behind.
 */
function baseOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "strict",
    // NODE_ENV=production is the only switch that makes cookies Secure — prod
    // sits behind TLS-terminating nginx; dev is plain-HTTP localhost.
    secure: process.env.NODE_ENV === "production",
    path: "/",
  };
}

export function sessionCookieOptions(domain?: string): CookieOptions {
  const opts = baseOptions();
  if (domain) opts.domain = domain;
  return opts;
}

export function writeSessionCookie(
  res: Response,
  realm: SessionRealm,
  token: string,
  maxAgeMs: number,
  domain?: string,
): void {
  purgeLegacyAuthCookies(res, domain);
  res.cookie(SESSION_COOKIE[realm], token, {
    ...sessionCookieOptions(domain),
    maxAge: maxAgeMs,
  });
}

/** Drop all variants (host-only, Domain=localhost, configured domain) to avoid duplicate cookies. */
export function clearSessionCookie(
  res: Response,
  realm: SessionRealm,
  domain?: string,
): void {
  purgeLegacyAuthCookies(res, domain);
  const name = SESSION_COOKIE[realm];
  const opts = baseOptions();
  res.clearCookie(name, opts);
  res.clearCookie(name, { ...opts, domain: "localhost" });
  if (domain && domain !== "localhost") {
    res.clearCookie(name, { ...opts, domain });
  }
}

/** One-release cleanup: old dual-token cookies would otherwise sit in browsers until their 7d maxAge. */
export function purgeLegacyAuthCookies(res: Response, domain?: string): void {
  for (const name of LEGACY_AUTH_COOKIES) {
    res.clearCookie(name, { path: "/" });
    res.clearCookie(name, { path: "/", domain: "localhost" });
    if (domain && domain !== "localhost") {
      res.clearCookie(name, { path: "/", domain });
    }
  }
}
