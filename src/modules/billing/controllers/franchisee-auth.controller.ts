import { Body, Controller, Post, UseGuards } from "@nestjs/common";
import { FranchiseeJwtGuard } from "@infra/auth/franchisee-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { FranchiseeJwtPayload } from "@infra/auth/auth.types";
import { PaymentPayerType, PaymentType } from "@shared/enums/domain.enums";
import { ErrorException } from "@shared/errors/error-exception";
import { AbandonPaymentDto } from "../application/dto/abandon-payment.dto";
import { InitiateAgreementPaymentDto } from "../application/dto/initiate-agreement-payment.dto";
import { InitiatePaymentDto } from "../application/dto/initiate-payment.dto";
import { InitiateReceivableItemPaymentDto } from "../application/dto/initiate-receivable-item-payment.dto";
import { VerifyPaymentDto } from "../application/dto/verify-payment.dto";
import { PaymentService } from "../application/services/payment.service";

@Controller("billing")
@UseGuards(FranchiseeJwtGuard)
export class BillingFranchiseeAuthController {
  constructor(private readonly payments: PaymentService) {}

  @Post("payment/initiate")
  initiate(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: InitiatePaymentDto,
  ) {
    // C1a: this is the last endpoint that still takes a client-supplied
    // `amount`, so it is restricted to its one live caller — the material-order
    // flow. Every other payment type has a derived endpoint that prices
    // server-side (`initiate-agreement`, `initiate-receivable-item`, and the
    // CI portal's training-fee route). Until 1.2 makes the server price the
    // basket, keeping the blast radius to a single type is the containment.
    if (dto.type !== PaymentType.ORDER_PAYMENT) {
      throw new ErrorException(
        "FORBIDDEN",
        "This endpoint accepts order payments only",
      );
    }
    return this.payments.initiatePayment({
      payerType: PaymentPayerType.FRANCHISEE,
      franchiseeId: user.sub,
      franchiseId: user.franchiseId,
      type: dto.type,
      amount: dto.amount,
      // Always null: the order is created after Razorpay verify, so there is
      // nothing to point at here. Accepting one let a payer target another
      // franchise's order (see InitiatePaymentDto).
      orderId: null,
      // For ORDER_PAYMENT the order doesn't exist yet (it's created after
      // Razorpay verify), so the client sends the GST portion from
      // `previewUnified`. Agreement / receivable-item flows derive this
      // server-side; this endpoint takes the client value as-is.
      goodsGstAmount: dto.goodsGstAmount ?? null,
      // Carries the basket for server-side orphan recovery. Any settlement
      // keys in here are now ignored by `buildPaymentCapturedEvent`.
      acquirerData: dto.acquirerData ?? null,
    });
  }

  @Post("payment/initiate-agreement")
  initiateAgreement(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: InitiateAgreementPaymentDto,
  ) {
    return this.payments.initiateAgreementPayment({
      franchiseeId: user.sub,
      agreementId: dto.agreementId,
    });
  }

  @Post("payment/initiate-receivable-item")
  initiateReceivableItem(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: InitiateReceivableItemPaymentDto,
  ) {
    return this.payments.initiateReceivableItemPayment({
      franchiseeId: user.sub,
      agreementId: dto.agreementId,
    });
  }

  @Post("payment/verify")
  verify(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: VerifyPaymentDto,
  ) {
    return this.payments.verifyOrderPayment({
      ...dto,
      franchiseeId: user.sub,
    });
  }

  @Post("payment/abandon")
  abandon(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: AbandonPaymentDto,
  ) {
    return this.payments.reportPaymentAbandoned({
      franchiseeId: user.sub,
      paymentId: dto.paymentId,
      razorpayOrderId: dto.razorpayOrderId,
      note: dto.note,
    });
  }
}
