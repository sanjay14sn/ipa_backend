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
} from "@nestjs/common";
import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from "class-validator";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { CITrainingService } from "../application/services/ci-training.service";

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
  targetSessionId: number;
}

class ListSessionsQuery {
  @IsOptional()
  @IsString()
  region?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  trainingLevelId?: number;

  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @IsOptional()
  @IsDateString()
  toDate?: string;

  @IsOptional()
  @IsString()
  search?: string;
}

class WaitingQuery {
  @IsOptional()
  @IsString()
  region?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  trainingLevelId?: number;

  @IsOptional()
  @IsString()
  search?: string;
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

class AdminCiTrainingPackageDto {
  @IsString()
  name: string;

  @IsString()
  code: string;

  @IsOptional()
  @IsString()
  description?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  packageOrder: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  fee: number;

  @IsArray()
  @ArrayMinSize(1)
  @Type(() => Number)
  @IsInt({ each: true })
  trainingLevelIds: number[];
}

class UpsertInstructorPackagesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => AdminCiTrainingPackageDto)
  trainingPackages: AdminCiTrainingPackageDto[];
}

class PackagePaidFlagDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  packageOrder: number;

  @IsBoolean()
  paid: boolean;
}

class EditCompletionStateDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  completedThrough: number | null;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PackagePaidFlagDto)
  packagePaidFlags: PackagePaidFlagDto[];
}

@Controller("admin/ci-training")
@UseGuards(AdminJwtGuard)
export class CITrainingAdminAuthController {
  constructor(private readonly training: CITrainingService) {}

  @Get("sessions")
  listSessions(
    @Query() query: ListSessionsQuery,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.listSessions({
      region: query.region,
      trainingLevelId: query.trainingLevelId,
      fromDate: query.fromDate,
      toDate: query.toDate,
      search: query.search,
      admin,
    });
  }

  @Get("sessions/:id/assignments")
  listSessionAssignments(
    @Param("id", ParseIntPipe) sessionId: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.listAssignmentsBySession(sessionId, admin);
  }

  @Get("waiting")
  listWaiting(
    @Query() query: WaitingQuery,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.listWaitingByRegionAndLevel(
      query.region,
      query.trainingLevelId,
      admin,
      query.search,
    );
  }

  @Get("instructors/:id/progress")
  getInstructorProgress(
    @Param("id", ParseIntPipe) instructorId: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.getInstructorProgressForAdmin(instructorId, admin);
  }

  @Get("instructors/:id/packages")
  listInstructorPackages(
    @Param("id", ParseIntPipe) instructorId: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.listTrainingPackagesForInstructorByAdmin(
      instructorId,
      admin,
    );
  }

  @Patch("instructors/:id/packages")
  upsertInstructorPackages(
    @Param("id", ParseIntPipe) instructorId: number,
    @Body() dto: UpsertInstructorPackagesDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.upsertPackagesForInstructorByAdmin({
      instructorId,
      admin,
      packages: dto.trainingPackages,
    });
  }

  @Patch("instructors/:id/completion-state")
  editInstructorCompletionState(
    @Param("id", ParseIntPipe) instructorId: number,
    @Body() dto: EditCompletionStateDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.editCompletionStateByAdmin({
      instructorId,
      admin,
      completedThrough: dto.completedThrough ?? null,
      packagePaidFlags: dto.packagePaidFlags,
    });
  }

  @Post("session")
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

  @Patch("session/:id/complete")
  completeSession(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.completeSession(id, admin);
  }

  @Patch("session/:id")
  updateSession(
    @Param("id", ParseIntPipe) id: number,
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

  @Post("assignment/:id/reassign")
  reassign(
    @Param("id", ParseIntPipe) assignmentId: number,
    @Body() dto: Pick<ReassignSessionDto, "targetSessionId">,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.reassignAssignment({
      assignmentId,
      targetSessionId: dto.targetSessionId,
      admin,
    });
  }

  @Patch("assignment/:id/complete")
  completeAssignment(
    @Param("id", ParseIntPipe) assignmentId: number,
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
