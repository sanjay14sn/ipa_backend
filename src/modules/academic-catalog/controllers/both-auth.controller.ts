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

@Controller('catalog')
@UseGuards(AdminOrFranchiseeJwtGuard)
export class AcademicCatalogBothAuthController {
  constructor(
    private readonly streamService: StreamService,
    private readonly levelService: LevelService,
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
}
