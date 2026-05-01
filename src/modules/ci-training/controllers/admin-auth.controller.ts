import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';
import { AdminJwtGuard } from '@infra/auth/admin-jwt.guard';
import { CurrentUser } from '@infra/auth/current-user.decorator';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { CITrainingService } from '../application/services/ci-training.service';

class CreateSessionDto {
  @Type(() => Number)
  @IsInt()
  trainingLevelId: number;

  @IsDateString()
  sessionDate: string;

  @IsOptional()
  @IsString()
  region?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

class UpdateSessionDto {
  @IsOptional()
  @IsDateString()
  sessionDate?: string;

  @IsOptional()
  @IsString()
  region?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

class ReassignSessionDto {
  @Type(() => Number)
  @IsInt()
  assignmentId: number;

  @Type(() => Number)
  @IsInt()
  targetSessionId: number;
}

class CompleteAssignmentDto {
  @Type(() => Number)
  @IsNumber()
  theoryMarks: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  practicalMarks?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

@Controller('admin/ci-training')
@UseGuards(AdminJwtGuard)
export class CITrainingAdminAuthController {
  constructor(private readonly training: CITrainingService) {}

  @Post('session')
  createSession(
    @Body() dto: CreateSessionDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.createSession({
      trainingLevelId: dto.trainingLevelId,
      sessionDate: dto.sessionDate,
      region: dto.region,
      notes: dto.notes ?? null,
      admin,
    });
  }

  @Patch('session/:id')
  updateSession(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateSessionDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.updateSession(
      id,
      {
        sessionDate: dto.sessionDate,
        region: dto.region,
        notes: dto.notes ?? null,
        isActive: dto.isActive,
      },
      admin,
    );
  }

  @Post('session/:id/reassign')
  reassign(
    @Param('id', ParseIntPipe) _id: number,
    @Body() dto: ReassignSessionDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.reassignAssignment({
      assignmentId: dto.assignmentId,
      targetSessionId: dto.targetSessionId,
      admin,
    });
  }

  @Patch('assignment/:id/complete')
  completeAssignment(
    @Param('id', ParseIntPipe) assignmentId: number,
    @Body() dto: CompleteAssignmentDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.completeAssignment({
      assignmentId,
      admin,
      theoryMarks: dto.theoryMarks,
      practicalMarks: dto.practicalMarks,
      notes: dto.notes ?? null,
    });
  }
}

