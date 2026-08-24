import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { BillingReadFacade } from "../application/services/billing-read.facade";
import { PaymentService } from "../application/services/payment.service";
import { RecordAgreementFeePaymentDto } from "../application/dto/record-agreement-fee-payment.dto";

@Controller("admin/billing")
@UseGuards(AdminJwtGuard)
export class BillingAdminAuthController {
  constructor(
    private readonly billing: BillingReadFacade,
    private readonly payments: PaymentService,
  ) {}

  @Get("payment/summary")
  listPaymentSummaries(
    @Query() query: ListQueryDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.billing.listFranchisePaymentSummaries(query, admin);
  }

  @Get("payment")
  listPayments(
    @Query() query: ListQueryDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.billing.listAdminPayments(query, admin);
  }

  /** Offline lump-sum fee collection — activates the agreement like a capture. */
  @Post("agreement/:agreementId/record-fee-payment")
  recordAgreementFeePayment(
    @Param("agreementId", ParseIntPipe) agreementId: number,
    @Body() dto: RecordAgreementFeePaymentDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.payments.recordManualAgreementFeePayment({
      agreementId,
      paidAt: new Date(dto.paidAt),
      mode: dto.mode,
      reference: dto.reference ?? null,
      adminId: admin.sub,
    });
  }
}
