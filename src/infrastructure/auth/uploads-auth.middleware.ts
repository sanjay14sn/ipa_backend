import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { HttpStatus } from "@nestjs/common";
import { NextFunction, Request, Response } from "express";
import { SESSION_COOKIE, SessionRealm, verifySession } from "./session";
import { SessionStore } from "./session-store";
import {
  UploadsOwnershipResolver,
  UploadsPrincipal,
  toSafeRelPath,
} from "./uploads-ownership.resolver";

const REALMS = ["admin", "franchisee", "ci"] as const satisfies readonly SessionRealm[];

/**
 * Authorizes every read under /uploads before `serve-static` hands out bytes.
 *
 * `app.useStaticAssets` is plain Express middleware — it runs OUTSIDE Nest's
 * guard pipeline, so no `@UseGuards` anywhere protects it. Every certificate,
 * delivery challan and e-signature was therefore readable by anyone who could
 * guess a filename, and certificate filenames are two sequential integers
 * (`certificates/progression-<id>-template-<id>.pdf`). This must be registered
 * BEFORE `useStaticAssets` to sit ahead of it in the Express chain.
 *
 * Two checks, in order: a live session in any realm, then per-artifact
 * ownership via UploadsOwnershipResolver. Proving only the first still let any
 * franchisee or instructor read another franchise's documents by guessing an
 * id, which is what this closes.
 *
 * An ownership failure answers 404, not 403 — a 403 confirms the artifact
 * exists and would re-open the enumeration oracle the ownership check exists to
 * close.
 *
 * Fails CLOSED on a session-store outage, matching SessionGuardBase — a 503
 * rather than a silent pass, or revocation would only hold while Redis is up.
 */
export function createUploadsAuthMiddleware(deps: {
  jwt: JwtService;
  config: ConfigService;
  sessions: SessionStore;
  ownership: UploadsOwnershipResolver;
}) {
  const { jwt, config, sessions, ownership } = deps;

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

  const notFound = (res: Response) =>
    deny(
      res,
      HttpStatus.NOT_FOUND,
      "NOT_FOUND",
      "Not found",
      "File not found",
    );

  return async (req: Request, res: Response, next: NextFunction) => {
    const secret = config.get<string>("session.secret") as string;
    const idleSeconds =
      (config.get<number>("session.idleMinutes") ?? 60) * 60;

    let principal: UploadsPrincipal | null = null;

    for (const realm of REALMS) {
      const token = req.cookies?.[SESSION_COOKIE[realm]];
      if (!token || typeof token !== "string") continue;

      const claims = verifySession<{
        role: string;
        franchiseId?: string;
        instructorId?: number;
      }>(jwt, secret, realm, token);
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
      if (!live) continue;

      principal = {
        realm,
        sub: Number((claims as any).sub),
        franchiseId: claims.franchiseId,
        instructorId: claims.instructorId,
      };
      break;
    }

    if (!principal) {
      const authHeader = req.headers.authorization;
      if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
        try {
          const payload = jwt.verify(authHeader.slice(7), { secret }) as {
            role?: string;
            sub?: number;
            franchiseId?: string;
          };
          if (payload.role === "student" || payload.role === "parent") {
            principal = {
              realm: "student",
              sub: Number(payload.sub),
              franchiseId: payload.franchiseId,
            };
          }
        } catch {
          principal = null;
        }
      }
    }

    if (!principal) {
      return deny(
        res,
        HttpStatus.UNAUTHORIZED,
        "UNAUTHORIZED",
        "Unauthorized",
        "Authentication is required to access this file",
      );
    }

    // Path traversal is rejected before the lookup: ownership is resolved BY
    // path, so a path that normalises differently here than on disk would
    // authorize one file and serve another.
    const relPath = toSafeRelPath(req.path);
    if (!relPath) return notFound(res);

    let allowed: boolean;
    try {
      allowed = await ownership.canRead(principal, relPath);
    } catch {
      // A failed ownership probe must not fall through to serve-static.
      return deny(
        res,
        HttpStatus.SERVICE_UNAVAILABLE,
        "SERVICE_UNAVAILABLE",
        "Service unavailable",
        "Unable to verify access to this file",
      );
    }
    if (!allowed) return notFound(res);

    return next();
  };
}
