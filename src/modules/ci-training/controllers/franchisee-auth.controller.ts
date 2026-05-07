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
import { Type } from 'class-transformer';
import { IsArray, IsInt, IsOptional } from 'class-validator';
import { CITrainingService } from '../application/services/ci-training.service';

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
  @IsArray()
  @Type(() => Number)
  levelIds?: number[];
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
    const levelIds = query.levelIds?.length
      ? query.levelIds
      : query.levelId != null
        ? [query.levelId]
        : [];
    return this.training.listEligibleForCertificate(
      user.franchiseId,
      levelIds,
      query.programId,
    );
  }
}
