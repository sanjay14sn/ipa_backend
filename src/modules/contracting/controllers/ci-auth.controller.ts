import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { CourseInstructorJwtGuard } from "@infra/auth/course-instructor-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { CourseInstructorJwtPayload } from "@infra/auth/auth.types";
import { SignAgreementDto } from "../application/dto/sign-agreement.dto";
import { CIAgreementsService } from "../application/services/ci-agreements.service";
import {
  SignatureSanitizerService,
  UploadedSignatureBuffer,
} from "../../partner-identity/application/services/signature-sanitizer.service";

@Controller("ci/agreement")
@UseGuards(CourseInstructorJwtGuard)
export class ContractingCiAuthController {
  constructor(
    private readonly ciAgreements: CIAgreementsService,
    private readonly signatureSanitizer: SignatureSanitizerService,
  ) {}

  @Get()
  me(@CurrentUser() user: CourseInstructorJwtPayload) {
    return this.ciAgreements.getForInstructor(user.instructorId);
  }

  @Post(":id/sign")
  @UseInterceptors(FileInterceptor("signature"))
  sign(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: CourseInstructorJwtPayload,
    @Body() dto: SignAgreementDto,
    @UploadedFile() file?: UploadedSignatureBuffer,
  ) {
    const useExisting = dto?.useExisting === true || (dto as any)?.useExisting === "true";
    let uploadedPath: string | undefined;

    if (file?.buffer?.length) {
      const saved = this.signatureSanitizer.saveSignature(file, `ci-ag-${id}`);
      uploadedPath = saved.relativePath;
    }

    if (!uploadedPath && !useExisting) {
      throw new BadRequestException("signature file or useExisting=true is required");
    }

    return this.ciAgreements.signAsInstructor({
      agreementId: id,
      instructorId: user.instructorId,
      useExisting,
      uploadedPath,
    });
  }

  /**
   * Update the CI's on-file signature without changing agreement state.
   * Used when an agreement was created by admin and the CI signature was never captured.
   */
  @Patch(":id/signature")
  @UseInterceptors(FileInterceptor("signature"))
  async updateSignature(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: CourseInstructorJwtPayload,
    @UploadedFile() file?: UploadedSignatureBuffer,
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException("signature file is required");
    }
    const saved = this.signatureSanitizer.saveSignature(file, `ci-ag-${id}`);
    return this.ciAgreements.patchCISignature(
      id,
      user.instructorId,
      saved.relativePath,
    );
  }
}
