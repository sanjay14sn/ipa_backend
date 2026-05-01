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
import { ContractingFranchiseeCiAgreementController } from './controllers/franchisee-ci-agreement.controller';
import { ContractingCiAuthController } from './controllers/ci-auth.controller';
import { AgreementDetailViewService } from './application/services/agreement-detail-view.service';
import { AgreementScheduleBDataService } from './application/services/agreement-schedule-b-data.service';
import { AgreementScheduleBPdfService } from './application/services/agreement-schedule-b-pdf.service';
import { ContractingReadFacade } from './application/services/contracting-read.facade';
import { IssueCiAgreementListener } from './application/listeners/issue-ci-agreement.listener';

@Module({
  imports: [
    forwardRef(() => BillingModule),
    forwardRef(() => FranchiseNetworkModule),
    forwardRef(() => FranchiseOnboardingModule),
    forwardRef(() => OperationsModule),
    forwardRef(() => ReceivablesModule),
  ],
  controllers: [
    ContractingAdminAuthController,
    ContractingFranchiseeAuthController,
    ContractingFranchiseeCiAgreementController,
    ContractingCiAuthController,
  ],
  providers: [
    AgreementRepository,
    AgreementsEventEmitter,
    AgreementsService,
    AgreementDetailViewService,
    AgreementScheduleBDataService,
    AgreementScheduleBPdfService,
    ContractingReadFacade,
    IssueCiAgreementListener,
  ],
  exports: [
    AgreementsService,
    AgreementsEventEmitter,
    AgreementDetailViewService,
    AgreementScheduleBDataService,
    AgreementScheduleBPdfService,
    ContractingReadFacade,
  ],
})
export class ContractingModule {}
