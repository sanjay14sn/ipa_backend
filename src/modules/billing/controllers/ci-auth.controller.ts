import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import { CourseInstructorJwtGuard } from '@infra/auth/course-instructor-jwt.guard';
import { CourseInstructorJwtPayload } from '@infra/auth/auth.types';
import { VerifyPaymentDto } from '../application/dto/verify-payment.dto';
import { PaymentService } from '../application/services/payment.service';

@Controller('ci/billing')
@UseGuards(CourseInstructorJwtGuard)
export class BillingCiAuthController {
  constructor(private readonly payments: PaymentService) {}

  @Post('payment/verify')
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
}

