import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { Request } from "express";
import { COOKIE_ADMIN_ACCESS, COOKIE_FRANCHISEE_ACCESS } from "./auth.types";
import type { AdminJwtPayload, FranchiseeJwtPayload } from "./auth.types";

function bearer(req: Request): string | undefined {
  const h = req.headers.authorization;
  if (h?.startsWith("Bearer ")) return h.slice(7);
  return undefined;
}

@Injectable()
export class AdminOrFranchiseeJwtGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const adminCookie = req.cookies?.[COOKIE_ADMIN_ACCESS];
    const franchiseeCookie = req.cookies?.[COOKIE_FRANCHISEE_ACCESS];
    const token = bearer(req) ?? adminCookie ?? franchiseeCookie;
    if (!token) throw new UnauthorizedException();

    const adminSecret = this.config.get<string>("jwt.adminAccessSecret");
    const franchiseeSecret = this.config.get<string>(
      "jwt.franchiseeAccessSecret",
    );

    try {
      const payload = this.jwt.verify<AdminJwtPayload>(token, {
        secret: adminSecret,
        algorithms: ["HS256"],
      });
      if (payload.role === "admin") {
        req["user"] = payload;
        return true;
      }
    } catch {
      /* try franchisee */
    }

    try {
      const payload = this.jwt.verify<FranchiseeJwtPayload>(token, {
        secret: franchiseeSecret,
        algorithms: ["HS256"],
      });
      if (payload.role === "franchisee") {
        req["user"] = payload;
        return true;
      }
    } catch {
      /* fall through */
    }

    throw new UnauthorizedException();
  }
}
