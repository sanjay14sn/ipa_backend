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

@Controller("receivables")
@UseGuards(FranchiseeJwtGuard)
export class ReceivablesFranchiseeAuthController {
  constructor(private readonly plans: ReceivablePlanService) {}

  @Get("standing")
  standing(@CurrentUser() user: FranchiseeJwtPayload) {
    return this.plans.getOperationalStandingForFranchise({
      franchiseId: user.franchiseId,
      franchiseeId: user.sub,
    });
  }

  @Get("agreement/:agreementId/summary")
  summary(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("agreementId", ParseIntPipe) agreementId: number,
  ) {
    return this.plans.getAgreementPaymentSummary(agreementId, user.sub);
  }

  @Get("agreement/:agreementId/plan")
  plan(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("agreementId", ParseIntPipe) agreementId: number,
  ) {
    return this.plans.getPlanForAgreement(agreementId, user.sub);
  }

  @Get("agreement/:agreementId/payment-history")
  history(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Param("agreementId", ParseIntPipe) agreementId: number,
  ) {
    return this.plans.getPaymentHistory(agreementId, user.sub);
  }
}
