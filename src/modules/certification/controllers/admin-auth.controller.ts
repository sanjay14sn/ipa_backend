import {
  Body,
  Controller,
  Delete,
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
import { DOCUMENT_UPLOAD_LIMITS } from "@shared/upload/upload-limits";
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
import { RejectCertificateDto } from "../application/dto/reject-certificate.dto";
import { SetCertificateTemplateDto } from "../application/dto/set-certificate-template.dto";
import { UpdateCertificateTemplateDto } from "../application/dto/update-certificate-template.dto";
import { CertificateLevelService } from "../application/services/certificate-level.service";
import { BulkAssignLevelCertificateDto } from "../application/dto/bulk-assign-level-certificate.dto";
import {
  CertificateIdsDto,
  ConfirmBulkDispatchDto,
  OptionalCertificateIdsDto,
} from "../application/dto/certificate-ids.dto";

@Controller("admin/certification")
@UseGuards(AdminJwtGuard)
export class CertificationAdminController {
  constructor(
    private readonly issuance: CertificateIssuanceService,
    private readonly templateService: CertificateTemplateService,
    private readonly dispatch: CertificateDispatchService,
    private readonly certLevels: CertificateLevelService,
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
    @Body() dto: CertificateIdsDto,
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
  classifyForApproveAndDispatch(@Body() dto: CertificateIdsDto) {
    return this.dispatch.classifyForApproveAndDispatch(dto.ids ?? []);
  }

  /**
   * Approve any PENDING ids in the input (no-op for already-ISSUED).
   * Throws 400 if any id is REJECTED/NONE/already-DISPATCHED. The combined
   * frontend flow calls this immediately before `bulk-dispatch/preview`.
   */
  @Post("certificates/approve-and-dispatch/approve")
  approveSubsetForDispatch(
    @Body() dto: CertificateIdsDto,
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
    @Body() dto: OptionalCertificateIdsDto,
    @Res() res: Response,
  ) {
    const bytes = await this.dispatch.previewMergedPdf(dto.ids ?? []);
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
    @Body() dto: ConfirmBulkDispatchDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.dispatch.confirmDispatch(dto.ids ?? [], admin.sub, dto.orderId);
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

  /**
   * With `?programId=`, returns the program's full certificate pool (array of
   * named templates). Without it, the legacy paginated list.
   */
  @Get("template")
  listTemplates(@Query() query: ListQueryDto) {
    const programId = (query as any).programId;
    if (programId) {
      return this.templateService.listForProgram(Number(programId));
    }
    return this.templateService.listTemplates(query);
  }

  @Post("template/upload")
  @UseInterceptors(FileInterceptor("file", DOCUMENT_UPLOAD_LIMITS))
  uploadTemplate(
    @CurrentUser() admin: AdminJwtPayload,
    @Body("programId") programId: string,
    @Body("data") rawData: string,
    @UploadedFile() file: CertificateTemplateUploadFile,
  ) {
    const data = rawData ? JSON.parse(rawData) : {};
    return this.templateService.uploadAndSaveTemplate(
      Number(programId),
      admin.sub,
      file,
      data,
    );
  }

  /** Replace an existing template's PDF in place (id and level attachments kept). */
  @Post("template/:id/upload")
  @UseInterceptors(FileInterceptor("file", DOCUMENT_UPLOAD_LIMITS))
  replaceTemplateFile(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body("data") rawData: string,
    @UploadedFile() file: CertificateTemplateUploadFile,
  ) {
    const data = rawData ? JSON.parse(rawData) : {};
    return this.templateService.replaceTemplateFile(id, admin.sub, file, data);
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
    @Body() dto: UpdateCertificateTemplateDto,
  ) {
    return this.templateService.updateTemplate(id, admin.sub, dto);
  }

  @Delete("template/:id")
  async deleteTemplate(@Param("id", ParseIntPipe) id: number) {
    await this.templateService.deleteTemplate(id);
    return { message: "Certificate template deleted" };
  }

  // ── Level ↔ certificate-template attachment (mirrors inventory level items) ──

  /** Templates attached to a level (the certs issued on completing it). */
  @Get("level/:levelId/templates")
  listLevelTemplates(@Param("levelId", ParseIntPipe) levelId: number) {
    return this.certLevels.listForLevel(levelId);
  }

  @Post("level/:levelId/templates/bulk-assign")
  bulkAssignLevelTemplates(
    @Param("levelId", ParseIntPipe) levelId: number,
    @Body() dto: BulkAssignLevelCertificateDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.certLevels.bulkAssignLevelTemplates(
      levelId,
      dto.items,
      admin.sub,
    );
  }

  @Delete("level/:levelId/templates/:templateId")
  async unassignLevelTemplate(
    @Param("levelId", ParseIntPipe) levelId: number,
    @Param("templateId", ParseIntPipe) templateId: number,
  ) {
    await this.certLevels.removeLevelTemplate(levelId, templateId);
    return { message: "Certificate removed from level" };
  }
}
