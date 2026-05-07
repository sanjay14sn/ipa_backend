import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsArray, IsInt, IsOptional } from 'class-validator';
import { AdminJwtGuard } from '@infra/auth/admin-jwt.guard';
import { SuperAdminGuard } from '@infra/auth/super-admin.guard';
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
import { CITrainingLevelService } from '../application/services/ci-training-level.service';
import { CreateCiTrainingLevelDto } from '../application/dto/create-ci-training-level.dto';
import { UpdateCiTrainingLevelDto } from '../application/dto/update-ci-training-level.dto';
import { CITrainingPackageService } from '../application/services/ci-training-package.service';
import { CreateCiTrainingPackageDto } from '../application/dto/create-ci-training-package.dto';
import { UpdateCiTrainingPackageDto } from '../application/dto/update-ci-training-package.dto';

@Controller('catalog')
@UseGuards(AdminJwtGuard)
export class AcademicCatalogAdminAuthController {
  constructor(
    private readonly programs: ProgramService,
    private readonly levels: LevelService,
    private readonly streams: StreamService,
    private readonly ciTrainingLevels: CITrainingLevelService,
    private readonly ciTrainingPackages: CITrainingPackageService,
  ) {}

  @Post('program')
  @UseGuards(SuperAdminGuard)
  createProgram(
    @Body() dto: CreateProgramDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.programs.createProgram(dto.name, admin.sub);
  }

  @Patch('program/update/:id')
  @UseGuards(SuperAdminGuard)
  updateProgram(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProgramDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.programs.updateProgram(id, dto.name, admin.sub);
  }

  @Delete('program/delete/:id')
  @UseGuards(SuperAdminGuard)
  deleteProgram(@Param('id', ParseIntPipe) id: number) {
    return this.programs.deleteProgram(id);
  }

  @Post('level')
  @UseGuards(SuperAdminGuard)
  createLevel(
    @Body() dto: CreateLevelDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.levels.createLevel(dto, admin.sub);
  }

  @Patch('level/:id')
  @UseGuards(SuperAdminGuard)
  updateLevel(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateLevelDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.levels.updateLevel(id, dto, admin.sub);
  }

  @Delete('level/:id')
  @UseGuards(SuperAdminGuard)
  deleteLevel(@Param('id', ParseIntPipe) id: number) {
    return this.levels.deleteLevel(id);
  }

  @Post('ci-training-level')
  @UseGuards(SuperAdminGuard)
  createCiTrainingLevel(
    @Body() dto: CreateCiTrainingLevelDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ciTrainingLevels.createTrainingLevel(dto, admin.sub);
  }

  @Patch('ci-training-level/:id')
  @UseGuards(SuperAdminGuard)
  updateCiTrainingLevel(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCiTrainingLevelDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ciTrainingLevels.updateTrainingLevel(id, dto, admin.sub);
  }

  @Delete('ci-training-level/:id')
  @UseGuards(SuperAdminGuard)
  deleteCiTrainingLevel(@Param('id', ParseIntPipe) id: number) {
    return this.ciTrainingLevels.deleteTrainingLevel(id);
  }

  @Get('ci-training-level/:id/student-levels')
  getCiTrainingLevelStudentLevels(@Param('id', ParseIntPipe) id: number) {
    return this.ciTrainingLevels.getStudentLevelMappings(id);
  }

  @Patch('ci-training-level/:id/student-levels')
  @UseGuards(SuperAdminGuard)
  setCiTrainingLevelStudentLevels(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: { levelIds: number[]; programId: number },
  ) {
    return this.ciTrainingLevels.setStudentLevelMappings(id, dto.levelIds, dto.programId);
  }

  @Post('ci-training-package')
  @UseGuards(SuperAdminGuard)
  createCiTrainingPackage(
    @Body() dto: CreateCiTrainingPackageDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ciTrainingPackages.create(dto, admin.sub);
  }

  @Patch('ci-training-package/:id')
  @UseGuards(SuperAdminGuard)
  updateCiTrainingPackage(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCiTrainingPackageDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ciTrainingPackages.update(id, dto, admin.sub);
  }

  @Post('ci-training-package/generate-default')
  @UseGuards(SuperAdminGuard)
  generateDefaultPackages(
    @Query('programId', ParseIntPipe) programId: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ciTrainingPackages.generateDefaultAbacusPackages(programId, admin.sub);
  }

  @Post('stream')
  @UseGuards(SuperAdminGuard)
  createStream(
    @Body() dto: CreateStreamDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.streams.createStream(dto, admin.sub);
  }

  @Patch('stream/:id')
  @UseGuards(SuperAdminGuard)
  updateStream(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateStreamDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.streams.updateStream(id, dto, admin.sub);
  }

  @Delete('stream/:id')
  @UseGuards(SuperAdminGuard)
  deleteStream(@Param('id', ParseIntPipe) id: number) {
    return this.streams.deleteStream(id);
  }

  @Get('stream-transition/program/:programId')
  transitionsByProgram(@Param('programId', ParseIntPipe) programId: number) {
    return this.streams.transitionsForProgram(programId);
  }

  @Post('stream-transition')
  @UseGuards(SuperAdminGuard)
  createStreamTransition(
    @Body() dto: CreateStreamTransitionDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.streams.createStreamTransition(dto, admin.sub);
  }

  @Patch('stream-transition/:id')
  @UseGuards(SuperAdminGuard)
  updateStreamTransition(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateStreamTransitionDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.streams.updateStreamTransition(id, dto, admin.sub);
  }

  @Delete('stream-transition/:id')
  @UseGuards(SuperAdminGuard)
  deleteStreamTransition(@Param('id', ParseIntPipe) id: number) {
    return this.streams.deleteStreamTransition(id);
  }
}
