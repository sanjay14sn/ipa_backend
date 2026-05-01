import { CourseInstructor } from '../persistence/course-instructor.model';
import {
  CourseInstructorEntity,
  CourseInstructorProps,
} from '../../domain/entities/course-instructor.entity';

export class CourseInstructorMapper {
  static toDomain(model: CourseInstructor): CourseInstructorEntity {
    const props: CourseInstructorProps = {
      id: model.id,
      status: model.status,
      updatedBy: model.updatedBy ?? null,
    };
    return CourseInstructorEntity.reconstitute(props);
  }
}
