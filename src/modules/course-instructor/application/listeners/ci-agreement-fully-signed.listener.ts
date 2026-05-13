import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { CIAgreementFullySignedEvent } from '@shared/events/domain-events.classes';
import { CourseInstructorRepository } from '../../infrastructure/repositories/course-instructor.repository';
import { CourseInstructorMapper } from '../../infrastructure/mappers/course-instructor.mapper';

@Injectable()
export class CiAgreementFullySignedListener {
  constructor(private readonly ciRepo: CourseInstructorRepository) {}

  @OnEvent(DomainEvent.CI_AGREEMENT_FULLY_SIGNED, { async: true })
  async handleCiAgreementFullySigned(event: CIAgreementFullySignedEvent) {
    const ci = await this.ciRepo.findById(event.courseInstructorId);
    if (!ci) return;
    const next = CourseInstructorMapper.toDomain(ci).activateWhenCiAgreementFullySigned(
      event.franchiseeId,
    );
    await this.ciRepo.update({ id: ci.id } as any, next.toStatusPatch() as any);
  }
}
