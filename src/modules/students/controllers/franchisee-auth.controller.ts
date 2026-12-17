import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { PHOTO_UPLOAD_LIMITS } from "../../../shared-kernel/upload/upload-limits";
import type { UploadedPhoto } from "../../../infrastructure/uploads/profile-photo-storage.service";
import { FranchiseeJwtGuard } from "../../../infrastructure/auth/franchisee-jwt.guard";
import { FranchiseOperationalAccessGuard } from "../../../infrastructure/auth/franchise-operational-access.guard";
import { CurrentUser } from "../../../infrastructure/auth/current-user.decorator";
import type { FranchiseeJwtPayload } from "../../../infrastructure/auth/auth.types";
import { ListQueryDto } from "../../../shared-kernel/pagination/pagination.dto";
import { StudentEnrollmentService } from "../application/services/student-enrollment.service";
import { StudentPhotoService } from "../application/services/student-photo.service";
import { StudentIdCardService } from "../application/services/student-id-card.service";
import { StudentLifecycleService } from "../application/services/student-lifecycle.service";
import { StudentFeeConfigurationService } from "../application/services/student-fee-configuration.service";
import { EnrollStudentDto } from "../application/dto/enroll-student.dto";
import { UpdateStudentFranchiseDto } from "../application/dto/update-student.dto";
import { StudentListQueryDto } from "../application/dto/student-list-query.dto";
import { RequestIdCardDto } from "../application/dto/request-id-card.dto";
import { SaveStudentFeeConfigurationDto } from "../application/dto/save-student-fee-configuration.dto";
import { UpdateStudentFeeInstallmentDto } from "../application/dto/update-student-fee-installment.dto";

@Controller("student")
@UseGuards(FranchiseeJwtGuard, FranchiseOperationalAccessGuard)
export class StudentFranchiseeController {
  constructor(
    private readonly enrollment: StudentEnrollmentService,
    private readonly idCard: StudentIdCardService,
    private readonly lifecycle: StudentLifecycleService,
    private readonly photos: StudentPhotoService,
    private readonly feeConfigurations: StudentFeeConfigurationService,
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

  /** No @Body(): the request carries only the file field, so the global
   *  forbidNonWhitelisted pipe has nothing to reject. */
  @Post(":id/photo")
  @UseInterceptors(FileInterceptor("photo", PHOTO_UPLOAD_LIMITS))
  replacePhoto(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
    @UploadedFile() file?: UploadedPhoto,
  ) {
    return this.photos.replaceForFranchise(
      id,
      user.franchiseId,
      file ?? {},
      user.sub,
    );
  }

  @Delete(":id/photo")
  removePhoto(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.photos.removeForFranchise(id, user.franchiseId, user.sub);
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

  @Get("fees/summaries")
  listFeeSummaries(@CurrentUser() user: FranchiseeJwtPayload) {
    return this.feeConfigurations.listSummariesForFranchise(user.franchiseId);
  }

  @Get(":id/fees/history")
  getFeeHistory(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.feeConfigurations.getFeeHistoryForFranchiseStudent(
      user.franchiseId,
      id,
    );
  }

  @Get(":id/fees")
  getFees(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.feeConfigurations.getForFranchiseStudent(user.franchiseId, id);
  }

  @Put(":id/fees")
  saveFees(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: SaveStudentFeeConfigurationDto,
  ) {
    return this.feeConfigurations.saveForFranchiseStudent(
      user.franchiseId,
      id,
      dto,
      user.sub,
    );
  }

  @Post(":id/fees/pay")
  markFeesAsPaid(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.feeConfigurations.markAsPaidForFranchiseStudent(
      user.franchiseId,
      id,
      user.sub,
    );
  }

  @Patch(":id/fees/installments/:sequence")
  updateFeeInstallment(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("id", ParseIntPipe) id: number,
    @Param("sequence", ParseIntPipe) sequence: number,
    @Body() dto: UpdateStudentFeeInstallmentDto,
  ) {
    return this.feeConfigurations.updateInstallmentForFranchiseStudent(
      user.franchiseId,
      id,
      sequence,
      dto,
      user.sub,
    );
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
    return this.idCard.requestIdCard(dto.studentId, user.franchiseId, user.sub);
  }

  /** Publishes the digital ID to the student/parent app (`idIssued = Issued`). */
  @Patch(":studentId/issue")
  issue(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("studentId", ParseIntPipe) studentId: number,
  ) {
    return this.idCard.issueForFranchise(
      studentId,
      user.franchiseId,
      user.sub,
    );
  }
}
