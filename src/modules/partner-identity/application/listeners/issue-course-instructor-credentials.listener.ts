import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { CourseInstructorIdentityRepository } from '../../infrastructure/repositories/course-instructor-identity.repository';
import { DomainEvent } from '@shared/events/domain-events.enum';
import {
  CourseInstructorApprovedEvent,
  CourseInstructorCredentialsIssuedEvent,
} from '@shared/events/domain-events.classes';
import { EventPublisher } from '@shared/events/event-publisher';

@Injectable()
export class IssueCourseInstructorCredentialsListener {
  constructor(
    private readonly identities: CourseInstructorIdentityRepository,
    private readonly events: EventPublisher,
  ) {}

  private issueTempPassword(): string {
    return randomBytes(8).toString('hex');
  }

  @OnEvent(DomainEvent.COURSE_INSTRUCTOR_APPROVED, { async: true })
  async handleCourseInstructorApproved(event: CourseInstructorApprovedEvent) {
    const existing = await this.identities.findByInstructorId(event.instructorId);
    if (existing?.credentialsIssuedAt) return;

    const plainPassword = this.issueTempPassword();
    const password = await bcrypt.hash(plainPassword, 10);
    const payload = {
      instructorId: event.instructorId,
      franchiseId: event.franchiseId,
      programId: event.programId,
      email: event.email?.trim().toLowerCase() ?? null,
      password,
      credentialsIssuedAt: new Date(),
      mustChangePassword: true,
      isActive: true,
    } as any;

    if (existing) {
      await this.identities.update(
        { id: existing.id } as any,
        payload,
      );
    } else {
      await this.identities.create(payload);
    }

    await this.events.publish(
      DomainEvent.COURSE_INSTRUCTOR_CREDENTIALS_ISSUED,
      new CourseInstructorCredentialsIssuedEvent(
        event.instructorId,
        event.instructorCode,
        event.email,
        plainPassword,
        true,
      ),
    );
  }
}

