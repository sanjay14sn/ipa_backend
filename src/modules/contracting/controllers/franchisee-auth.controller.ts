import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import type { Response } from "express";
import { FileInterceptor } from "@nestjs/platform-express";
import { SIGNATURE_UPLOAD_LIMITS } from "@shared/upload/upload-limits";
import type { Request } from "express";
import { FranchiseeJwtGuard } from "@infra/auth/franchisee-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { FranchiseeJwtPayload } from "@infra/auth/auth.types";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { AgreementSignatoryRole } from "@shared/enums/domain.enums";
import { AgreementDetailViewService } from "../application/services/agreement-detail-view.service";
import { AgreementScheduleBPdfService } from "../application/services/agreement-schedule-b-pdf.service";
import { AgreementsService } from "../application/services/agreements.service";
import { AgreementSigningService } from "../application/services/agreement-signing.service";
import { AgreementSwitcherService } from "../application/services/agreement-switcher.service";
import { ReceivablesReadFacade } from "../../receivables/application/services/receivables-read.facade";
import {
  SIGNATURE_SANITIZER,
  type SignatureSanitizerPort,
  type UploadedSignatureBuffer,
} from "@partner-identity/index-contracts";
import { SignAgreementDto } from "../application/dto/sign-agreement.dto";

@Controller("agreement")
@UseGuards(FranchiseeJwtGuard)
export class ContractingFranchiseeAuthController {
  constructor(
    private readonly agreements: AgreementsService,
    private readonly signing: AgreementSigningService,
    private readonly detailView: AgreementDetailViewService,
    private readonly switcher: AgreementSwitcherService,
    @Inject(SIGNATURE_SANITIZER)
    private readonly signatureSanitizer: SignatureSanitizerPort,
    private readonly scheduleB: AgreementScheduleBPdfService,
    private readonly receivables: ReceivablesReadFacade,
  ) {}

  @Get()
  list(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: ListQueryDto,
  ) {
    return this.detailView.listForFranchisee(user.sub, query);
  }

  /**
   * Agreement switcher feed for the current active franchise. Returns one item
   * per program-scope the franchisee can act on, with a derived lifecycle status.
   * Drives the second-level switcher below the franchise picker on the frontend.
   */
  @Get("switcher")
  switcherFeed(@CurrentUser() user: FranchiseeJwtPayload) {
    return this.switcher.listForFranchisee(user.franchiseId, user.sub);
  }

  @Get(":id")
  one(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
  ) {
    return this.detailView.getForFranchisee(id, user.sub);
  }

  /** Resolved legal document (clause text + dynamic values) for this agreement. */
  @Get(":id/content")
  content(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
  ) {
    return this.agreements.getResolvedAgreementContentForFranchisee(
      id,
      user.sub,
    );
  }

  /**
   * Schedule B PDF — available once no franchise-fee receivable items remain
   * outstanding on this agreement.
   */
  @Get(":id/schedule-b-pdf")
  async scheduleBFranchisee(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
    @Res() res: Response,
  ) {
    const agreement = await this.agreements.getAgreementForFranchisee(
      id,
      user.sub,
    );
    const summary = await this.receivables.getCompactSummaryForAgreement(
      id,
      user.sub,
    );
    const outstanding =
      summary.payableOutstandingAmount ?? summary.outstandingAmount ?? 0;
    if (outstanding > 0) {
      throw new ForbiddenException(
        "Schedule B is available after pending franchise fee payments are complete.",
      );
    }

    const pdf = await this.scheduleB.resolvePdf(agreement);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="IPA-agreement-${id}-schedule-b.pdf"`,
    );
    res.send(Buffer.from(pdf));
  }

  /**
   * Franchisee signs an Approved agreement.
   *
   * Two paths share this endpoint:
   *   1. Upload path: multipart upload with a `signature` file. The file is
   *      persisted under `uploads/agreement-signatures/` and recorded against
   *      this agreement.
   *   2. Use-existing path: pass `useExisting=true` as a form field (or query
   *      param) with no file. The franchisee's on-file signature
   *      (`franchisee.franchiseeSignature`) is reused — no upload needed.
   *
   * Both paths flip `agreement.signed = true`. The status remains `Approved`
   * until payment is linked (separate flow), at which point it transitions
   * to `Valid`.
   */
  @Post(":id/sign")
  @UseInterceptors(FileInterceptor("signature", SIGNATURE_UPLOAD_LIMITS))
  sign(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
    @Req() req: Request,
    @UploadedFile() file?: UploadedSignatureBuffer,
    @Body() body?: SignAgreementDto,
  ) {
    // Normalised by the DTO's @Transform (form-data sends 'true' as a string).
    const useExisting = body?.useExisting === true;

    let uploadedPath: string | undefined;
    if (file?.buffer?.length) {
      const saved = this.signatureSanitizer.saveSignature(file, `ag-${id}`);
      uploadedPath = saved.relativePath;
    }
    return this.signing.submitSignature({
      agreementId: id,
      role: AgreementSignatoryRole.FRANCHISEE,
      signerId: user.sub,
      useExisting,
      uploadedPath,
      signatureMethod: body?.signatureMethod,
      consentVersion: body?.consentVersion,
      ipAddress: extractClientIp(req),
      userAgent:
        typeof req.headers["user-agent"] === "string"
          ? req.headers["user-agent"]
          : null,
    });
  }
  /**
   * Zero-fee agreements have no Razorpay leg: once signed, the franchisee
   * confirms activation here and the APPROVED agreement flips to ACTIVE
   * directly (fee must be 0 — priced agreements are rejected).
   */
  @Post(":id/activate-free")
  activateFree(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
  ) {
    return this.agreements.activateZeroFeeForFranchisee(id, user.sub);
  }

  /**
   * Update the franchisee's on-file signature without changing agreement state.
   * Used when an agreement was created by admin and the signature was never captured.
   */
  @Patch(":id/signature")
  @UseInterceptors(FileInterceptor("signature", SIGNATURE_UPLOAD_LIMITS))
  async updateSignature(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
    @UploadedFile() file?: UploadedSignatureBuffer,
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException("signature file is required");
    }
    const saved = this.signatureSanitizer.saveSignature(file, `ag-${id}`);
    return this.signing.patchSignatureFile(
      id,
      AgreementSignatoryRole.FRANCHISEE,
      user.sub,
      saved.relativePath,
    );
  }
}

function extractClientIp(req: Request): string | null {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip ?? req.socket?.remoteAddress ?? null;
}
