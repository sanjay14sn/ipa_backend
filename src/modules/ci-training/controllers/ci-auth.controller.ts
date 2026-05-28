import { Controller, Get, Param, ParseIntPipe, Post, UseGuards } from "@nestjs/common";
import { CourseInstructorJwtGuard } from "@infra/auth/course-instructor-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { CourseInstructorJwtPayload } from "@infra/auth/auth.types";
import { CITrainingService } from "../application/services/ci-training.service";

@Controller("ci/training")
@UseGuards(CourseInstructorJwtGuard)
export class CITrainingCiAuthController {
  constructor(private readonly training: CITrainingService) {}

  @Get("receivables")
  listReceivables(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.training.getReceivablesForCI(user.instructorId);
  }

  @Post("receivables/:id/pay")
  payReceivable(
    @Param("id", ParseIntPipe) receivableId: number,
    @CurrentUser() user: CourseInstructorJwtPayload,
  ) {
    return this.training.initiateReceivablePayment(receivableId, user.instructorId);
  }

  @Get("progress")
  progress(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.training.getTrainingProgress(user.instructorId);
  }

  @Get("upcoming")
  upcoming(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.training.getUpcomingTraining(user.instructorId);
  }
}
