import {
  CanActivate,
  ExecutionContext,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { Request } from "express";
import { SESSION_COOKIE, SessionRealm, verifySession } from "./session";
import { SessionStore } from "./session-store";

/**
 * Validates the realm's session cookie and attaches req.user.
 * A valid signature alone is not enough — the server-side record must still
 * exist (revoked at logout / idle-expired after session.idleMinutes), and the
 * touch re-arms the idle window. Store outages fail CLOSED: a 503 here, never
 * a silent pass, or logout-revocation would only hold while the store is up.
 */
export abstract class SessionGuardBase implements CanActivate {
  protected abstract readonly realm: SessionRealm;
  protected abstract readonly expectedRole: string;

  constructor(
    protected readonly jwt: JwtService,
    protected readonly config: ConfigService,
    protected readonly sessions: SessionStore,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const token = req.cookies?.[SESSION_COOKIE[this.realm]];
    if (!token || typeof token !== "string") throw new UnauthorizedException();

    const claims = verifySession<{ role: string }>(
      this.jwt,
      this.config.get<string>("session.secret") as string,
      this.realm,
      token,
    );
    if (!claims || claims.role !== this.expectedRole) {
      throw new UnauthorizedException();
    }

    let live: boolean;
    try {
      live = await this.sessions.touch(
        claims.sid,
        (this.config.get<number>("session.idleMinutes") ?? 60) * 60,
      );
    } catch {
      throw new ServiceUnavailableException("Session store unavailable");
    }
    if (!live) throw new UnauthorizedException();

    req["user"] = claims;
    return true;
  }
}
