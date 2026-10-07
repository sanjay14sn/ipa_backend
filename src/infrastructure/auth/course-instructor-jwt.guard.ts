import { Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { ExecutionContext } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import type { Request } from "express";
import type { SessionRealm } from "./session";
import { SESSION_STORE, SessionStore } from "./session-store";
import { SessionGuardBase } from "./session-guard.base";

@Injectable()
export class CourseInstructorJwtGuard extends SessionGuardBase {
  protected override readonly realm: SessionRealm = "ci";
  protected override readonly expectedRole = "course-instructor";

  constructor(
    jwt: JwtService,
    config: ConfigService,
    @Inject(SESSION_STORE) sessions: SessionStore,
  ) {
    super(jwt, config, sessions);
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const authHeader = request.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.slice("Bearer ".length).trim();
      try {
        const payload = this.jwt.verify(token, {
          secret: this.config.get<string>("session.secret"),
        }) as { role?: string };
        if (payload.role !== "course-instructor") {
          throw new UnauthorizedException("Invalid role");
        }
        (request as Request & { user?: unknown }).user = payload;
        return true;
      } catch {
        throw new UnauthorizedException("Invalid token");
      }
    }
    return super.canActivate(context);
  }
}
