import { Injectable } from '@nestjs/common';
import { ProgramService } from '@academic-catalog/application/services/program.service';
import { StreamService } from '@academic-catalog/application/services/stream.service';
import { LevelService } from '@academic-catalog/application/services/level.service';
import { ProgramRepository } from '@academic-catalog/infrastructure/repositories/program.repository';
import { StudentEnrollmentService } from '../../../students/application/services/student-enrollment.service';

@Injectable()
export class OperationsReadFacade {
  constructor(
    private readonly programsService: ProgramService,
    private readonly streams: StreamService,
    private readonly levels: LevelService,
    private readonly programs: ProgramRepository,
    private readonly students: StudentEnrollmentService,
  ) {}

  programExists(id: number) {
    return this.programs.exists(id);
  }

  findProgramById(id: number) {
    return this.programsService.getProgram(id);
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
    return this.levels.levelFindById(id);
  }

  findStreamsByProgram(programId: number) {
    return this.streams.streamsForProgram(programId);
  }

  findLevelsByStream(streamId: number) {
    return this.levels.levelFindByStream(streamId);
  }
}
