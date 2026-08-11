import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { FranchiseeJwtGuard } from "@infra/auth/franchisee-jwt.guard";
import { FranchiseOperationalAccessGuard } from "@infra/auth/franchise-operational-access.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { FranchiseeJwtPayload } from "@infra/auth/auth.types";
import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
  IsOptional,
} from "class-validator";
import { ReceivablesReadFacade } from "@receivables/application/services/receivables-read.facade";
import { CITrainingService } from "../application/services/ci-training.service";

class BulkAssignSessionDto {
  @IsArray()
  @ArrayMinSize(1)
  @Type(() => Number)
  @IsInt({ each: true })
  assignmentIds: number[];
}

class FranchiseeSessionsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  trainingLevelId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  programId?: number;

  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @IsOptional()
  @IsDateString()
  toDate?: string;
}

@Controller("course-instructor")
@UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
export class CITrainingFranchiseeAuthController {
  constructor(
    private readonly training: CITrainingService,
    private readonly receivablesReads: ReceivablesReadFacade,
  ) {}

  // The three `:id/*` reads gate on membership (handler or attached) — they
  // previously accepted any CI id from any franchisee session.

  @Get(":id/active-training-level")
  async activeLevel(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
  ) {
    await this.training.assertInstructorAccessibleToFranchise(
      id,
      user.franchiseId,
    );
    return this.training.getActiveTrainingLevel(id);
  }

  @Get(":id/training-progress")
  async trainingProgress(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
  ) {
    await this.training.assertInstructorAccessibleToFranchise(
      id,
      user.franchiseId,
    );
    return this.training.getTrainingProgress(id);
  }

  @Get(":id/receivables")
  async receivables(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
  ) {
    await this.training.assertInstructorAccessibleToFranchise(
      id,
      user.franchiseId,
    );
    return this.receivablesReads.getTrainingPlanForInstructor(id);
  }

  @Get("ci-training/sessions")
  listTrainingSessions(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: FranchiseeSessionsQueryDto,
  ) {
    return this.training.listSessionsForFranchisee(user, {
      trainingLevelId: query.trainingLevelId,
      programId: query.programId,
      fromDate: query.fromDate,
      toDate: query.toDate,
    });
  }

  @Get("ci-training/sessions/:id/assignments")
  listSessionAssignments(
    @Param("id", ParseIntPipe) sessionId: number,
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query("programId", new ParseIntPipe({ optional: true })) programId?: number,
  ) {
    return this.training.listSessionAssignmentsForFranchisee(
      sessionId,
      user,
      programId,
    );
  }

  @Get("ci-training/sessions/:id/waiting")
  listWaitingForSession(
    @Param("id", ParseIntPipe) sessionId: number,
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query("programId", new ParseIntPipe({ optional: true })) programId?: number,
  ) {
    return this.training.listWaitingForSession(sessionId, user, programId);
  }

  @Post("ci-training/sessions/:id/bulk-assign")
  bulkAssignToSession(
    @Param("id", ParseIntPipe) sessionId: number,
    @Body() dto: BulkAssignSessionDto,
    @CurrentUser() user: FranchiseeJwtPayload,
  ) {
    return this.training.franchiseeBulkAssignToSession(
      sessionId,
      user,
      dto.assignmentIds,
    );
  }
}
