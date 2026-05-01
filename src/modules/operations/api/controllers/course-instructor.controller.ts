import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { FranchiseOperationalAccessGuard } from '@infra/auth/franchise-operational-access.guard';
import { FranchiseeJwtGuard } from '@infra/auth/franchisee-jwt.guard';
import { AdminJwtGuard } from '@infra/auth/admin-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import { FranchiseeJwtPayload } from '@infra/auth/auth.types';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { CIService } from '../../../../contexts/course-instructor/application/services/ci.service';
import { CreateCiApplicationDto } from '../../../../contexts/course-instructor/application/dto/create-ci-application.dto';
import { ApproveCiApplicationDto } from '../../../../contexts/course-instructor/application/dto/approve-ci-application.dto';
import { Type } from 'class-transformer';
import { IsArray, IsInt, IsOptional } from 'class-validator';

class EligibleCiQueryDto {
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
export class CiFranchiseeController {
  constructor(private readonly ci: CIService) {}

  @Post()
  @UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
  apply(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: CreateCiApplicationDto,
  ) {
    return this.ci.createApplication({
      franchiseId: user.franchiseId,
      franchiseeId: user.sub,
      programId: dto.programId,
      name: dto.name,
      dob: dto.dob,
      phone: dto.phone,
      email: dto.email,
      address: dto.address,
      city: dto.city,
      bloodGroup: dto.bloodGroup,
      education: dto.education,
      occupation: dto.occupation,
      reference: dto.reference,
    });
  }

  @Get()
  @UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
  list(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: ListQueryDto,
  ) {
    return this.ci.listForFranchise(user.franchiseId, query);
  }

  @Get(':id/active-training-level')
  @UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
  activeLevel(@Param('id', ParseIntPipe) id: number) {
    return this.ci.getActiveTrainingLevel(id);
  }

  @Get('eligible-for-certificate')
  @UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
  eligibleForCertificate(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: EligibleCiQueryDto,
  ) {
    const levelIds = query.levelIds?.length
      ? query.levelIds
      : query.levelId != null
        ? [query.levelId]
        : [];
    return this.ci.listEligibleForCertificate(user.franchiseId, levelIds);
  }
}

@Controller('admin/course-instructor')
@UseGuards(AdminJwtGuard)
export class CiAdminController {
  constructor(private readonly ci: CIService) {}

  @Get()
  list(@Query() query: ListQueryDto) {
    return this.ci.listAllForAdmin(query);
  }

  @Patch(':id/approve')
  approve(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: ApproveCiApplicationDto,
  ) {
    return this.ci.adminApprove(id, admin.sub, {
      validFrom: dto.validFrom,
      validUntil: dto.validUntil,
    });
  }

  @Patch(':id/reject')
  reject(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ci.adminReject(id, admin.sub);
  }

  @Post(':id/schedule-training')
  scheduleTraining(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ci.adminScheduleTraining(id, admin.sub);
  }

  @Patch('training/:trainingId/complete')
  completeTraining(
    @Param('trainingId', ParseIntPipe) trainingId: number,
    @Body('marks') marks?: number,
  ) {
    return this.ci.completeTraining(trainingId, marks);
  }

  @Get(':id/next-completable-training')
  nextCompletable(@Param('id', ParseIntPipe) instructorId: number) {
    return this.ci.findNextCompletableTrainingId(instructorId);
  }
}

