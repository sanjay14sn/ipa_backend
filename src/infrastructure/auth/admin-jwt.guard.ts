import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  forwardRef,
  Inject,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { Request, Response } from "express";
import { COOKIE_ADMIN_ACCESS } from "./auth.types";
import type { AdminJwtPayload } from "./auth.types";
import { AdminAuthService } from "../../modules/platform-admin/application/services/admin-auth.service";

function getToken(req: Request): string | undefined {
  const c = req.cookies?.[COOKIE_ADMIN_ACCESS];
  if (c) return String(c);
  const h = req.headers.authorization;
  if (h?.startsWith("Bearer ")) return h.slice(7);
  return undefined;
}

function isTokenExpired(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "name" in err &&
    (err as { name: string }).name === "TokenExpiredError"
  );
}

@Injectable()
export class AdminJwtGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    @Inject(forwardRef(() => AdminAuthService))
    private readonly adminAuth: AdminAuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();
    const token = getToken(req);

    if (token) {
      try {
        const secret = this.config.get<string>("jwt.adminAccessSecret");
        const payload = this.jwt.verify<AdminJwtPayload>(token, {
          secret,
          algorithms: ["HS256"],
        });
        if (payload.role !== "admin") throw new UnauthorizedException();
        req["user"] = payload;
        return true;
      } catch (e) {
        if (!isTokenExpired(e)) throw new UnauthorizedException();
      }
    }

    const payload = await this.adminAuth.tryRotateFromRefreshCookie(req, res);
    if (!payload) throw new UnauthorizedException();
    req["user"] = payload;
    return true;
  }
}
