import { Injectable } from '@nestjs/common';
import { AcademicCatalogReadFacade } from '@academic-catalog/application/services/academic-catalog-read.facade';
import { ProgramRepository } from '@academic-catalog/infrastructure/repositories/program.repository';
import { StudentsReadFacade } from '../../../students/application/facades/students-read.facade';

@Injectable()
export class OperationsReadFacade {
  constructor(
    private readonly catalog: AcademicCatalogReadFacade,
    private readonly programs: ProgramRepository,
    private readonly students: StudentsReadFacade,
  ) {}

  programExists(id: number) {
    return this.programs.exists(id);
  }

  findProgramById(id: number) {
    return this.catalog.findProgramById(id);
  }

  async findProgramsByIds(ids: number[]) {
    if (!ids.length) return [];
    const unique = [...new Set(ids)];
    const rows = await Promise.all(
      unique.map((i) => this.programs.findById(i)),
    );
    return rows.filter((r): r is NonNullable<typeof r> => r != null);
  }

  findStudentById(id: number) {
    return this.students.findById(id);
  }

  findLevelById(id: number) {
    return this.catalog.findLevelById(id);
  }

  findStreamsByProgram(programId: number) {
    return this.catalog.findStreamsByProgram(programId);
  }

  findLevelsByStream(streamId: number) {
    return this.catalog.findLevelsByStream(streamId);
  }
}
