import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { Request, Response } from "express";
import { LoginCourseInstructorDto } from "../application/dto/login-course-instructor.dto";
import { CourseInstructorAuthService } from "../application/services/course-instructor-auth.service";
import { CourseInstructorJwtGuard } from "@infra/auth/course-instructor-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { CourseInstructorJwtPayload } from "@infra/auth/auth.types";

@Controller("ci")
export class PartnerIdentityCourseInstructorPublicController {
  constructor(private readonly auth: CourseInstructorAuthService) {}

  @Post("login")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  login(
    @Body() dto: LoginCourseInstructorDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.login(dto, res);
  }

  @Get("me")
  @UseGuards(CourseInstructorJwtGuard)
  me(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.auth.me(user);
  }

  /**
   * Deliberately unguarded + idempotent: an idle-expired session (dead server
   * record, cookie still present) must always be able to log out and get its
   * cookies cleared — a guarded logout 401s and strands the browser in a
   * redirect loop.
   */
  @Post("logout")
  @HttpCode(200)
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.auth.logout(req, res);
  }
}
