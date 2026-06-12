import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { BillingReadFacade } from "../application/services/billing-read.facade";
import { BillingPaymentListQueryDto } from "../application/dto/billing-payment-list-query.dto";

@Controller("admin/billing")
@UseGuards(AdminJwtGuard)
export class BillingAdminAuthController {
  constructor(private readonly billing: BillingReadFacade) {}

  @Get("payment/summary")
  listPaymentSummaries(
    @Query() query: ListQueryDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.billing.listFranchisePaymentSummaries(query, admin);
  }

  @Get("payment")
  listPayments(
    @Query() query: BillingPaymentListQueryDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.billing.listAdminPayments(query, admin);
  }
}
