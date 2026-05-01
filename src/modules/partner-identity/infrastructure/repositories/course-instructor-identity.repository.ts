import { Inject, Injectable } from '@nestjs/common';
import { Op, Sequelize } from '@sequelize/core';
import { BaseRepository } from '@shared/repository/base.repository';
import { CourseInstructorIdentity } from '../persistence/course-instructor-identity.model';

@Injectable()
export class CourseInstructorIdentityRepository extends BaseRepository<
  CourseInstructorIdentity,
  number
> {
  constructor(@Inject('SEQUELIZE') s: Sequelize) {
    super(CourseInstructorIdentity, s);
  }

  findByInstructorId(instructorId: number) {
    return this.findOne({ instructorId } as any);
  }

  findByEmail(email: string) {
    return this.findOne({ email } as any);
  }

  async findByEmails(email: string[]): Promise<CourseInstructorIdentity[]> {
    if (!email.length) return [];
    return this.findAll({
      where: {
        email: { [Op.in]: email },
      } as any,
    } as any);
  }
}

