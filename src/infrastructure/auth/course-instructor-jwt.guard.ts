import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  Inject,
  forwardRef,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { Request, Response } from "express";
import { COOKIE_CI_ACCESS } from "./auth.types";
import type { CourseInstructorJwtPayload } from "./auth.types";
import { CourseInstructorAuthService } from "@partner-identity/application/services/course-instructor-auth.service";

function getToken(req: Request): string | undefined {
  const cookie = req.cookies?.[COOKIE_CI_ACCESS];
  if (cookie) return String(cookie);
  const auth = req.headers.authorization;
  if (auth?.startsWith("Bearer ")) return auth.slice(7);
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
export class CourseInstructorJwtGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    @Inject(forwardRef(() => CourseInstructorAuthService))
    private readonly ciAuth: CourseInstructorAuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();
    const token = getToken(req);

    if (token) {
      try {
        const secret = this.config.get<string>(
          "jwt.courseInstructorAccessSecret",
        );
        const payload = this.jwt.verify<CourseInstructorJwtPayload>(token, {
          secret,
          algorithms: ["HS256"],
        });
        if (payload.role !== "course-instructor")
          throw new UnauthorizedException();
        req["user"] = payload;
        return true;
      } catch (error) {
        if (!isTokenExpired(error)) throw new UnauthorizedException();
      }
    }

    const payload = await this.ciAuth.tryRotateFromRefreshCookie(req, res);
    if (!payload) throw new UnauthorizedException();
    req["user"] = payload;
    return true;
  }
}
