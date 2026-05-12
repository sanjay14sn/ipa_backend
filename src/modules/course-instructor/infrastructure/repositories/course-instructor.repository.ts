import { Inject, Injectable } from '@nestjs/common';
import { Op, Sequelize } from '@sequelize/core';
import { BaseRepository } from '../../../../shared-kernel/repository/base.repository';
import { PaginationService } from '../../../../shared-kernel/pagination/pagination.service';
import { ListQueryDto, PaginatedResult } from '../../../../shared-kernel/pagination/pagination.dto';
import { CourseInstructor } from '../persistence/course-instructor.model';
import { CITraining } from '../../../ci-training/infrastructure/persistence/ci-training.model';

@Injectable()
export class CourseInstructorRepository extends BaseRepository<CourseInstructor, number> {
  constructor(
    @Inject('SEQUELIZE') s: Sequelize,
    private readonly pagination: PaginationService,
  ) {
    super(CourseInstructor, s);
  }

  async findByIds(ids: number[]): Promise<CourseInstructor[]> {
    if (!ids.length) return [];
    return this.findAll({
      where: { id: { [Op.in]: ids } } as any,
      order: [['id', 'ASC']],
    } as any);
  }

  async listForFranchise(
    franchiseId: string,
    query: ListQueryDto,
  ): Promise<PaginatedResult<CourseInstructor>> {
    const extraWhere: Record<string, unknown> = {};
    if (query.status != null && query.status !== '') extraWhere.status = query.status;
    return this.pagination.paginateWithQuery<CourseInstructor>(CourseInstructor, query, {
      staticWhere: { franchiseId },
      extraWhere,
      searchFields: ['name', 'email', 'phone', 'instructorCode'],
      defaultSortField: 'id',
      include: [
        {
          model: CITraining,
          required: false,
          where: { isActive: true, isCompleted: false },
        } as any,
      ],
    });
  }

  async listAllForAdmin(
    query: ListQueryDto,
    staticWhere: Record<string, unknown>,
    extraWhere: Record<string, unknown>,
  ): Promise<PaginatedResult<CourseInstructor>> {
    return this.pagination.paginateWithQuery<CourseInstructor>(CourseInstructor, query, {
      staticWhere,
      extraWhere,
      searchFields: ['name', 'email', 'phone', 'instructorCode'],
      defaultSortField: 'id',
    });
  }
}
