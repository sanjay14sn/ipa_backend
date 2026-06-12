import { CanActivate, ExecutionContext, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { Request, Response } from "express";

function isTokenExpired(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "name" in err &&
    (err as { name: string }).name === "TokenExpiredError"
  );
}

/**
 * Shared token-verify + refresh-rotate flow for all role-scoped JWT guards.
 * Subclasses declare cookieName, secretKey, expectedRole, and implement tryRotate().
 */
export abstract class JwtGuardBase implements CanActivate {
  protected abstract readonly cookieName: string;
  protected abstract readonly secretKey: string;
  protected abstract readonly expectedRole: string;

  constructor(
    protected readonly jwt: JwtService,
    protected readonly config: ConfigService,
  ) {}

  protected abstract tryRotate(req: Request, res: Response): Promise<unknown>;

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();

    const cookie = req.cookies?.[this.cookieName];
    const auth = req.headers.authorization;
    const token = cookie
      ? String(cookie)
      : auth?.startsWith("Bearer ")
        ? auth.slice(7)
        : undefined;

    if (token) {
      try {
        const secret = this.config.get<string>(this.secretKey);
        const payload = this.jwt.verify(token, {
          secret,
          algorithms: ["HS256"],
        }) as { role: string };
        if (payload.role !== this.expectedRole) throw new UnauthorizedException();
        req["user"] = payload;
        return true;
      } catch (e) {
        if (!isTokenExpired(e)) throw new UnauthorizedException();
      }
    }

    const payload = await this.tryRotate(req, res);
    if (!payload) throw new UnauthorizedException();
    req["user"] = payload;
    return true;
  }
}
