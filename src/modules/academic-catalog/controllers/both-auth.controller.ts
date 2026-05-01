import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';
import { AdminOrFranchiseeJwtGuard } from '@infra/auth/admin-or-franchisee-jwt.guard';
import { StreamService } from '../application/services/stream.service';
import { LevelService } from '../application/services/level.service';
import { CITrainingLevelService } from '../application/services/ci-training-level.service';
import { CITrainingPackageService } from '../application/services/ci-training-package.service';

@Controller('catalog')
@UseGuards(AdminOrFranchiseeJwtGuard)
export class AcademicCatalogBothAuthController {
  constructor(
    private readonly streamService: StreamService,
    private readonly levelService: LevelService,
    private readonly ciTrainingLevelService: CITrainingLevelService,
    private readonly ciTrainingPackages: CITrainingPackageService,
  ) {}

  @Get('level/by-program/:programId')
  levelsByProgram(@Param('programId', ParseIntPipe) programId: number) {
    return this.levelService.levelFindByProgram(programId);
  }

  @Get('stream')
  streams() {
    return this.streamService.listStreams();
  }

  @Get('stream/program/:programId')
  streamsByProgram(@Param('programId', ParseIntPipe) programId: number) {
    return this.streamService.streamsForProgram(programId);
  }

  @Get('level/stream/:streamId')
  levelsByStream(@Param('streamId', ParseIntPipe) streamId: number) {
    return this.levelService.levelFindByStream(streamId);
  }

  @Get('ci-training-level/by-program/:programId')
  ciTrainingLevelsByProgram(
    @Param('programId', ParseIntPipe) programId: number,
  ) {
    return this.ciTrainingLevelService.findByProgram(programId);
  }

  @Get('ci-training-package/by-program/:programId')
  ciTrainingPackagesByProgram(
    @Param('programId', ParseIntPipe) programId: number,
  ) {
    return this.ciTrainingPackages.listByProgram(programId);
  }
}
