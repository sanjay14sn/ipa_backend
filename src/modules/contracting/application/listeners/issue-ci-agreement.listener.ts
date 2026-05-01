import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { CourseInstructorApprovedEvent } from '@shared/events/domain-events.classes';
import { AgreementsService } from '../services/agreements.service';

@Injectable()
export class IssueCiAgreementListener {
  constructor(private readonly agreements: AgreementsService) {}

  @OnEvent(DomainEvent.COURSE_INSTRUCTOR_APPROVED, { async: true })
  handleCourseInstructorApproved(event: CourseInstructorApprovedEvent) {
    return this.agreements.issueCiAgreementFromApproval({
      instructorId: event.instructorId,
      franchiseId: event.franchiseId,
      franchiseeId: event.franchiseeId,
      programId: event.programId,
      validFrom: event.validFrom,
      validUntil: event.validUntil,
      title: `Course Instructor Agreement ${event.instructorCode}`,
    });
  }
}

