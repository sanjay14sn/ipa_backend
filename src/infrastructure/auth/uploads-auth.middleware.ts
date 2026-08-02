import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { HttpStatus } from "@nestjs/common";
import { NextFunction, Request, Response } from "express";
import { SESSION_COOKIE, SessionRealm, verifySession } from "./session";
import { SessionStore } from "./session-store";

const REALMS: SessionRealm[] = ["admin", "franchisee", "ci"];

/**
 * I1 (interim): require a live session before `serve-static` hands out
 * anything under /uploads.
 *
 * `app.useStaticAssets` is plain Express middleware — it runs OUTSIDE Nest's
 * guard pipeline, so no `@UseGuards` anywhere protects it. Every certificate,
 * delivery challan and e-signature was therefore readable by anyone who could
 * guess a filename, and certificate filenames are two sequential integers
 * (`certificates/progression-<id>-template-<id>.pdf`). This must be registered
 * BEFORE `useStaticAssets` to sit ahead of it in the Express chain.
 *
 * Deliberately coarse: it proves *a* live session, not ownership of the
 * artifact, so a franchisee who guesses another franchise's certificate id can
 * still fetch it. That is 1.1's job (per-artifact authorization behind real
 * controllers, plus random filename suffixes). What this closes today is
 * anonymous internet-wide access.
 *
 * Fails CLOSED on a session-store outage, matching SessionGuardBase — a 503
 * rather than a silent pass, or revocation would only hold while Redis is up.
 */
export function createUploadsAuthMiddleware(deps: {
  jwt: JwtService;
  config: ConfigService;
  sessions: SessionStore;
}) {
  const { jwt, config, sessions } = deps;

  const deny = (
    res: Response,
    status: number,
    code: string,
    title: string,
    message: string,
  ) => {
    // The Nest exception filter never sees this middleware, so mirror its body
    // shape by hand — the frontend's error parsing keys off `code`.
    res.status(status).json({
      success: false,
      statusCode: status,
      code,
      title,
      message,
    });
  };

  return async (req: Request, res: Response, next: NextFunction) => {
    const secret = config.get<string>("session.secret") as string;
    const idleSeconds =
      (config.get<number>("session.idleMinutes") ?? 60) * 60;

    for (const realm of REALMS) {
      const token = req.cookies?.[SESSION_COOKIE[realm]];
      if (!token || typeof token !== "string") continue;

      const claims = verifySession<{ role: string }>(
        jwt,
        secret,
        realm,
        token,
      );
      if (!claims) continue;

      let live: boolean;
      try {
        live = await sessions.touch(claims.sid, idleSeconds);
      } catch {
        return deny(
          res,
          HttpStatus.SERVICE_UNAVAILABLE,
          "SERVICE_UNAVAILABLE",
          "Service unavailable",
          "Session store unavailable",
        );
      }
      if (live) return next();
    }

    return deny(
      res,
      HttpStatus.UNAUTHORIZED,
      "UNAUTHORIZED",
      "Unauthorized",
      "Authentication is required to access this file",
    );
  };
}
