import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { FranchiseeJwtGuard } from "@infra/auth/franchisee-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { FranchiseeJwtPayload } from "@infra/auth/auth.types";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { CIAgreementsService } from "../application/services/ci-agreements.service";
import {
  SignatureSanitizerService,
  UploadedSignatureBuffer,
} from "../../partner-identity/application/services/signature-sanitizer.service";

@Controller("contracting/ci-agreements")
@UseGuards(FranchiseeJwtGuard)
export class ContractingFranchiseeCiAgreementController {
  constructor(
    private readonly ciAgreements: CIAgreementsService,
    private readonly signatureSanitizer: SignatureSanitizerService,
  ) {}

  @Get()
  list(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: ListQueryDto,
  ) {
    return this.ciAgreements.listForFranchisee(user.sub, query);
  }

  @Get(":id")
  getOne(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
  ) {
    return this.ciAgreements.getForFranchisee(id, user.sub);
  }

  @Post(":id/sign-franchisee")
  @UseInterceptors(FileInterceptor("signature"))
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
    return this.ciAgreements.signAsFranchisee({
      agreementId: id,
      franchiseeId: user.sub,
      uploadedPath,
    });
  }
}
