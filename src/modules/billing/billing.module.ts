import { Module, forwardRef } from '@nestjs/common';
import { ContractingModule } from '../contracting/contracting.module';
import { FranchiseNetworkModule } from '../franchise-network/franchise-network.module';
import { ReceivablesModule } from '../receivables/receivables.module';
import { BillingCommandFacade } from './application/facades/billing-command.facade';
import { BillingReadFacade } from './application/services/billing-read.facade';
import { BillingAdminAuthController } from './controllers/admin-auth.controller';
import { BillingFranchiseeAuthController } from './controllers/franchisee-auth.controller';
import { BillingCiAuthController } from './controllers/ci-auth.controller';
import { FranchiseePaymentRepository } from './infrastructure/repositories/franchisee-payment.repository';
import { RazorpayGateway } from './infrastructure/gateways/razorpay.gateway';
import { BillingEventEmitter } from './events/billing.emitter';
import { PaymentService } from './application/services/payment.service';

@Module({
  imports: [
    forwardRef(() => ContractingModule),
    forwardRef(() => FranchiseNetworkModule),
    forwardRef(() => ReceivablesModule),
  ],
  controllers: [
    BillingAdminAuthController,
    BillingFranchiseeAuthController,
    BillingCiAuthController,
  ],
  providers: [
    BillingCommandFacade,
    BillingReadFacade,
    FranchiseePaymentRepository,
    RazorpayGateway,
    BillingEventEmitter,
    PaymentService,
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

