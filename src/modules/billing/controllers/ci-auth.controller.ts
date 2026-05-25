import { Body, Controller, Post, UseGuards } from "@nestjs/common";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import { CourseInstructorJwtGuard } from "@infra/auth/course-instructor-jwt.guard";
import type { CourseInstructorJwtPayload } from "@infra/auth/auth.types";
import { AbandonPaymentDto } from "../application/dto/abandon-payment.dto";
import { VerifyPaymentDto } from "../application/dto/verify-payment.dto";
import { PaymentService } from "../application/services/payment.service";

@Controller("ci/billing")
@UseGuards(CourseInstructorJwtGuard)
export class BillingCiAuthController {
  constructor(private readonly payments: PaymentService) {}

  @Post("payment/verify")
  verify(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Body() dto: VerifyPaymentDto,
  ) {
    return this.payments.verifyCourseInstructorPayment({
      courseInstructorId: user.instructorId,
      razorpayOrderId: dto.razorpayOrderId,
      razorpayPaymentId: dto.razorpayPaymentId,
      signature: dto.signature,
    });
  }

  @Post("payment/abandon")
  abandon(
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Body() dto: AbandonPaymentDto,
  ) {
    return this.payments.reportPaymentAbandoned({
      courseInstructorId: user.instructorId,
      franchiseeId: null,
      paymentId: dto.paymentId,
      razorpayOrderId: dto.razorpayOrderId,
      note: dto.note,
    });
  }
}
