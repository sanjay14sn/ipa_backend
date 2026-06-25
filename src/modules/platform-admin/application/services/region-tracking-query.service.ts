import { Injectable } from "@nestjs/common";
import { AdminRepository } from "../../infrastructure/repositories/admin.repository";

const CENTRAL_LOCATION_ID = 1;

export type RegionOption = {
  adminId: number;
  adminName: string;
  /** null = the central / HQ region (super admin, unstaffed states). */
  state: string | null;
  isCentral: boolean;
  warehouseLocationId: number;
};

/**
 * Lightweight directory of regions — active staff admins plus the central/HQ
 * super admin — used to populate the super-admin region selector on the
 * Operations page.
 */
@Injectable()
export class RegionTrackingQueryService {
  constructor(private readonly admins: AdminRepository) {}

  async listRegions(): Promise<RegionOption[]> {
    const [staff, superAdmin] = await Promise.all([
      this.admins.findActiveStaff(),
      this.admins.findActiveSuperAdmin(),
    ]);
    const regions: RegionOption[] = [];
    if (superAdmin) {
      regions.push({
        adminId: superAdmin.id,
        adminName: superAdmin.name,
        state: null,
        isCentral: true,
        warehouseLocationId:
          superAdmin.warehouseLocationId ?? CENTRAL_LOCATION_ID,
      });
    }
    for (const a of staff) {
      regions.push({
        adminId: a.id,
        adminName: a.name,
        state: a.state ?? null,
        isCentral: false,
        warehouseLocationId: a.warehouseLocationId ?? CENTRAL_LOCATION_ID,
      });
    }
    return regions;
  }
}
