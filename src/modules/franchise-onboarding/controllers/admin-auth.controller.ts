import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { SuperAdminGuard } from "@infra/auth/super-admin.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { FranchiseNetworkService } from "../../franchise-network/application/services/franchise-network.service";
import { FranchiseNetworkReadFacade } from "../../franchise-network/application/services/franchise-network-read.facade";
import { FranchiseeService } from "../../partner-identity/application/services/franchisee.service";
import { SetFranchiseTermsDto } from "../../franchise-network/application/dto/set-franchise-terms.dto";
import { ApproveFranchiseDto } from "../application/dto/approve-franchise.dto";
import { RejectFranchiseDto } from "../application/dto/reject-franchise.dto";
import { FranchiseOnboardingService } from "../application/services/franchise-onboarding.service";

@Controller("admin/franchise")
@UseGuards(AdminJwtGuard)
export class FranchiseOnboardingAdminAuthController {
  constructor(
    private readonly franchiseNetwork: FranchiseNetworkService,
    private readonly franchiseReads: FranchiseNetworkReadFacade,
    private readonly onboarding: FranchiseOnboardingService,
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
  listAll(@Query() query: ListQueryDto, @CurrentUser() admin: AdminJwtPayload) {
    return this.franchiseReads.listAllForAdmin(query, admin);
  }

  @Get("by-franchisee")
  listFranchiseTable(
    @Query() query: ListQueryDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.franchiseReads.listFranchiseesWithFranchises(query, admin);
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
    return this.onboarding.rejectFranchise(id, admin.sub, dto.reason, admin);
  }

  @Post(":id/suspend")
  @UseGuards(SuperAdminGuard)
  suspend(@Param("id") id: string, @CurrentUser() admin: AdminJwtPayload) {
    return this.franchiseNetwork.suspendFranchise(id, admin.sub, admin);
  }

  /**
   * Manual recovery valve: regenerate + re-email the franchise owner's portal
   * credentials (F5). Class-level AdminJwtGuard; staff-admin franchise
   * scoping is enforced inside the service.
   */
  @Post(":id/resend-credentials")
  resendCredentials(
    @Param("id") id: string,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.franchisees.adminResendCredentials(id, admin);
  }

  @Patch(":id/assign-admin")
  @UseGuards(SuperAdminGuard)
  assignAdmin(
    @Param("id") id: string,
    @CurrentUser() admin: AdminJwtPayload,
    @Body("adminId") adminId: number,
  ) {
    return this.franchiseNetwork.assignFranchiseToAdmin(
      id,
      Number(adminId),
      admin.sub,
    );
  }
}
