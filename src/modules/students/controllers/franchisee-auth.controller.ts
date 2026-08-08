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
import { FranchiseeJwtGuard } from "../../../infrastructure/auth/franchisee-jwt.guard";
import { FranchiseOperationalAccessGuard } from "../../../infrastructure/auth/franchise-operational-access.guard";
import { CurrentUser } from "../../../infrastructure/auth/current-user.decorator";
import type { FranchiseeJwtPayload } from "../../../infrastructure/auth/auth.types";
import { ListQueryDto } from "../../../shared-kernel/pagination/pagination.dto";
import { StudentEnrollmentService } from "../application/services/student-enrollment.service";
import { StudentIdCardService } from "../application/services/student-id-card.service";
import { StudentLifecycleService } from "../application/services/student-lifecycle.service";
import { EnrollStudentDto } from "../application/dto/enroll-student.dto";
import { UpdateStudentFranchiseDto } from "../application/dto/update-student.dto";
import { StudentListQueryDto } from "../application/dto/student-list-query.dto";
import { RequestIdCardDto } from "../application/dto/request-id-card.dto";

@Controller("student")
@UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
export class StudentFranchiseeController {
  constructor(
    private readonly enrollment: StudentEnrollmentService,
    private readonly idCard: StudentIdCardService,
    private readonly lifecycle: StudentLifecycleService,
  ) {}

  @Post()
  enroll(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: EnrollStudentDto,
  ) {
    return this.enrollment.enroll(user.sub, user.franchiseId, dto);
  }

  @Patch(":id")
  update(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateStudentFranchiseDto,
  ) {
    return this.enrollment.updateForFranchise(id, user.franchiseId, dto, user.sub);
  }

  @Get()
  list(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: StudentListQueryDto,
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
    return this.enrollment.listByFranchise(user.franchiseId, query, {
      programId: Number.isFinite(programId) ? programId : undefined,
      agreementId: Number.isFinite(agreementId) ? agreementId : undefined,
    });
  }

  @Get("eligible")
  eligible(@CurrentUser() user: FranchiseeJwtPayload) {
    return this.enrollment.listEligible(user.franchiseId);
  }

  @Get(":id/lifecycle")
  studentLifecycle(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.lifecycle.getLifecycleForFranchiseStudent(id, user.franchiseId);
  }

  @Get(":id")
  one(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.enrollment.findByIdForFranchise(id, user.franchiseId);
  }
}

@Controller("id-card")
@UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
export class IdCardFranchiseeController {
  constructor(private readonly idCard: StudentIdCardService) {}

  @Post("request")
  request(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: RequestIdCardDto,
  ) {
    return this.idCard.requestIdCard(dto.studentId, user.franchiseId);
  }
}
