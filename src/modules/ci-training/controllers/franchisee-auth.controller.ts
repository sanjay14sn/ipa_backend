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
import { Transform, Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
  IsOptional,
} from "class-validator";
import { ReceivablesReadFacade } from "@receivables/application/services/receivables-read.facade";
import { CITrainingService } from "../application/services/ci-training.service";

function toQueryArray(value: unknown): unknown[] | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  return Array.isArray(value) ? value : [value];
}

function normalizedIds(value: unknown): number[] {
  const values = toQueryArray(value);
  if (!values) return [];
  return values
    .map((id) => Number(id))
    .filter((id) => Number.isInteger(id) && id > 0);
}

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
  ["levelIds[]"]?: number[];
}

@Controller("course-instructor")
@UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
export class CITrainingFranchiseeAuthController {
  constructor(
    private readonly training: CITrainingService,
    private readonly receivablesReads: ReceivablesReadFacade,
  ) {}

  @Get(":id/active-training-level")
  activeLevel(@Param("id", ParseIntPipe) id: number) {
    return this.training.getActiveTrainingLevel(id);
  }

  @Get(":id/training-progress")
  trainingProgress(@Param("id", ParseIntPipe) id: number) {
    return this.training.getTrainingProgress(id);
  }

  @Get(":id/receivables")
  receivables(@Param("id", ParseIntPipe) id: number) {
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

  @Get("eligible-for-certificate")
  eligibleForCertificate(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: EligibleCiQueryDto,
  ) {
    const levelIds = normalizedIds(query.levelIds);
    const bracketLevelIds = normalizedIds(query["levelIds[]"]);
    const levelId =
      query.levelId != null && Number.isInteger(Number(query.levelId))
        ? [Number(query.levelId)]
        : [];

    return this.training.listEligibleForCertificate(
      user.franchiseId,
      levelIds.length
        ? levelIds
        : bracketLevelIds.length
          ? bracketLevelIds
          : levelId,
      query.programId,
    );
  }
}
