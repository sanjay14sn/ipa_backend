import { Module } from "@nestjs/common";
import { FranchiseeRepository } from "./infrastructure/repositories/franchisee.repository";
import { PartnerIdentityReadFacade } from "./application/services/partner-identity-read.facade";
import { FranchiseeProvisioningAdapter } from "./infrastructure/adapters/franchisee-provisioning.adapter";
import { FranchiseeSignatureService } from "./application/services/franchisee-signature.service";
import { SignatureSanitizerService } from "./application/services/signature-sanitizer.service";
import {
  FRANCHISEE_PROVISIONING,
  FRANCHISEE_SIGNATURE,
  SIGNATURE_SANITIZER,
} from "./index-contracts";

/**
 * Partner-identity's dependency-free port surface. A LEAF: `imports: []`.
 *
 * Mostly reads, plus one narrow write (franchisee provisioning, behind
 * FRANCHISEE_PROVISIONING) — see index-contracts.ts for why it belongs here.
 *
 * PartnerIdentityReadFacade was already repository-only, so it needs no adapter —
 * it just needed a module that does not drag the rest of partner-identity along.
 * FranchiseeRepository is exported too because contracting, franchise-network and
 * students all read franchisee rows directly.
 *
 * See franchise-network-read.module.ts for why `imports: []` is the mechanism.
 */
@Module({
  imports: [],
  providers: [
    FranchiseeRepository,
    PartnerIdentityReadFacade,
    FranchiseeProvisioningAdapter,
    {
      provide: FRANCHISEE_PROVISIONING,
      useExisting: FranchiseeProvisioningAdapter,
    },
    // Repository-only / dependency-free, so both satisfy the leaf constraint.
    FranchiseeSignatureService,
    { provide: FRANCHISEE_SIGNATURE, useExisting: FranchiseeSignatureService },
    SignatureSanitizerService,
    { provide: SIGNATURE_SANITIZER, useExisting: SignatureSanitizerService },
  ],
  exports: [
    FranchiseeRepository,
    PartnerIdentityReadFacade,
    FRANCHISEE_PROVISIONING,
    FRANCHISEE_SIGNATURE,
    SIGNATURE_SANITIZER,
  ],
})
export class PartnerIdentityReadModule {}
