import { Controller, Get, UseGuards } from "@nestjs/common";
import { CourseInstructorJwtGuard } from "@infra/auth/course-instructor-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { CourseInstructorJwtPayload } from "@infra/auth/auth.types";
import { CourseInstructorAuthService } from "../application/services/course-instructor-auth.service";

@Controller("ci")
@UseGuards(CourseInstructorJwtGuard)
export class PartnerIdentityCourseInstructorAuthController {
  constructor(private readonly auth: CourseInstructorAuthService) {}

  @Get("me")
  me(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.auth.me(user);
  }
}
