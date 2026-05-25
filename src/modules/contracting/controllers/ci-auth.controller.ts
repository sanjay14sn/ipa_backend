import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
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
    let signaturePath = dto?.signaturePath?.trim();
    if (file?.buffer?.length) {
      const saved = this.signatureSanitizer.saveSignature(file, `ci-ag-${id}`);
      signaturePath = saved.relativePath;
    }
    if (!signaturePath) {
      throw new BadRequestException(
        "signature file or signaturePath is required",
      );
    }
    return this.ciAgreements.signAsInstructor({
      agreementId: id,
      instructorId: user.instructorId,
      signaturePath,
    });
  }
}
