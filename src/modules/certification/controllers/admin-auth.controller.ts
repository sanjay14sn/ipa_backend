import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import type { Response } from "express";
import { FileInterceptor } from "@nestjs/platform-express";
import { AdminJwtGuard } from "../../../infrastructure/auth/admin-jwt.guard";
import { CurrentUser } from "../../../infrastructure/auth/current-user.decorator";
import type { AdminJwtPayload } from "../../../infrastructure/auth/auth.types";
import { ListQueryDto } from "../../../shared-kernel/pagination/pagination.dto";
import { CertificateIssuanceService } from "../application/services/certificate-issuance.service";
import {
  CertificateTemplateService,
  type CertificateTemplateUploadFile,
} from "../application/services/certificate-template.service";
import { CertificateDispatchService } from "../application/services/certificate-dispatch.service";
import { StreamCertificateService } from "@students/application/services/stream-certificate.service";
import { RejectCertificateDto } from "../application/dto/reject-certificate.dto";
import { SetCertificateTemplateDto } from "../application/dto/set-certificate-template.dto";

@Controller("admin/certification")
@UseGuards(AdminJwtGuard)
export class CertificationAdminController {
  constructor(
    private readonly issuance: CertificateIssuanceService,
    private readonly templateService: CertificateTemplateService,
    private readonly dispatch: CertificateDispatchService,
    private readonly streamCertificates: StreamCertificateService,
  ) {}

  @Get("summary")
  listSummaries(@Query() query: ListQueryDto) {
    return this.issuance.listSummariesForAdmin(query);
  }

  @Get("requests")
  listRequests(@Query() query: ListQueryDto) {
    return this.issuance.listForAdmin(query);
  }

  @Get("student/:studentId")
  listForStudent(
    @Param("studentId", ParseIntPipe) studentId: number,
    @Query() query: ListQueryDto,
  ) {
    return this.issuance.listForStudentAdmin(studentId, query);
  }

  @Get("certificate/:id/pdf")
  async getCertificatePdf(
    @Param("id", ParseIntPipe) id: number,
    @Res() res: Response,
  ) {
    const pdfBytes = await this.issuance.buildCertificatePdfBuffer(id);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="certificate-${id}.pdf"`,
    );
    res.send(Buffer.from(pdfBytes));
  }

  /**
   * RENAMED from `POST certificates/bulk-dispatch` which only did bulk-APPROVE
   * (issue PDFs). The true bulk-dispatch flow lives at
   * `POST certificates/bulk-dispatch/preview` and
   * `POST certificates/bulk-dispatch/confirm`.
   */
  @Post("certificates/bulk-approve")
  bulkApproveCertificates(
    @Body() dto: { ids: number[] },
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.issuance.bulkApproveCertificates(dto.ids ?? [], admin.sub);
  }

  // ── True bulk-dispatch lifecycle ────────────────────────────────────────────

  /** List ISSUED + NOT_DISPATCHED certificates — input for the bulk-dispatch UI. */
  @Get("certificates/dispatch-eligible")
  listDispatchEligible(@Query() query: ListQueryDto) {
    return this.dispatch.listEligible(query);
  }

  /**
   * Widened eligibility list (PENDING ∪ ISSUED+NOT_DISPATCHED) — backs the
   * combined Approve-and-Dispatch modal picker so the admin can select PENDING
   * certs alongside already-issued ones and approve+dispatch in one flow.
   */
  @Get("certificates/approve-and-dispatch-eligible")
  listApproveAndDispatchEligible(@Query() query: ListQueryDto) {
    return this.dispatch.listApproveAndDispatchEligible(query);
  }

  /**
   * Classify ids into approve-now vs already-issued vs ineligible buckets.
   * Pure read; used by the modal's step-2 summary preview.
   */
  @Post("certificates/dispatch-eligible/classify")
  classifyForApproveAndDispatch(@Body() dto: { ids: number[] }) {
    return this.dispatch.classifyForApproveAndDispatch(dto.ids ?? []);
  }

  /**
   * Approve any PENDING ids in the input (no-op for already-ISSUED).
   * Throws 400 if any id is REJECTED/NONE/already-DISPATCHED. The combined
   * frontend flow calls this immediately before `bulk-dispatch/preview`.
   */
  @Post("certificates/approve-and-dispatch/approve")
  approveSubsetForDispatch(
    @Body() dto: { ids: number[] },
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.dispatch.approveSubset(dto.ids ?? [], admin.sub);
  }

  /**
   * Step 1 of bulk dispatch: returns a single merged PDF with one cert per
   * page, suitable for download + printing. Throws 400 if any id is not
   * dispatch-eligible. Pure read; no state change.
   */
  @Post("certificates/bulk-dispatch/preview")
  async previewBulkDispatch(
    @Body() dto: { ids?: number[]; streamCertIds?: number[] },
    @Res() res: Response,
  ) {
    const bytes = await this.dispatch.previewMergedPdf(
      dto.ids ?? [],
      dto.streamCertIds ?? [],
    );
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="certificates-bulk-${Date.now()}.pdf"`,
    );
    res.send(Buffer.from(bytes));
  }

  /**
   * Step 2 of bulk dispatch: idempotently flips eligible SLP rows to
   * DISPATCHED, attaching them to either a new dispatch order or an
   * `orderId` the admin selected. Returns which ids were dispatched vs
   * skipped (already-dispatched) and the order id.
   */
  @Post("certificates/bulk-dispatch/confirm")
  confirmBulkDispatch(
    @Body() dto: { ids?: number[]; streamCertIds?: number[]; orderId?: number },
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.dispatch.confirmDispatch(
      dto.ids ?? [],
      admin.sub,
      dto.orderId,
      dto.streamCertIds ?? [],
    );
  }

  // ── Stream completion certificates ──────────────────────────────────────────

  @Get("stream-certificates")
  listStreamCertificates(@Query() query: ListQueryDto) {
    return this.streamCertificates.listForAdmin(query);
  }

  @Get("stream-certificates/dispatch-eligible")
  listStreamCertificatesDispatchEligible(@Query() query: ListQueryDto) {
    return this.streamCertificates.listDispatchEligible(query);
  }

  @Patch("stream-certificate/:id/approve")
  approveStreamCertificate(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.streamCertificates.issuePending(id, admin.sub);
  }

  @Get("stream-certificate/:id/pdf")
  async getStreamCertificatePdf(
    @Param("id", ParseIntPipe) id: number,
    @Res() res: Response,
  ) {
    const pdfBytes = await this.streamCertificates.getPdfBytes(id);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="stream-certificate-${id}.pdf"`,
    );
    res.send(Buffer.from(pdfBytes));
  }

  @Patch("certificate/:id/approve")
  approve(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.issuance.approveCertificate(id, admin.sub);
  }

  @Patch("certificate/:id/reject")
  reject(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: RejectCertificateDto,
  ) {
    return this.issuance.rejectCertificate(id, dto.reason, admin.sub);
  }

  @Get("template")
  listTemplates(@Query() query: ListQueryDto) {
    return this.templateService.listTemplates(query);
  }

  @Post("template/upload")
  @UseInterceptors(FileInterceptor("file"))
  uploadTemplate(
    @CurrentUser() admin: AdminJwtPayload,
    @Body("programId") programId: string,
    @Body("data") rawData: string,
    @UploadedFile() file: CertificateTemplateUploadFile,
    @Body("streamId") streamId?: string,
  ) {
    const data = rawData ? JSON.parse(rawData) : {};
    return this.templateService.uploadAndSaveTemplate(
      Number(programId),
      admin.sub,
      file,
      data,
      streamId ? Number(streamId) : null,
    );
  }

  @Post("template")
  createTemplate(
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: SetCertificateTemplateDto,
  ) {
    return this.templateService.createTemplate(admin.sub, dto);
  }

  @Patch("template/:id")
  updateTemplate(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: Partial<SetCertificateTemplateDto>,
  ) {
    return this.templateService.updateTemplate(id, admin.sub, dto);
  }
}
