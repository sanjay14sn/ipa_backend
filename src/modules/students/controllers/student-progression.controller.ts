import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  UseGuards,
} from "@nestjs/common";
import { IsEnum, IsNumber, IsOptional, Min } from "class-validator";
import { FranchiseeJwtGuard } from "../../../infrastructure/auth/franchisee-jwt.guard";
import { FranchiseOperationalAccessGuard } from "../../../infrastructure/auth/franchise-operational-access.guard";
import { CurrentUser } from "../../../infrastructure/auth/current-user.decorator";
import type { FranchiseeJwtPayload } from "../../../infrastructure/auth/auth.types";
import { StudentLevelProgressionService } from "../application/services/student-level-progression.service";
import { StudentEnrollmentService } from "../application/services/student-enrollment.service";
import { StudentNotFoundError } from "../students.errors";

class UpdateProgressionDto {
  @IsOptional()
  @IsEnum(["ENROLLED", "UNDERGOING", "COMPLETED", "FAILED"])
  status?: "ENROLLED" | "UNDERGOING" | "COMPLETED" | "FAILED";

  @IsOptional()
  @IsNumber()
  @Min(0)
  marks?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  theoryMarks?: number | null;
}

@Controller("student/:studentId/progression")
@UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
export class StudentProgressionController {
  constructor(
    private readonly progressionService: StudentLevelProgressionService,
    private readonly enrollmentService: StudentEnrollmentService,
  ) {}

  @Get()
  async list(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("studentId", ParseIntPipe) studentId: number,
  ) {
    const student = await this.enrollmentService.findByIdForFranchise(
      studentId,
      user.franchiseId,
    );
    if (!student) throw new StudentNotFoundError();
    return this.progressionService.listByStudent(studentId);
  }

  @Patch(":progressionId")
  async update(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("studentId", ParseIntPipe) studentId: number,
    @Param("progressionId", ParseIntPipe) progressionId: number,
    @Body() dto: UpdateProgressionDto,
  ) {
    await this.enrollmentService.findByIdForFranchise(
      studentId,
      user.franchiseId,
    );
    return this.progressionService.updateMarksAndStatus(progressionId, {
      status: dto.status,
      marks: dto.marks,
      theoryMarks: dto.theoryMarks,
      updatedBy: user.sub,
    });
  }
}
