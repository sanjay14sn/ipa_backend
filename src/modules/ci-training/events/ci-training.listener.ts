import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  CourseInstructorApprovedEvent,
  CourseInstructorOwnershipTransferredEvent,
  OrderManagementOrderCancelledEvent,
} from "@shared/events/domain-events.classes";
import { CITrainingService } from "../application/services/ci-training.service";

@Injectable()
export class CITrainingEventListener {
  constructor(private readonly training: CITrainingService) {}

  @OnEvent(DomainEvent.COURSE_INSTRUCTOR_APPROVED, { async: true, suppressErrors: false })
  handleCourseInstructorApproved(event: CourseInstructorApprovedEvent) {
    return this.training.onCourseInstructorApproved(event);
  }

  /**
   * Handler changed: re-stamp WAITING assignments with the new handler's
   * region. Naturally idempotent (recomputes from the current pointer), so no
   * event-idempotency guard is needed.
   */
  @OnEvent(DomainEvent.COURSE_INSTRUCTOR_OWNERSHIP_TRANSFERRED, {
    async: true,
    suppressErrors: false,
  })
  handleOwnershipTransferred(event: CourseInstructorOwnershipTransferredEvent) {
    return this.training.reRegionOpenAssignments(event.instructorId);
  }

  @OnEvent(DomainEvent.ORDER_MANAGEMENT_ORDER_CANCELLED, { async: true, suppressErrors: false })
  handleOrderCancelled(event: OrderManagementOrderCancelledEvent) {
    return this.training.onCIOrderCancelled(event);
  }
}
