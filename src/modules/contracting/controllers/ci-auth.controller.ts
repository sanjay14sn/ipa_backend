import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { SIGNATURE_UPLOAD_LIMITS } from "@shared/upload/upload-limits";
import { CourseInstructorJwtGuard } from "@infra/auth/course-instructor-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { CourseInstructorJwtPayload } from "@infra/auth/auth.types";
import { AgreementSignatoryRole } from "@shared/enums/domain.enums";
import { SignAgreementDto } from "../application/dto/sign-agreement.dto";
import { AgreementSigningService } from "../application/services/agreement-signing.service";
import { CiAgreementViewService } from "../application/services/ci-agreement-view.service";
import {
  SIGNATURE_SANITIZER,
  type SignatureSanitizerPort,
  type UploadedSignatureBuffer,
} from "@partner-identity/index-contracts";

@Controller("ci/agreement")
@UseGuards(CourseInstructorJwtGuard)
export class ContractingCiAuthController {
  constructor(
    private readonly ciViews: CiAgreementViewService,
    private readonly signing: AgreementSigningService,
    @Inject(SIGNATURE_SANITIZER)
    private readonly signatureSanitizer: SignatureSanitizerPort,
  ) {}

  @Get()
  me(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.ciViews.getForInstructor(user.instructorId);
  }

  @Post(":id/sign")
  @UseInterceptors(FileInterceptor("signature", SIGNATURE_UPLOAD_LIMITS))
  sign(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Body() dto: SignAgreementDto,
    @UploadedFile() file?: UploadedSignatureBuffer,
  ) {
    const useExisting = dto?.useExisting === true;
    let uploadedPath: string | undefined;

    if (file?.buffer?.length) {
      const saved = this.signatureSanitizer.saveSignature(file, `ci-ag-${id}`);
      uploadedPath = saved.relativePath;
    }

    if (!uploadedPath && !useExisting) {
      throw new BadRequestException(
        "signature file or useExisting=true is required",
      );
    }

    return this.signing.submitSignature({
      agreementId: id,
      role: AgreementSignatoryRole.COURSE_INSTRUCTOR,
      signerId: user.instructorId,
      useExisting,
      uploadedPath,
    });
  }

  /**
   * Update the CI's on-file signature without changing agreement state.
   * Used when an agreement was created by admin and the CI signature was never captured.
   */
  @Patch(":id/signature")
  @UseInterceptors(FileInterceptor("signature", SIGNATURE_UPLOAD_LIMITS))
  async updateSignature(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: CourseInstructorJwtPayload,
    @UploadedFile() file?: UploadedSignatureBuffer,
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException("signature file is required");
    }
    const saved = this.signatureSanitizer.saveSignature(file, `ci-ag-${id}`);
    return this.signing.patchSignatureFile(
      id,
      AgreementSignatoryRole.COURSE_INSTRUCTOR,
      user.instructorId,
      saved.relativePath,
    );
  }
}

/**
 * Multi-franchise list read: every agreement the CI holds, one detail view
 * per franchise (handler first, each with its own chain as history). The
 * singular GET /ci/agreement above stays as the handler-agreement read —
 * signing remains per-agreement-id on the controller above.
 */
@Controller("ci/agreements")
@UseGuards(CourseInstructorJwtGuard)
export class ContractingCiAgreementsController {
  constructor(private readonly ciViews: CiAgreementViewService) {}

  @Get()
  list(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.ciViews.listForInstructor(user.instructorId);
  }
}
