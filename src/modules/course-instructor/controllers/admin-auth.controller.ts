import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Patch,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { SuperAdminGuard } from "@infra/auth/super-admin.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { PHOTO_UPLOAD_LIMITS } from "@shared/upload/upload-limits";
import type { UploadedPhoto } from "@infra/uploads/profile-photo-storage.service";
import { CIService } from "../application/services/ci.service";
import { CIPhotoService } from "../application/services/ci-photo.service";
import { CiFranchiseAdminService } from "../application/services/ci-franchise-admin.service";
import { ApproveCiApplicationDto } from "../application/dto/approve-ci-application.dto";
import { CheckCiEmailAvailabilityDto } from "../application/dto/check-ci-email-availability.dto";
import { ResendCiCredentialsDto } from "../application/dto/resend-ci-credentials.dto";
import {
  AttachCiFranchiseDto,
  TransferCiOwnershipDto,
} from "../application/dto/ci-franchise-admin.dto";

@Controller("admin/course-instructor")
@UseGuards(AdminJwtGuard)
export class CourseInstructorAdminAuthController {
  constructor(
    private readonly ci: CIService,
    private readonly ciFranchises: CiFranchiseAdminService,
    private readonly photos: CIPhotoService,
  ) {}

  @Get()
  list(@Query() query: ListQueryDto, @CurrentUser() admin: AdminJwtPayload) {
    return this.ci.listAllForAdmin(query, admin);
  }

  @Get("summary")
  listSummary(@Query() query: ListQueryDto) {
    return this.ci.listSummariesForAdmin(query);
  }

  /** Eager-uniqueness probe for the admin CI setup dialog. Before `:id`. */
  @Get("check-availability")
  checkAvailability(@Query() query: CheckCiEmailAvailabilityDto) {
    return this.ci.checkEmailAvailability(query.value, query.excludeId);
  }

  /**
   * Full filtered export of the admin CI table (page/limit ignored). Takes
   * @Res() to bypass the global ResponseInterceptor so the body is raw CSV,
   * not `{success, data, requestId}`. Declared before `:id` so the static
   * segment wins.
   */
  @Get("export")
  async exportAll(
    @Query() query: ListQueryDto,
    @CurrentUser() admin: AdminJwtPayload,
    @Res() res: Response,
  ): Promise<void> {
    const csv = await this.ci.exportAllForAdminCsv(query, admin);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="course-instructors-export-${stamp}.csv"`,
    );
    // BOM so Excel decodes the body as UTF-8.
    res.send(`\uFEFF${csv}`);
  }

  @Get(":id")
  async getOne(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    const ci = await this.ci.getForAdmin(id, admin);
    const franchises = await this.ciFranchises.listFranchises(id, admin);
    const json = (ci as any).toJSON();
    // Auth credential — never ship it on a detail read.
    delete json.password;
    return { ...json, franchises };
  }

  // ── multi-franchise membership (attach / detach / transfer) ───────────────

  @Get(":id/franchises")
  listFranchises(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ciFranchises.listFranchises(id, admin);
  }

  @Post(":id/franchises")
  attachFranchise(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: AttachCiFranchiseDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ciFranchises.attachFranchise(id, dto, admin);
  }

  @Delete(":id/franchises/:franchiseId")
  detachFranchise(
    @Param("id", ParseIntPipe) id: number,
    @Param("franchiseId") franchiseId: string,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ciFranchises.detachFranchise(id, franchiseId, admin);
  }

  @Post(":id/transfer")
  transferOwnership(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: TransferCiOwnershipDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ciFranchises.transferOwnership(id, dto, admin);
  }

  @Get(":id/agreement")
  getAgreement(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ci.getAgreementForAdmin(id, admin);
  }

  @Patch(":id/approve")
  approve(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: ApproveCiApplicationDto,
  ) {
    return this.ci.adminApprove(
      id,
      admin.sub,
      dto.tenure,
      dto.password,
      admin,
      dto.trainingPlan,
    );
  }

  @Patch(":id/reject")
  reject(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ci.adminReject(id, admin.sub, admin);
  }

  /** Irreversible hard delete — superadmin only, like every aggregate delete. */
  @Delete(":id")
  @UseGuards(SuperAdminGuard)
  remove(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ciFranchises.deleteInstructor(id, admin);
  }

  @Post(":id/resend-credentials-email")
  resendCredentialsEmail(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: ResendCiCredentialsDto,
  ) {
    return this.ci.adminResendCredentialsEmail(id, dto.password, admin);
  }

  /** No @Body(): the request carries only the file field, so the global
   *  forbidNonWhitelisted pipe has nothing to reject. */
  @Post(":id/photo")
  @UseInterceptors(FileInterceptor("photo", PHOTO_UPLOAD_LIMITS))
  replacePhoto(
    @CurrentUser() admin: AdminJwtPayload,
    @Param("id", ParseIntPipe) id: number,
    @UploadedFile() file?: UploadedPhoto,
  ) {
    return this.photos.replaceForAdmin(id, file ?? {}, admin);
  }

  @Delete(":id/photo")
  removePhoto(
    @CurrentUser() admin: AdminJwtPayload,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.photos.removeForAdmin(id, admin);
  }
}
