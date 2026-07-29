import { Body, Controller, Get, Post, Res, UseGuards } from "@nestjs/common";
import { Response } from "express";
import { CourseInstructorJwtGuard } from "@infra/auth/course-instructor-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { CourseInstructorJwtPayload } from "@infra/auth/auth.types";
import { CourseInstructorAuthService } from "../application/services/course-instructor-auth.service";
import { ChangeCourseInstructorPasswordDto } from "../application/dto/change-course-instructor-password.dto";

@Controller("ci")
@UseGuards(CourseInstructorJwtGuard)
export class PartnerIdentityCourseInstructorAuthController {
  constructor(private readonly auth: CourseInstructorAuthService) {}

  @Get("me")
  me(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.auth.me(user);
  }

  @Post("change-password")
  changePassword(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Body() dto: ChangeCourseInstructorPasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.auth.changePassword(user, dto, res);
  }
}
