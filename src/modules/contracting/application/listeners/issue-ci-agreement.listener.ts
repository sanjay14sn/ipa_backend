import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { CourseInstructorApprovedEvent } from "@shared/events/domain-events.classes";
import { EventIdempotencyRepository } from "@shared/repository/event-idempotency.repository";
import { AgreementsService } from "../services/agreements.service";

@Injectable()
export class IssueCiAgreementListener {
  constructor(
    private readonly agreements: AgreementsService,
    private readonly idempotency: EventIdempotencyRepository,
  ) {}

  @OnEvent(DomainEvent.COURSE_INSTRUCTOR_APPROVED, { async: true, suppressErrors: false })
  async handleCourseInstructorApproved(event: CourseInstructorApprovedEvent) {
    const eventType = `${DomainEvent.COURSE_INSTRUCTOR_APPROVED}:issue-ci-agreement`;
    const aggregateId = String(event.instructorId);
    // Check-first / record-after: a redelivered approval no-ops here, and a
    // crash between the work and the record only means one repeat pass —
    // which issueCiAgreement's own live-agreement check absorbs. Recording
    // BEFORE the work would tombstone the event even if issuance failed.
    if (await this.idempotency.has(eventType, aggregateId)) return;

    await this.agreements.issueCiAgreement({
      instructorId: event.instructorId,
      instructorCode: event.instructorCode,
      franchiseId: event.franchiseId,
      franchiseeId: event.franchiseeId,
      programId: event.programId,
      tenure: event.tenure,
      // Single-call approval: the training-fee plan rides the approval event
      // and is validated + snapshotted into terms at issuance.
      trainingPlan: event.trainingPlan ?? null,
      title: `Course Instructor Agreement ${event.instructorCode}`,
    });

    await this.idempotency.recordOnce(eventType, aggregateId);
  }
}
