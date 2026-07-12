import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  UseGuards,
} from "@nestjs/common";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import { FranchiseeJwtGuard } from "@infra/auth/franchisee-jwt.guard";
import type { FranchiseeJwtPayload } from "@infra/auth/auth.types";
import { ReceivablePlanService } from "../application/services/receivable-plan.service";

/**
 * The one FE-consumed franchisee read (the standing/summary/payment-history
 * routes had no FE callers and died; standing survives as an internal facade
 * read for the portal gate).
 */
@Controller("receivables")
@UseGuards(FranchiseeJwtGuard)
export class ReceivablesFranchiseeAuthController {
  constructor(private readonly plans: ReceivablePlanService) {}

  @Get("agreement/:agreementId/plan")
  plan(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("agreementId", ParseIntPipe) agreementId: number,
  ) {
    return this.plans.getPlanForAgreement(agreementId, user.sub);
  }
}
