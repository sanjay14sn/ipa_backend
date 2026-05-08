import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { FranchiseeJwtGuard } from '@infra/auth/franchisee-jwt.guard';
import { FranchiseOperationalAccessGuard } from '@infra/auth/franchise-operational-access.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import { FranchiseeJwtPayload } from '@infra/auth/auth.types';
import { Transform, Type } from 'class-transformer';
import { IsArray, IsInt, IsOptional } from 'class-validator';
import { CITrainingService } from '../application/services/ci-training.service';

function toQueryArray(value: unknown): unknown[] | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  return Array.isArray(value) ? value : [value];
}

function normalizedIds(value: unknown): number[] {
  const values = toQueryArray(value);
  if (!values) return [];
  return values
    .map((id) => Number(id))
    .filter((id) => Number.isInteger(id) && id > 0);
}

class EligibleCiQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  programId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  levelId?: number;

  @IsOptional()
  @Transform(({ value }) => toQueryArray(value))
  @Type(() => Number)
  @IsArray()
  @IsInt({ each: true })
  levelIds?: number[];

  @IsOptional()
  @Transform(({ value }) => toQueryArray(value))
  @Type(() => Number)
  @IsArray()
  @IsInt({ each: true })
  ['levelIds[]']?: number[];
}

@Controller('course-instructor')
@UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
export class CITrainingFranchiseeAuthController {
  constructor(private readonly training: CITrainingService) {}

  @Get(':id/active-training-level')
  activeLevel(@Param('id', ParseIntPipe) id: number) {
    return this.training.getActiveTrainingLevel(id);
  }

  @Get(':id/training-progress')
  trainingProgress(@Param('id', ParseIntPipe) id: number) {
    return this.training.getTrainingProgress(id);
  }

  @Get(':id/training-packages')
  trainingPackages(@Param('id', ParseIntPipe) id: number) {
    return this.training.listTrainingPackagesForInstructor(id);
  }

  @Get('eligible-for-certificate')
  eligibleForCertificate(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: EligibleCiQueryDto,
  ) {
    const levelIds = normalizedIds(query.levelIds);
    const bracketLevelIds = normalizedIds(query['levelIds[]']);
    const levelId =
      query.levelId != null && Number.isInteger(Number(query.levelId))
        ? [Number(query.levelId)]
        : [];

    return this.training.listEligibleForCertificate(
      user.franchiseId,
      levelIds.length ? levelIds : bracketLevelIds.length ? bracketLevelIds : levelId,
      query.programId,
    );
  }
}
