import { JwtService } from "@nestjs/jwt";

/**
 * Session token profile — one HS256 JWT per login whose `jti` is the
 * server-side session id (sid). `iss`/`aud`/`typ` are pinned and enforced on
 * verify so a token minted for one realm can never pass as another realm's
 * session. The JWT `exp` is the ABSOLUTE session cap; the sliding idle window
 * lives server-side as the session record's TTL (see session-store.ts).
 */

export type SessionRealm = "admin" | "franchisee" | "ci" | "student";

const SESSION_ISSUER = "ipa";
const SESSION_TYP = "session+jwt";
const SESSION_ALG = "HS256";

const SESSION_AUDIENCE: Record<SessionRealm, string> = {
  admin: "ipa:admin",
  franchisee: "ipa:franchisee",
  ci: "ipa:ci",
  student: "ipa:student",
};

/** One httpOnly cookie per realm so admin + franchisee logins can coexist in one browser. */
export const SESSION_COOKIE: Record<SessionRealm, string> = {
  admin: "adminSession",
  franchisee: "franchiseeSession",
  ci: "ciSession",
  student: "studentSession",
};

/** The realm's user id, namespaced so one store serves all three realms. */
export function sessionPrincipal(realm: SessionRealm, sub: number): string {
  return `${realm}:${sub}`;
}

export function signSession(
  jwt: JwtService,
  secret: string,
  realm: SessionRealm,
  payload: object,
  ttlHours: number,
  sid: string,
): string {
  return jwt.sign(
    payload as any,
    {
      secret,
      algorithm: SESSION_ALG,
      expiresIn: `${ttlHours}h`,
      issuer: SESSION_ISSUER,
      audience: SESSION_AUDIENCE[realm],
      jwtid: sid,
      header: { alg: SESSION_ALG, typ: SESSION_TYP },
    } as any,
  );
}

/** Returns the claims (with `sid`) or null — never throws. Signature validity alone is NOT a live session; callers must still touch the store. */
export function verifySession<T extends { role: string }>(
  jwt: JwtService,
  secret: string,
  realm: SessionRealm,
  token: string,
): (T & { sid: string }) | null {
  try {
    const payload = jwt.verify<T & { jti?: string; sub?: unknown }>(token, {
      secret,
      algorithms: [SESSION_ALG],
      issuer: SESSION_ISSUER,
      audience: SESSION_AUDIENCE[realm],
    } as any);
    const decoded = jwt.decode(token, { complete: true }) as {
      header?: { typ?: string };
    } | null;
    if (decoded?.header?.typ !== SESSION_TYP) return null;
    if (!payload?.jti || payload.sub === undefined || payload.sub === null) {
      return null;
    }
    return { ...(payload as T), sid: payload.jti };
  } catch {
    return null;
  }
}
