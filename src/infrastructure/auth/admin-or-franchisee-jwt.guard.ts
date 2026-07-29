import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { Request } from "express";
import { SESSION_COOKIE, SessionRealm, verifySession } from "./session";
import { SESSION_STORE, SessionStore } from "./session-store";

/**
 * Dual-realm read guard: accepts a live admin OR franchisee session. When both
 * cookies are present (one browser, two portals) the admin session wins —
 * matching the old guard's precedence.
 */
@Injectable()
export class AdminOrFranchiseeJwtGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    @Inject(SESSION_STORE) private readonly sessions: SessionStore,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const secret = this.config.get<string>("session.secret") as string;
    const idleSeconds =
      (this.config.get<number>("session.idleMinutes") ?? 60) * 60;

    const attempts: Array<{ realm: SessionRealm; role: string }> = [
      { realm: "admin", role: "admin" },
      { realm: "franchisee", role: "franchisee" },
    ];

    for (const { realm, role } of attempts) {
      const token = req.cookies?.[SESSION_COOKIE[realm]];
      if (!token || typeof token !== "string") continue;
      const claims = verifySession<{ role: string }>(
        this.jwt,
        secret,
        realm,
        token,
      );
      if (!claims || claims.role !== role) continue;
      let live: boolean;
      try {
        live = await this.sessions.touch(claims.sid, idleSeconds);
      } catch {
        throw new ServiceUnavailableException("Session store unavailable");
      }
      if (!live) continue;
      req["user"] = claims;
      return true;
    }

    throw new UnauthorizedException();
  }
}
