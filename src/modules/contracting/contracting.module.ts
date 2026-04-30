import { Module, forwardRef } from '@nestjs/common';
import { AgreementRepository } from './infrastructure/repositories/agreement.repository';
import { AgreementsService } from './application/services/agreements.service';
import { AgreementsEventEmitter } from './events/agreements.emitter';
import { BillingModule } from '../billing/billing.module';
import { FranchiseNetworkModule } from '../franchise-network/franchise-network.module';
import { FranchiseOnboardingModule } from '../franchise-onboarding/franchise-onboarding.module';
import { OperationsModule } from '../operations/operations.module';
import { ReceivablesModule } from '../receivables/receivables.module';
import { ContractingAdminAuthController } from './controllers/admin-auth.controller';
import { ContractingFranchiseeAuthController } from './controllers/franchisee-auth.controller';
import { AgreementDetailViewService } from './application/services/agreement-detail-view.service';
import { AgreementScheduleBDataService } from './application/services/agreement-schedule-b-data.service';
import { AgreementScheduleBPdfService } from './application/services/agreement-schedule-b-pdf.service';

@Module({
  imports: [
    forwardRef(() => BillingModule),
    forwardRef(() => FranchiseNetworkModule),
    forwardRef(() => FranchiseOnboardingModule),
    OperationsModule,
    forwardRef(() => ReceivablesModule),
  ],
  controllers: [
    ContractingAdminAuthController,
    ContractingFranchiseeAuthController,
  ],
  providers: [
    AgreementRepository,
    AgreementsEventEmitter,
    AgreementsService,
    AgreementDetailViewService,
    AgreementScheduleBDataService,
    AgreementScheduleBPdfService,
  ],
  exports: [
    AgreementsService,
    AgreementsEventEmitter,
    AgreementDetailViewService,
    AgreementScheduleBDataService,
    AgreementScheduleBPdfService,
  ],
})
export class ContractingModule {}
