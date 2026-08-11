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
  UseGuards,
} from "@nestjs/common";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { CIService } from "../application/services/ci.service";
import { CiFranchiseAdminService } from "../application/services/ci-franchise-admin.service";
import { ApproveCiApplicationDto } from "../application/dto/approve-ci-application.dto";
import { CheckCiEmailAvailabilityDto } from "../application/dto/check-ci-email-availability.dto";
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
    return this.ci.adminApprove(id, admin.sub, dto.tenure, admin, dto.trainingPlan);
  }

  @Patch(":id/reject")
  reject(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ci.adminReject(id, admin.sub, admin);
  }

  @Post(":id/resend-credentials-email")
  resendCredentialsEmail(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ci.adminResendCredentialsEmail(id, admin);
  }
}
