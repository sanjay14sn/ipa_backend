import { CourseInstructorEntity } from '../entities/course-instructor.entity';

export interface ICourseInstructorRepository {
  findById(id: number): Promise<CourseInstructorEntity | null>;
}
