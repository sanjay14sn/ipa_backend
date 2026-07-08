import { Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import * as bcrypt from "bcrypt";
import { randomBytes } from "crypto";
import { CourseInstructorRepository } from "@course-instructor/infrastructure/repositories/course-instructor.repository";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  CourseInstructorApprovedEvent,
  CourseInstructorCredentialsIssuedEvent,
} from "@shared/events/domain-events.classes";
import { EventPublisher } from "@shared/events/event-publisher";

@Injectable()
export class IssueCourseInstructorCredentialsListener {
  constructor(
    private readonly ciRepo: CourseInstructorRepository,
    private readonly events: EventPublisher,
  ) {}

  private issueTempPassword(): string {
    return randomBytes(8).toString("hex");
  }

  @OnEvent(DomainEvent.COURSE_INSTRUCTOR_APPROVED, { async: true, suppressErrors: false })
  async handleCourseInstructorApproved(event: CourseInstructorApprovedEvent) {
    const ci = await this.ciRepo.findById(event.instructorId);
    if (ci?.credentialsIssuedAt) return;

    const plainPassword = this.issueTempPassword();
    const password = await bcrypt.hash(plainPassword, 10);

    await this.ciRepo.update(
      { id: event.instructorId } as any,
      {
        email: event.email?.trim().toLowerCase() ?? null,
        password,
        credentialsIssuedAt: new Date(),
        isActive: true,
      } as any,
    );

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
