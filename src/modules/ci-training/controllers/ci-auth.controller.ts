import { Controller, Get, Param, ParseIntPipe, Post, UseGuards } from "@nestjs/common";
import { CourseInstructorJwtGuard } from "@infra/auth/course-instructor-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { CourseInstructorJwtPayload } from "@infra/auth/auth.types";
import { BillingCommandFacade } from "@billing/application/facades/billing-command.facade";
import { ReceivablesReadFacade } from "@receivables/application/services/receivables-read.facade";
import { CITrainingService } from "../application/services/ci-training.service";

@Controller("ci/training")
@UseGuards(CourseInstructorJwtGuard)
export class CITrainingCiAuthController {
  constructor(
    private readonly training: CITrainingService,
    private readonly receivablesReads: ReceivablesReadFacade,
    private readonly billingCommands: BillingCommandFacade,
  ) {}

  @Get("receivables")
  listReceivables(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.receivablesReads.getTrainingPlanForInstructor(
      user.instructorId,
    );
  }

  @Post("receivables/:id/pay")
  async payReceivable(
    @Param("id", ParseIntPipe) receivableItemId: number,
    @CurrentUser() user: CourseInstructorJwtPayload,
  ) {
    // Receivables validates ownership, liveness and the sequential unlock
    // order, then billing opens the checkout with the validated charge facts.
    const payable = await this.receivablesReads.getPayableTrainingFeeItem({
      receivableItemId,
      courseInstructorId: user.instructorId,
    });
    return this.billingCommands.initiateTrainingFeeItemPayment({
      courseInstructorId: user.instructorId,
      receivableItemId,
      amount: payable.amount,
      agreementId: payable.agreementId,
      franchiseId: payable.franchiseId,
      ownerFranchiseeId: payable.ownerFranchiseeId,
    });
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
