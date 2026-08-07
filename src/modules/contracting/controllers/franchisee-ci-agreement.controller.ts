import {
  Controller,
  Get,
  Inject,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { SIGNATURE_UPLOAD_LIMITS } from "@shared/upload/upload-limits";
import { FranchiseeJwtGuard } from "@infra/auth/franchisee-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { FranchiseeJwtPayload } from "@infra/auth/auth.types";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { AgreementSignatoryRole } from "@shared/enums/domain.enums";
import { AgreementSigningService } from "../application/services/agreement-signing.service";
import { CiAgreementViewService } from "../application/services/ci-agreement-view.service";
import {
  SIGNATURE_SANITIZER,
  type SignatureSanitizerPort,
  type UploadedSignatureBuffer,
} from "@partner-identity/index-contracts";

@Controller("contracting/ci-agreements")
@UseGuards(FranchiseeJwtGuard)
export class ContractingFranchiseeCiAgreementController {
  constructor(
    private readonly ciViews: CiAgreementViewService,
    private readonly signing: AgreementSigningService,
    @Inject(SIGNATURE_SANITIZER)
    private readonly signatureSanitizer: SignatureSanitizerPort,
  ) {}

  @Get()
  list(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: ListQueryDto,
  ) {
    return this.ciViews.listForFranchisee(user.sub, query);
  }

  @Get(":id")
  getOne(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
  ) {
    return this.ciViews.getForFranchisee(id, user.sub);
  }

  /** Franchisee countersign — completes the CI set, auto-activating the agreement. */
  @Post(":id/sign-franchisee")
  @UseInterceptors(FileInterceptor("signature", SIGNATURE_UPLOAD_LIMITS))
  signFranchisee(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
    @UploadedFile() file?: UploadedSignatureBuffer,
  ) {
    let uploadedPath: string | undefined;
    if (file?.buffer?.length) {
      const saved = this.signatureSanitizer.saveSignature(file, `ci-ag-${id}`);
      uploadedPath = saved.relativePath;
    }
    return this.signing.submitSignature({
      agreementId: id,
      role: AgreementSignatoryRole.FRANCHISEE,
      signerId: user.sub,
      useExisting: !uploadedPath,
      uploadedPath,
    });
  }
}
