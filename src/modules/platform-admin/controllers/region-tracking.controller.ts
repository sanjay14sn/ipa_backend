import { Controller, Get, UseGuards } from "@nestjs/common";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { SuperAdminGuard } from "@infra/auth/super-admin.guard";
import { RegionTrackingQueryService } from "../application/services/region-tracking-query.service";

/** Super-admin-only region directory for the Operations region selector. */
@Controller("admin/regions")
@UseGuards(AdminJwtGuard)
export class RegionTrackingController {
  constructor(private readonly regions: RegionTrackingQueryService) {}

  @Get()
  @UseGuards(SuperAdminGuard)
  list() {
    return this.regions.listRegions();
  }
}
