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
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { SuperAdminGuard } from "@infra/auth/super-admin.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { PHOTO_UPLOAD_LIMITS } from "@shared/upload/upload-limits";
import type { UploadedPhoto } from "@infra/uploads/profile-photo-storage.service";
import { FranchiseeService } from "@partner-identity/application/services/franchisee.service";
import { FranchiseNetworkService } from "../application/services/franchise-network.service";
import { FranchiseNetworkReadFacade } from "../application/services/franchise-network-read.facade";
import { FranchiseListQueryDto } from "../application/dto/franchise-list-query.dto";
import { SetFranchiseTermsDto } from "../application/dto/set-franchise-terms.dto";
import { ApproveFranchiseDto } from "../application/dto/approve-franchise.dto";
import { RejectFranchiseDto } from "../application/dto/reject-franchise.dto";
import { ResendCredentialsDto } from "../application/dto/resend-credentials.dto";
import { UpdateFranchiseDetailsDto } from "../application/dto/update-franchise-details.dto";
import { UpdateFranchiseeDetailsDto } from "@partner-identity/application/dto/update-franchisee-details.dto";
import { CheckFranchiseeAvailabilityDto } from "@partner-identity/application/dto/check-franchisee-availability.dto";

@Controller("admin/franchise")
@UseGuards(AdminJwtGuard)
export class FranchiseNetworkAdminAuthController {
  constructor(
    private readonly franchiseNetwork: FranchiseNetworkService,
    private readonly franchiseReads: FranchiseNetworkReadFacade,
    private readonly franchisees: FranchiseeService,
  ) {}

  @Get("applications")
  listApplications(
    @Query() query: ListQueryDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.franchiseReads.listApplicationsForAdmin(query, admin);
  }

  @Get("all")
  listAll(
    @Query() query: FranchiseListQueryDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.franchiseReads.listAllForAdmin(query, admin);
  }

  /**
   * Full filtered export of the admin franchise table (page/limit ignored).
   * Takes @Res() to bypass the global ResponseInterceptor so the body is raw
   * CSV, not `{success, data, requestId}`. Declared before `:id` so the
   * static segment wins.
   */
  @Get("all/export")
  async exportAll(
    @Query() query: FranchiseListQueryDto,
    @CurrentUser() admin: AdminJwtPayload,
    @Res() res: Response,
  ): Promise<void> {
    const csv = await this.franchiseReads.exportAllForAdminCsv(query, admin);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="franchises-export-${stamp}.csv"`,
    );
    // BOM so Excel decodes the body as UTF-8.
    res.send(`\uFEFF${csv}`);
  }

  @Get("by-franchisee")
  listFranchiseTable(
    @Query() query: ListQueryDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.franchiseReads.listFranchiseesWithFranchises(query, admin);
  }

  /**
   * Eager-uniqueness probe for the franchise-setup wizard's franchisee
   * email/phone fields. Declared before `:id` so the static segment wins.
   */
  @Get("franchisee/check-availability")
  checkFranchiseeAvailability(@Query() query: CheckFranchiseeAvailabilityDto) {
    return this.franchisees.checkAvailability(
      query.field,
      query.value,
      query.excludeId,
    );
  }

  @Get(":id")
  getApplication(
    @Param("id") id: string,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.franchiseReads.getApplicationDetailForAdmin(id, admin);
  }

  @Post(":id/set-terms")
  @UseGuards(SuperAdminGuard)
  setTerms(
    @Param("id") id: string,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: SetFranchiseTermsDto,
  ) {
    return this.franchiseNetwork.setPayrollTerms(id, dto, admin.sub, admin);
  }

  @Post(":id/approve")
  @UseGuards(SuperAdminGuard)
  approve(
    @Param("id") id: string,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: ApproveFranchiseDto,
  ) {
    return this.franchiseNetwork.approveFranchise(
      id,
      admin.sub,
      dto.password,
      dto.programId,
      admin,
    );
  }

  @Post(":id/reject")
  @UseGuards(SuperAdminGuard)
  reject(
    @Param("id") id: string,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: RejectFranchiseDto,
  ) {
    return this.franchiseNetwork.rejectFranchise(id, admin.sub, dto.reason, admin);
  }

  /**
   * Edit a franchisee's identity/contact details. Class-level AdminJwtGuard;
   * staff-admin scoping (assigned to one of their franchises) is enforced
   * inside the service.
   */
  @Patch("franchisee/:franchiseeId")
  updateFranchiseeDetails(
    @Param("franchiseeId", ParseIntPipe) franchiseeId: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: UpdateFranchiseeDetailsDto,
  ) {
    return this.franchisees.adminUpdateDetails(franchiseeId, dto, admin);
  }

  /** No @Body(): the request carries only the file field, so the global
   *  forbidNonWhitelisted pipe has nothing to reject. Staff-admin scoping
   *  (assigned to one of their franchises) is enforced inside the service. */
  @Post("franchisee/:franchiseeId/photo")
  @UseInterceptors(FileInterceptor("photo", PHOTO_UPLOAD_LIMITS))
  replaceFranchiseePhoto(
    @Param("franchiseeId", ParseIntPipe) franchiseeId: number,
    @CurrentUser() admin: AdminJwtPayload,
    @UploadedFile() file?: UploadedPhoto,
  ) {
    return this.franchisees.replacePhotoForAdmin(franchiseeId, file ?? {}, admin);
  }

  @Delete("franchisee/:franchiseeId/photo")
  removeFranchiseePhoto(
    @Param("franchiseeId", ParseIntPipe) franchiseeId: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.franchisees.removePhotoForAdmin(franchiseeId, admin);
  }

  /** Irreversible hard delete — superadmin only, like every aggregate delete. */
  @Delete(":id")
  @UseGuards(SuperAdminGuard)
  remove(@Param("id") id: string) {
    return this.franchiseNetwork.deleteFranchise(id);
  }

  /**
   * Edit a franchise's descriptive details. Class-level AdminJwtGuard;
   * staff-admin franchise scoping is enforced inside the service.
   */
  @Patch(":id")
  updateDetails(
    @Param("id") id: string,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: UpdateFranchiseDetailsDto,
  ) {
    return this.franchiseNetwork.updateFranchiseDetails(id, dto, admin);
  }

  /**
   * Manual recovery valve: set + re-email the franchise owner's portal
   * credentials (F5) with the admin-typed password. Class-level AdminJwtGuard;
   * staff-admin franchise scoping is enforced inside the service.
   */
  @Post(":id/resend-credentials")
  resendCredentials(
    @Param("id") id: string,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: ResendCredentialsDto,
  ) {
    return this.franchisees.adminResendCredentials(id, dto.password, admin);
  }
}
