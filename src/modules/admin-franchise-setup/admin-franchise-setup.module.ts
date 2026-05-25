import { Module } from "@nestjs/common";
import { PlatformAdminModule } from "../platform-admin/platform-admin.module";
import { ProgramReadRepository } from "@franchise-network/infrastructure/repositories/program-read.repository";
import { AdminFranchiseSetupController } from "./api/controllers/admin-franchise-setup.controller";
import { AdminFranchiseSetupService } from "./application/services/admin-franchise-setup.service";
import { AdminFranchiseSetupRepository } from "./infrastructure/repositories/admin-franchise-setup.repository";

@Module({
  imports: [PlatformAdminModule],
  controllers: [AdminFranchiseSetupController],
  providers: [
    AdminFranchiseSetupService,
    AdminFranchiseSetupRepository,
    ProgramReadRepository,
  ],
})
export class AdminFranchiseSetupModule {}
