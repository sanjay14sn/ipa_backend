import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import { CourseInstructorJwtGuard } from "@infra/auth/course-instructor-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { CourseInstructorJwtPayload } from "@infra/auth/auth.types";
import { CourseInstructorAuthService } from "../application/services/course-instructor-auth.service";
import { CompleteTourDto } from "../application/dto/complete-tour.dto";

@Controller("ci")
@UseGuards(CourseInstructorJwtGuard)
export class PartnerIdentityCourseInstructorAuthController {
  constructor(private readonly auth: CourseInstructorAuthService) {}

  @Get("me")
  me(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.auth.me(user);
  }

  @Post("me/tours/complete")
  completeTour(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Body() dto: CompleteTourDto,
  ) {
    return this.auth.markTourComplete(user.instructorId, dto);
  }
}
