import { Injectable } from '@nestjs/common';
import { StudentRepository } from '../../infrastructure/repositories/student.repository';
import { StudentMapper } from '../../infrastructure/mappers/student.mapper';
import { StudentNotFoundError } from '../../students.errors';
import { ErrorException } from '../../../../shared-kernel/errors/error-exception';
import { ListQueryDto } from '../../../../shared-kernel/pagination/pagination.dto';

@Injectable()
export class StudentIdCardService {
  constructor(private readonly repo: StudentRepository) {}

  async requestIdCard(studentId: number, franchiseId: string) {
    const row = await this.repo.findById(studentId);
    if (!row) throw new StudentNotFoundError();
    if (row.franchiseId !== franchiseId) throw new ErrorException('FORBIDDEN');
    const entity = StudentMapper.toDomain(row);
    const updated = entity.requestIdCard();
    const patch = updated.toIdUpdate();
    await this.repo.updateIdStatus(studentId, patch.idIssued, patch.idIssueDate);
    return this.repo.findById(studentId);
  }

  async issueIdCard(studentId: number) {
    const row = await this.repo.findById(studentId);
    if (!row) throw new StudentNotFoundError();
    const entity = StudentMapper.toDomain(row);
    const today = new Date().toISOString().slice(0, 10);
    const updated = entity.issueIdCard(today);
    const patch = updated.toIdUpdate();
    await this.repo.updateIdStatus(studentId, patch.idIssued, patch.idIssueDate);
    return this.repo.findById(studentId);
  }

  listByIdStatus(status: 'Requested' | 'Issued', query: ListQueryDto = {}) {
    return this.repo.listByIdStatus(status, query);
  }
}
