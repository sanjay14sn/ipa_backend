import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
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
import { FranchiseeService } from "@partner-identity/application/services/franchisee.service";
import { FranchiseNetworkService } from "../application/services/franchise-network.service";
import { FranchiseNetworkReadFacade } from "../application/services/franchise-network-read.facade";
import { SetFranchiseTermsDto } from "../application/dto/set-franchise-terms.dto";
import { ApproveFranchiseDto } from "../application/dto/approve-franchise.dto";
import { RejectFranchiseDto } from "../application/dto/reject-franchise.dto";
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
}
