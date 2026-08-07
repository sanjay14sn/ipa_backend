import { Module } from "@nestjs/common";
import { FranchiseRepository } from "./infrastructure/repositories/franchise.repository";
import { AdminRepository } from "@platform-admin/infrastructure/repositories/admin.repository";
import { ProgramRequestRepository } from "./infrastructure/repositories/program-request.repository";
import { FranchiseReadAdapter } from "./infrastructure/adapters/franchise-read.adapter";
import { FRANCHISE_READER } from "./index-contracts";

/**
 * Read-only surface of the franchise-network context.
 *
 * `imports: []` is the entire point. Nest providers flow downward from imports,
 * so a reader token still has to be PROVIDED by a module the consumer imports —
 * and if that module is the full FranchiseNetworkModule, the cycle it was meant
 * to break comes straight back. A module that imports nothing is a leaf in the
 * Nest graph and is therefore safe to import from ANY direction, including from
 * contexts franchise-network itself depends on.
 *
 * This is possible because FranchiseRepository's constructor needs only the
 * global SEQUELIZE token (DatabaseModule is @Global), so the repository can be
 * provided here without dragging its owning module along.
 *
 * The codebase had already discovered this by accident — franchise-network.module.ts
 * re-provided OrderRepository with the comment "provided directly (ctor only
 * needs the global SEQUELIZE token) to avoid an order-management module cycle".
 * This formalises that hack and replaces the three ad-hoc copies of it.
 *
 * The duplicate FranchiseRepository instance in this injector is behaviour-neutral:
 * repositories here are stateless wrappers over the shared Sequelize instance.
 */
@Module({
  imports: [],
  providers: [
    FranchiseRepository,
    AdminRepository,
    ProgramRequestRepository,
    FranchiseReadAdapter,
    { provide: FRANCHISE_READER, useExisting: FranchiseReadAdapter },
  ],
  exports: [FRANCHISE_READER],
})
export class FranchiseNetworkReadModule {}
