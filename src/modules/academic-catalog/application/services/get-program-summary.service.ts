import { Injectable } from "@nestjs/common";
import { ProgramService } from "./program.service";

export type ProgramSummaryView = {
  id: number;
  name: string;
  code: string | null;
  isActive: boolean;
};

@Injectable()
export class GetProgramSummaryService {
  constructor(private readonly programs: ProgramService) {}

  async getProgramSummary(
    programId: number,
  ): Promise<ProgramSummaryView | null> {
    const program = await this.programs
      .programFindById(programId)
      .catch(() => null);
    if (!program) return null;

    return {
      id: program.id,
      name: program.name,
      code: program.code ?? null,
      isActive: program.isActive,
    };
  }
}
