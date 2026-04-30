import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AdminJwtGuard } from '@infra/auth/admin-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { ProgramService } from '../application/services/program.service';
import { LevelService } from '../application/services/level.service';
import { StreamService } from '../application/services/stream.service';
import { CreateProgramDto } from '../application/dto/create-program.dto';
import { UpdateProgramDto } from '../application/dto/update-program.dto';
import { CreateStreamDto } from '../application/dto/create-stream.dto';
import { UpdateStreamDto } from '../application/dto/update-stream.dto';
import { CreateLevelDto } from '../application/dto/create-level.dto';
import { UpdateLevelDto } from '../application/dto/update-level.dto';
import { CreateStreamTransitionDto } from '../application/dto/create-stream-transition.dto';
import { UpdateStreamTransitionDto } from '../application/dto/update-stream-transition.dto';

@Controller('catalog')
@UseGuards(AdminJwtGuard)
export class AcademicCatalogAdminAuthController {
  constructor(
    private readonly programs: ProgramService,
    private readonly levels: LevelService,
    private readonly streams: StreamService,
  ) {}

  @Post('program')
  createProgram(
    @Body() dto: CreateProgramDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.programs.createProgram(dto.name, admin.sub);
  }

  @Patch('program/update/:id')
  updateProgram(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProgramDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.programs.updateProgram(id, dto.name, admin.sub);
  }

  @Delete('program/delete/:id')
  deleteProgram(@Param('id', ParseIntPipe) id: number) {
    return this.programs.deleteProgram(id);
  }

  @Post('level')
  createLevel(
    @Body() dto: CreateLevelDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.levels.createLevel(dto, admin.sub);
  }

  @Patch('level/:id')
  updateLevel(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateLevelDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.levels.updateLevel(id, dto, admin.sub);
  }

  @Delete('level/:id')
  deleteLevel(@Param('id', ParseIntPipe) id: number) {
    return this.levels.deleteLevel(id);
  }

  @Post('stream')
  createStream(
    @Body() dto: CreateStreamDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.streams.createStream(dto, admin.sub);
  }

  @Patch('stream/:id')
  updateStream(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateStreamDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.streams.updateStream(id, dto, admin.sub);
  }

  @Delete('stream/:id')
  deleteStream(@Param('id', ParseIntPipe) id: number) {
    return this.streams.deleteStream(id);
  }

  @Get('stream-transition/program/:programId')
  transitionsByProgram(@Param('programId', ParseIntPipe) programId: number) {
    return this.streams.transitionsForProgram(programId);
  }

  @Post('stream-transition')
  createStreamTransition(
    @Body() dto: CreateStreamTransitionDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.streams.createStreamTransition(dto, admin.sub);
  }

  @Patch('stream-transition/:id')
  updateStreamTransition(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateStreamTransitionDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.streams.updateStreamTransition(id, dto, admin.sub);
  }

  @Delete('stream-transition/:id')
  deleteStreamTransition(@Param('id', ParseIntPipe) id: number) {
    return this.streams.deleteStreamTransition(id);
  }
}
