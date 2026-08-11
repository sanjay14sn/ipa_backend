import { Module } from "@nestjs/common";
import { AdminRepository } from "./infrastructure/repositories/admin.repository";
import { ADMIN_DISPLAY_READER } from "./index-contracts";

/**
 * Platform-admin's dependency-free port surface. A LEAF: `imports: []`.
 *
 * Serves ADMIN_DISPLAY_READER — admin id → display name — which
 * inventory-management uses to label manual adjustments in the stock-movement
 * ledger. AdminRepository's constructor needs only the global SEQUELIZE
 * token, so the repository can be provided here without dragging its owning
 * module along (franchise-network-read.module.ts already re-provides it the
 * same way).
 */
@Module({
  imports: [],
  providers: [
    AdminRepository,
    { provide: ADMIN_DISPLAY_READER, useExisting: AdminRepository },
  ],
  exports: [ADMIN_DISPLAY_READER],
})
export class PlatformAdminReadModule {}
