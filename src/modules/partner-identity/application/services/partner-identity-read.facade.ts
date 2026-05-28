import { Injectable } from "@nestjs/common";
import { CourseInstructorRepository } from "@course-instructor/infrastructure/repositories/course-instructor.repository";

@Injectable()
export class PartnerIdentityReadFacade {
  constructor(
    private readonly ciRepo: CourseInstructorRepository,
  ) {}

  getCourseInstructorIdentity(instructorId: number) {
    return this.ciRepo.findById(instructorId);
  }
}
