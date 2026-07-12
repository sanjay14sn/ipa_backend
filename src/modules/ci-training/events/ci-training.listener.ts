import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  CourseInstructorApprovedEvent,
  OrderManagementOrderCancelledEvent,
  PaymentAbandonedEvent,
  PaymentCapturedEvent,
} from "@shared/events/domain-events.classes";
import { CITrainingService } from "../application/services/ci-training.service";

@Injectable()
export class CITrainingEventListener {
  constructor(private readonly training: CITrainingService) {}

  @OnEvent(DomainEvent.PAYMENT_CAPTURED, { async: true, suppressErrors: false })
  handlePaymentCaptured(
    event: PaymentCapturedEvent & { ciTrainingReceivableId?: number | null },
  ) {
    return this.training.onPaymentCaptured(event);
  }

  @OnEvent(DomainEvent.PAYMENT_ABANDONED, { async: true, suppressErrors: false })
  handlePaymentAbandoned(event: PaymentAbandonedEvent) {
    return this.training.onPaymentAbandoned(event);
  }

  @OnEvent(DomainEvent.COURSE_INSTRUCTOR_APPROVED, { async: true, suppressErrors: false })
  handleCourseInstructorApproved(event: CourseInstructorApprovedEvent) {
    return this.training.onCourseInstructorApproved(event);
  }

  @OnEvent(DomainEvent.ORDER_MANAGEMENT_ORDER_CANCELLED, { async: true, suppressErrors: false })
  handleOrderCancelled(event: OrderManagementOrderCancelledEvent) {
    return this.training.onCIOrderCancelled(event);
  }
}
