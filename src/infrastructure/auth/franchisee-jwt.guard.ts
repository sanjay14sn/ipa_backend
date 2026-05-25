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
import { COOKIE_FRANCHISEE_ACCESS } from "./auth.types";
import type { FranchiseeJwtPayload } from "./auth.types";
import { FranchiseeAuthService } from "@partner-identity/application/services/franchisee-auth.service";

function getToken(req: Request): string | undefined {
  const c = req.cookies?.[COOKIE_FRANCHISEE_ACCESS];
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
export class FranchiseeJwtGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    @Inject(forwardRef(() => FranchiseeAuthService))
    private readonly franchiseeAuth: FranchiseeAuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();
    const token = getToken(req);

    if (token) {
      try {
        const secret = this.config.get<string>("jwt.franchiseeAccessSecret");
        const payload = this.jwt.verify<FranchiseeJwtPayload>(token, {
          secret,
          algorithms: ["HS256"],
        });
        if (payload.role !== "franchisee") throw new UnauthorizedException();
        req["user"] = payload;
        return true;
      } catch (e) {
        if (!isTokenExpired(e)) throw new UnauthorizedException();
      }
    }

    const payload = await this.franchiseeAuth.tryRotateFromRefreshCookie(
      req,
      res,
    );
    if (!payload) throw new UnauthorizedException();
    req["user"] = payload;
    return true;
  }
}
