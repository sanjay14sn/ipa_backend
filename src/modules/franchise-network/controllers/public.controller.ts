import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { PublicFranchiseApplicationDto } from "../application/dto/public-franchise-application.dto";
import { FranchiseApplicationService } from "../application/services/franchise-application.service";

@Controller("franchisee")
export class FranchiseNetworkPublicController {
  constructor(private readonly applications: FranchiseApplicationService) {}

  /**
   * Public, unauthenticated application endpoint. Each accepted submission
   * creates rows, runs a bcrypt hash and sends an email, so it carries a much
   * tighter per-IP budget than the global default: 5 submissions per hour.
   */
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  @Post("apply")
  @HttpCode(HttpStatus.CREATED)
  submitPublicApplication(@Body() dto: PublicFranchiseApplicationDto) {
    return this.applications.submitPublicApplication(dto);
  }
}
