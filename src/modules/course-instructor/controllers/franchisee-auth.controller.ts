import {
  Body,
  Controller,
  Get,
  Post,
  Param,
  ParseIntPipe,
  Query,
  UseGuards,
} from "@nestjs/common";
import { Type, Transform } from "class-transformer";
import { IsArray, IsInt, IsOptional } from "class-validator";
import { FranchiseeJwtGuard } from "@infra/auth/franchisee-jwt.guard";
import { FranchiseOperationalAccessGuard } from "@infra/auth/franchise-operational-access.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { FranchiseeJwtPayload } from "@infra/auth/auth.types";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { CiListQueryDto } from "../application/dto/ci-list-query.dto";
import { CIService } from "../application/services/ci.service";
import { CreateCiApplicationDto } from "../application/dto/create-ci-application.dto";
import { CheckCiEmailAvailabilityDto } from "../application/dto/check-ci-email-availability.dto";
import { CITrainingReadFacade } from "../../ci-training/application/services/ci-training-read.facade";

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

function eligibleLevelIds(query: EligibleCiQueryDto): number[] {
  const levelIds = normalizedIds(query.levelIds);
  if (levelIds.length) return levelIds;

  const bracketLevelIds = normalizedIds(query["levelIds[]"]);
  if (bracketLevelIds.length) return bracketLevelIds;

  if (query.levelId != null) {
    const levelId = Number(query.levelId);
    return Number.isInteger(levelId) && levelId > 0 ? [levelId] : [];
  }
  return [];
}

function eligibleProgramId(query: EligibleCiQueryDto): number | undefined {
  if (query.programId == null) return undefined;
  const programId = Number(query.programId);
  return Number.isInteger(programId) && programId > 0 ? programId : undefined;
}

@Controller("course-instructor")
@UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
export class CourseInstructorFranchiseeAuthController {
  constructor(
    private readonly ci: CIService,
    private readonly trainingReads: CITrainingReadFacade,
  ) {}

  @Get()
  list(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: CiListQueryDto,
    @Query("programId") programIdRaw?: string,
    @Query("agreementId") agreementIdRaw?: string,
  ) {
    const programId =
      programIdRaw != null && programIdRaw !== ""
        ? Number(programIdRaw)
        : undefined;
    const agreementId =
      agreementIdRaw != null && agreementIdRaw !== ""
        ? Number(agreementIdRaw)
        : undefined;
    return this.ci.listForFranchise(user.franchiseId, query, {
      programId: Number.isFinite(programId) ? programId : undefined,
      agreementId: Number.isFinite(agreementId) ? agreementId : undefined,
    });
  }

  @Post()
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

  @Get("eligible-for-certificate")
  eligibleForCertificate(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: EligibleCiQueryDto,
  ) {
    return this.trainingReads.listEligibleForCertificate(
      user.franchiseId,
      eligibleLevelIds(query),
      eligibleProgramId(query),
    );
  }

  /** Eager-uniqueness probe for the Add CI modal. Before `:id`. */
  @Get("check-availability")
  checkAvailability(@Query() query: CheckCiEmailAvailabilityDto) {
    return this.ci.checkEmailAvailability(query.value, query.excludeId);
  }

  @Get(":id")
  getOne(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.ci.getForFranchise(id, user.franchiseId);
  }

  @Get(":id/onboarding-status")
  onboardingStatus(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.ci.getOnboardingStatusForFranchise(id, user.franchiseId);
  }
}
