import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { AdminOrFranchiseeJwtGuard } from "@infra/auth/admin-or-franchisee-jwt.guard";
import { FranchiseNetworkReadFacade } from "../application/services/franchise-network-read.facade";
import { CheckFranchiseNameDto } from "../application/dto/check-franchise-name.dto";

@Controller("franchise")
@UseGuards(AdminOrFranchiseeJwtGuard)
export class FranchiseNetworkBothAuthController {
  constructor(private readonly franchiseReads: FranchiseNetworkReadFacade) {}

  /**
   * Eager-uniqueness probe for franchise names (admin setup wizard +
   * franchisee request-franchise modal). Authenticated only — a public
   * variant would reintroduce the enumeration oracle removed by audit F16.
   */
  @Get("check-availability")
  checkNameAvailability(@Query() query: CheckFranchiseNameDto) {
    return this.franchiseReads.checkNameAvailability(query.name, {
      excludeId: query.excludeId,
      anyStatus: query.anyStatus,
    });
  }
}
