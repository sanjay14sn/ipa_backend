import { Module, forwardRef } from '@nestjs/common';
import { FranchiseRepository } from './infrastructure/repositories/franchise.repository';
import { ProgramRequestRepository } from './infrastructure/repositories/program-request.repository';
import { AdminRepository } from '../platform-admin/infrastructure/repositories/admin.repository';
import { ProgramReadRepository } from './infrastructure/repositories/program-read.repository';
import { FranchiseNetworkService } from './application/services/franchise-network.service';
import { FranchiseNetworkReadFacade } from './application/services/franchise-network-read.facade';
import { ProgramRequestService } from './application/services/program-request.service';
import { FranchiseNetworkEventEmitter } from './events/franchise-network.emitter';
import { ProgramRequestEventEmitter } from './events/program-request.emitter';
import { FranchisePaymentListener } from './application/listeners/franchise-payment.listener';
import { AgreementSignedListener } from './application/listeners/agreement-signed.listener';
import { ContractingModule } from '../contracting/contracting.module';
import { PartnerIdentityModule } from '../partner-identity/partner-identity.module';
import { ReceivablesModule } from '../receivables/receivables.module';
import { FranchiseNetworkFranchiseeAuthController } from './controllers/franchisee-auth.controller';
import { ProgramRequestFranchiseeController } from './controllers/program-request-franchisee.controller';
import { ProgramRequestAdminController } from './controllers/program-request-admin.controller';

@Module({
  imports: [
    forwardRef(() => ContractingModule),
    forwardRef(() => PartnerIdentityModule),
    forwardRef(() => ReceivablesModule),
  ],
  controllers: [
    FranchiseNetworkFranchiseeAuthController,
    ProgramRequestFranchiseeController,
    ProgramRequestAdminController,
  ],
  providers: [
    FranchiseRepository,
    ProgramRequestRepository,
    AdminRepository,
    ProgramReadRepository,
    FranchiseNetworkEventEmitter,
    ProgramRequestEventEmitter,
    FranchisePaymentListener,
    AgreementSignedListener,
    FranchiseNetworkService,
    FranchiseNetworkReadFacade,
    ProgramRequestService,
  ],
  exports: [
    FranchiseNetworkService,
    FranchiseNetworkReadFacade,
    FranchiseRepository,
    ProgramRequestService,
  ],
})
export class FranchiseNetworkModule {}
