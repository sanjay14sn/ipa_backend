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
} from "@nestjs/common";
import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
  IsNumber,
  IsBoolean,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from "class-validator";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { CITrainingService } from "../application/services/ci-training.service";
import { WaiveCIReceivableDto } from "../application/dto/waive-ci-receivable.dto";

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

class ReceivableItemDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  levelFrom: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  levelTo: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  fee: number;

  @IsOptional()
  @IsString()
  label?: string;
}

class CreateReceivablePlanDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReceivableItemDto)
  receivables: ReceivableItemDto[];
}

class EditReceivableDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  levelFrom?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  levelTo?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  fee?: number;

  @IsOptional()
  @IsString()
  label?: string;
}

class SetCompletionThroughDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  completedThrough: number;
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

  @Get("instructors/:id/receivables")
  listInstructorReceivables(
    @Param("id", ParseIntPipe) instructorId: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.getReceivablesForInstructor(instructorId, admin);
  }

  @Post("instructors/:id/receivables")
  createReceivablePlan(
    @Param("id", ParseIntPipe) instructorId: number,
    @Body() dto: CreateReceivablePlanDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.createReceivablePlan({
      instructorId,
      admin,
      receivables: dto.receivables,
    });
  }

  @Patch("receivables/:id")
  editReceivable(
    @Param("id", ParseIntPipe) receivableId: number,
    @Body() dto: EditReceivableDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.editReceivable({ receivableId, admin, patch: dto });
  }

  @Delete("receivables/:id")
  deleteReceivable(
    @Param("id", ParseIntPipe) receivableId: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.deleteCIReceivable(receivableId, admin);
  }

  @Post("receivables/:id/waive")
  waiveReceivable(
    @Param("id", ParseIntPipe) receivableId: number,
    @Body() dto: WaiveCIReceivableDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.waiveReceivable(receivableId, admin, dto.reason);
  }

  @Post("receivables/:id/repair-unlock")
  repairReceivableUnlock(
    @Param("id", ParseIntPipe) receivableId: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.repairReceivableUnlock(receivableId, admin);
  }

  @Patch("instructors/:id/completion-state")
  setCompletionState(
    @Param("id", ParseIntPipe) instructorId: number,
    @Body() dto: SetCompletionThroughDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.training.adminForceSetCompletion({
      instructorId,
      admin,
      completedThrough: dto.completedThrough,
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
