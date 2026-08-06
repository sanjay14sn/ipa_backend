import { Module } from "@nestjs/common";
import { FranchiseeRepository } from "./infrastructure/repositories/franchisee.repository";
import { PartnerIdentityReadFacade } from "./application/services/partner-identity-read.facade";

/**
 * Read-only surface of partner-identity. A LEAF: `imports: []`.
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
  providers: [FranchiseeRepository, PartnerIdentityReadFacade],
  exports: [FranchiseeRepository, PartnerIdentityReadFacade],
})
export class PartnerIdentityReadModule {}
