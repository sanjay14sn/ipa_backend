import { Injectable } from '@nestjs/common';
import { CourseInstructorIdentityRepository } from '../../infrastructure/repositories/course-instructor-identity.repository';

@Injectable()
export class PartnerIdentityReadFacade {
  constructor(
    private readonly ciIdentities: CourseInstructorIdentityRepository,
  ) {}

  getCourseInstructorIdentity(instructorId: number) {
    return this.ciIdentities.findByInstructorId(instructorId);
  }
}

