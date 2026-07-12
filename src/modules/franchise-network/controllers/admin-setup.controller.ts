import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { AdminSetupService } from "../application/services/admin-setup.service";
import { SetupExistingFranchiseDto } from "../application/dto/setup-existing-franchise.dto";
import { SetupExistingCIDto } from "../application/dto/setup-existing-ci.dto";

@Controller("admin/franchise-setup")
@UseGuards(AdminJwtGuard)
export class AdminFranchiseSetupController {
  constructor(private readonly service: AdminSetupService) {}

  /** Lightweight list for dropdown: { id, name, email }[] */
  @Get("franchisees")
  listFranchisees() {
    return this.service.listFranchisees();
  }

  @Post("existing")
  setupExisting(
    @Body() dto: SetupExistingFranchiseDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.service.setupExistingFranchise(dto, admin.sub);
  }
}

@Controller("admin/ci-setup")
@UseGuards(AdminJwtGuard)
export class AdminCISetupController {
  constructor(private readonly service: AdminSetupService) {}

  @Post("existing")
  setupExisting(
    @Body() dto: SetupExistingCIDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.service.setupExistingCI(dto, admin);
  }
}
