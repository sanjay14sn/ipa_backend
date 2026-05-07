import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { CourseInstructorApprovedEvent } from '@shared/events/domain-events.classes';
import { CIAgreementsService } from '../services/ci-agreements.service';

@Injectable()
export class IssueCiAgreementListener {
  constructor(private readonly ciAgreements: CIAgreementsService) {}

  @OnEvent(DomainEvent.COURSE_INSTRUCTOR_APPROVED, { async: true })
  handleCourseInstructorApproved(event: CourseInstructorApprovedEvent) {
    return this.ciAgreements.issueCiAgreement({
      instructorId: event.instructorId,
      instructorCode: event.instructorCode,
      franchiseId: event.franchiseId,
      franchiseeId: event.franchiseeId,
      programId: event.programId,
      validFrom: event.validFrom,
      validUntil: event.validUntil,
      title: `Course Instructor Agreement ${event.instructorCode}`,
    });
  }
}
