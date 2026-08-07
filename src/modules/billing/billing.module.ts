import { Module, forwardRef } from "@nestjs/common";
import { ContractingReadModule } from "@contracting/contracting-read.module";
import { FranchiseNetworkReadModule } from "@franchise-network/franchise-network-read.module";
import { ContractingModule } from "../contracting/contracting.module";
import { ReceivablesReadModule } from "@receivables/receivables-read.module";
import { BillingCommandFacade } from "./application/facades/billing-command.facade";
import { BillingReadFacade } from "./application/services/billing-read.facade";
import { BillingAdminAuthController } from "./controllers/admin-auth.controller";
import { BillingFranchiseeAuthController } from "./controllers/franchisee-auth.controller";
import { BillingCiAuthController } from "./controllers/ci-auth.controller";
import { BillingWebhookController } from "./controllers/webhook.controller";
import { FranchiseePaymentRepository } from "./infrastructure/repositories/franchisee-payment.repository";
import { RazorpayGateway } from "./infrastructure/gateways/razorpay.gateway";
import { BillingEventEmitter } from "./events/billing.emitter";
import { PaymentService } from "./application/services/payment.service";
import { PaymentReconcilerService } from "./application/services/payment-reconciler.service";

@Module({
  imports: [
    /** Leaf: CONTRACTING_READER, no module edge. */
    ContractingReadModule,
    /** Leaf: FRANCHISE_READER, no module edge. */
    FranchiseNetworkReadModule,
    /** Leaf: RECEIVABLES_READER, no module edge. Receivables commands billing
     * back for manual payment recording, so this must not be a mutual import. */
    ReceivablesReadModule,
  ],
  controllers: [
    BillingAdminAuthController,
    BillingFranchiseeAuthController,
    BillingCiAuthController,
    BillingWebhookController,
  ],
  providers: [
    BillingCommandFacade,
    BillingReadFacade,
    FranchiseePaymentRepository,
    RazorpayGateway,
    BillingEventEmitter,
    PaymentService,
    PaymentReconcilerService,
  ],
  exports: [
    BillingCommandFacade,
    BillingReadFacade,
    FranchiseePaymentRepository,
    BillingEventEmitter,
    PaymentService,
  ],
})
export class BillingModule {}
