import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  UseGuards,
} from "@nestjs/common";
import { AdminOrFranchiseeJwtGuard } from "@infra/auth/admin-or-franchisee-jwt.guard";
import { StreamService } from "../application/services/stream.service";
import { LevelService } from "../application/services/level.service";
import { CITrainingLevelService } from "../application/services/ci-training-level.service";

@Controller("catalog")
@UseGuards(AdminOrFranchiseeJwtGuard)
export class AcademicCatalogBothAuthController {
  constructor(
    private readonly streamService: StreamService,
    private readonly levelService: LevelService,
    private readonly ciTrainingLevelService: CITrainingLevelService,
  ) {}

  /** All levels across programs — the admin roster's level-filter options. */
  @Get("level")
  levels() {
    return this.levelService.levelFindAll();
  }

  @Get("level/by-program/:programId")
  levelsByProgram(@Param("programId", ParseIntPipe) programId: number) {
    return this.levelService.levelFindByProgram(programId);
  }

  @Get("stream")
  streams() {
    return this.streamService.listStreams();
  }

  @Get("stream/program/:programId")
  streamsByProgram(@Param("programId", ParseIntPipe) programId: number) {
    return this.streamService.streamsForProgram(programId);
  }

  @Get("level/stream/:streamId")
  levelsByStream(@Param("streamId", ParseIntPipe) streamId: number) {
    return this.levelService.levelFindByStream(streamId);
  }

  /**
   * Valid `previousLevel` candidates for a given current level: same-stream
   * predecessors PLUS the last level of any source stream that transitions
   * INTO this (stream, displayOrder). Returns an empty array when the
   * current level is the first of its stream and no incoming transitions
   * exist. Used by the AddStudentModal and the bulk-import preview grid.
   */
  @Get("level/:id/eligible-previous-levels")
  eligiblePreviousLevels(@Param("id", ParseIntPipe) id: number) {
    return this.levelService.getEligiblePreviousLevels(id);
  }

  @Get("ci-training-level/by-program/:programId")
  ciTrainingLevelsByProgram(
    @Param("programId", ParseIntPipe) programId: number,
  ) {
    return this.ciTrainingLevelService.findByProgram(programId);
  }
}
