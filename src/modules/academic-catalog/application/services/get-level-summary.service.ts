import { Injectable } from '@nestjs/common';
import { LevelService } from './level.service';

export type LevelSummaryView = {
  id: number;
  name: string;
  code: string | null;
  streamId: number;
  programId: number;
  displayOrder: number;
  isActive: boolean;
};

@Injectable()
export class GetLevelSummaryService {
  constructor(private readonly levels: LevelService) {}

  async getLevelSummary(levelId: number): Promise<LevelSummaryView | null> {
    const level = await this.levels.levelFindById(levelId);
    if (!level) return null;

    return {
      id: level.id,
      name: level.name,
      code: level.code ?? null,
      streamId: level.streamId,
      programId: level.programId,
      displayOrder: level.displayOrder,
      isActive: level.isActive,
    };
  }
}
