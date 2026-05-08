import { Inject, Injectable } from '@nestjs/common';
import { Sequelize } from '@sequelize/core';
import { BaseRepository } from '../../../../shared-kernel/repository/base.repository';
import { Certificate } from '../persistence/certificate.model';
import { PaginationService } from '../../../../shared-kernel/pagination/pagination.service';
import { ListQueryDto } from '../../../../shared-kernel/pagination/pagination.dto';
import { Student } from '@students/infrastructure/persistence/student.model';
import { Franchise } from '@franchise-network/infrastructure/persistence/franchise.model';
import { Program } from '@academic-catalog/infrastructure/persistence/program.model';
import { Level } from '@academic-catalog/infrastructure/persistence/level.model';
import { Stream } from '@academic-catalog/infrastructure/persistence/stream.model';
import { CourseInstructor } from '@course-instructor/infrastructure/persistence/course-instructor.model';

@Injectable()
export class CertificateRepository extends BaseRepository<Certificate, number> {
  constructor(
    @Inject('SEQUELIZE') s: Sequelize,
    private readonly pagination: PaginationService,
  ) {
    super(Certificate, s);
  }

  async createBulk(inputs: Partial<Certificate>[]): Promise<Certificate[]> {
    return this.sequelize.transaction(async (transaction) => {
      return Promise.all(
        inputs.map((input) => (Certificate as any).create(input, { transaction })),
      );
    });
  }

  listForFranchise(franchiseId: string, query: ListQueryDto) {
    const extraWhere: Record<string, unknown> = {};
    if ((query as any).status) extraWhere.status = (query as any).status;
    if ((query as any).programId) extraWhere.programId = (query as any).programId;
    return this.pagination.paginateWithQuery<Certificate>(Certificate, query, {
      staticWhere: { franchiseId },
      extraWhere,
      searchFields: [],
      defaultSortField: 'id',
      include: this.readIncludes(),
    });
  }

  listForStudentInFranchise(
    studentId: number,
    franchiseId: string,
    query: ListQueryDto,
  ) {
    return this.pagination.paginateWithQuery<Certificate>(Certificate, query, {
      staticWhere: { studentId, franchiseId },
      searchFields: [],
      defaultSortField: 'id',
      include: this.readIncludes(),
    });
  }

  listForAdmin(query: ListQueryDto) {
    const extraWhere: Record<string, unknown> = {};
    if ((query as any).status) extraWhere.status = (query as any).status;
    if ((query as any).programId) extraWhere.programId = (query as any).programId;
    if ((query as any).franchiseId) extraWhere.franchiseId = (query as any).franchiseId;
    return this.pagination.paginateWithQuery<Certificate>(Certificate, query, {
      extraWhere,
      searchFields: [],
      defaultSortField: 'id',
      include: this.readIncludes(),
    });
  }

  async findByIdWithDetails(id: number): Promise<Certificate | null> {
    return (Certificate as any).findOne({
      where: { id },
      include: this.readIncludes(),
    });
  }

  private readIncludes() {
    return [
      {
        model: Student,
        attributes: [
          'id',
          'name',
          'rollNo',
          'dateOfBirth',
          'sex',
          'standard',
          'isActive',
          'idIssued',
          'idIssueDate',
          'dateOfJoining',
        ],
      },
      {
        model: CourseInstructor,
        attributes: ['id', 'name', 'instructorCode'],
      },
      {
        model: Franchise,
        attributes: ['id', 'name', 'address'],
      },
      {
        model: Program,
        attributes: ['id', 'name', 'code'],
      },
      {
        model: Level,
        attributes: ['id', 'name', 'code', 'displayOrder', 'passMark', 'totalMarks'],
        include: [{ model: Stream, attributes: ['id', 'name'] }],
      },
    ];
  }
}
