import { Injectable, Inject, forwardRef } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { Request, Response } from "express";
import { COOKIE_CI_ACCESS } from "./auth.types";
import { CourseInstructorAuthService } from "@partner-identity/application/services/course-instructor-auth.service";
import { JwtGuardBase } from "./jwt-guard.base";

@Injectable()
export class CourseInstructorJwtGuard extends JwtGuardBase {
  protected override readonly cookieName = COOKIE_CI_ACCESS;
  protected override readonly secretKey = "jwt.courseInstructorAccessSecret";
  protected override readonly expectedRole = "course-instructor";

  constructor(
    jwt: JwtService,
    config: ConfigService,
    @Inject(forwardRef(() => CourseInstructorAuthService))
    private readonly ciAuth: CourseInstructorAuthService,
  ) {
    super(jwt, config);
  }

  protected override tryRotate(req: Request, res: Response) {
    return this.ciAuth.tryRotateFromRefreshCookie(req, res);
  }
}
