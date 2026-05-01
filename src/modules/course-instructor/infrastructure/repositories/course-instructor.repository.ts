import { Inject, Injectable } from '@nestjs/common';
import { Sequelize } from '@sequelize/core';
import { BaseRepository } from '../../../../shared-kernel/repository/base.repository';
import { CourseInstructor } from '../persistence/course-instructor.model';

@Injectable()
export class CourseInstructorRepository extends BaseRepository<
  CourseInstructor,
  number
> {
  constructor(@Inject('SEQUELIZE') s: Sequelize) {
    super(CourseInstructor, s);
  }
}
