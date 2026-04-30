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
import { TrainingCurriculumService } from '../../../../contexts/ci-training-curriculum/application/services/training-curriculum.service';
import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

class CreateTrainingLevelDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @Type(() => Number)
  @IsInt()
  programId: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  fee?: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  durationWeeks: number;

  @Type(() => Number)
  @IsInt()
  displayOrder: number;
}

class LinkLevelDto {
  @Type(() => Number)
  @IsInt()
  trainingLevelId: number;

  @Type(() => Number)
  @IsInt()
  levelId: number;

  @Type(() => Number)
  @IsInt()
  displayOrder: number;
}

@Controller('admin/training-curriculum')
@UseGuards(AdminJwtGuard)
export class TrainingCurriculumController {
  constructor(private readonly curriculum: TrainingCurriculumService) {}

  @Get('program/:programId')
  byProgram(@Param('programId', ParseIntPipe) programId: number) {
    return this.curriculum.findByProgram(programId);
  }

  @Get('training-level/:id/levels')
  levelIds(@Param('id', ParseIntPipe) id: number) {
    return this.curriculum.getLevelIds(id);
  }

  @Post('training-level')
  createLevel(@Body() dto: CreateTrainingLevelDto) {
    return this.curriculum.createTrainingLevel(dto);
  }

  @Patch('training-level/:id')
  updateLevel(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Record<string, unknown>,
  ) {
    return this.curriculum.updateTrainingLevel(id, body as any);
  }

  @Post('junction')
  link(@Body() dto: LinkLevelDto) {
    return this.curriculum.linkLevel(dto);
  }

  @Delete('junction/:id')
  unlink(@Param('id', ParseIntPipe) id: number) {
    return this.curriculum.unlinkJunction(id);
  }
}

