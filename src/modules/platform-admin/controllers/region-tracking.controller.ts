import { Controller, Get, Param, ParseIntPipe, UseGuards } from "@nestjs/common";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { SuperAdminGuard } from "@infra/auth/super-admin.guard";
import { RegionTrackingQueryService } from "../application/services/region-tracking-query.service";

/** Super-admin-only, read-only region-wise tracking (orders + material movement). */
@Controller("admin/tracking")
@UseGuards(AdminJwtGuard)
export class RegionTrackingController {
  constructor(private readonly tracking: RegionTrackingQueryService) {}

  @Get("regions")
  @UseGuards(SuperAdminGuard)
  listRegions() {
    return this.tracking.getRegionSummaries();
  }

  @Get("regions/:adminId")
  @UseGuards(SuperAdminGuard)
  regionDetail(@Param("adminId", ParseIntPipe) adminId: number) {
    return this.tracking.getRegionDetail(adminId);
  }
}
