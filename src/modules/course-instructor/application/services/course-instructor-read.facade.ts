import { Injectable } from '@nestjs/common';
import { CourseInstructorRepository } from '../../infrastructure/repositories/course-instructor.repository';

@Injectable()
export class CourseInstructorReadFacade {
  constructor(private readonly repo: CourseInstructorRepository) {}

  findById(id: number) {
    return this.repo.findById(id);
  }
}

