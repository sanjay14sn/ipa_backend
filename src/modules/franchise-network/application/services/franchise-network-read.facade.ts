import { Injectable } from "@nestjs/common";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { FranchiseRepository } from "../../infrastructure/repositories/franchise.repository";
import { AdminRepository } from "@platform-admin/infrastructure/repositories/admin.repository";
import { FranchiseNetworkService } from "./franchise-network.service";

@Injectable()
export class FranchiseNetworkReadFacade {
  constructor(
    private readonly franchises: FranchiseRepository,
    private readonly franchiseNetwork: FranchiseNetworkService,
    private readonly admins: AdminRepository,
  ) {}

  findById(franchiseId: string) {
    return this.franchises.findById(franchiseId);
  }

  /**
   * Eager-uniqueness probe for franchise names. Default matches the DB
   * partial index (rejected franchises release their name); `anyStatus`
   * matches the admin back-fill wizard's stricter pre-check. Advisory only —
   * the write paths re-check inside their transactions.
   */
  async checkNameAvailability(
    name: string,
    opts: { excludeId?: string; anyStatus?: boolean } = {},
  ): Promise<{ available: boolean }> {
    const trimmed = name.trim();
    const existing = opts.anyStatus
      ? await this.franchises.findByName(trimmed)
      : await this.franchises.findByNameExcludingRejected(trimmed);
    return {
      available:
        !existing ||
        (opts.excludeId != null && existing.id === opts.excludeId),
    };
  }

  /**
   * The warehouse (inventory_locations id) that fulfills a franchise's orders:
   * the franchise's assigned regional admin's warehouse, falling back to
   * central (1) when the franchise is unassigned or owned by the super admin.
   */
  async resolveWarehouseLocationIdForFranchise(
    franchiseId: string,
  ): Promise<number> {
    const franchise = await this.franchises.findById(franchiseId);
    const assignedAdminId = franchise?.assignedAdminId ?? null;
    if (assignedAdminId == null) return 1;
    const admin = await this.admins.findById(assignedAdminId);
    return admin?.warehouseLocationId ?? 1;
  }

  async listVisibleFranchiseIdsForAdmin(
    admin?: AdminJwtPayload,
  ): Promise<string[] | null> {
    if (!admin || admin.adminRole === "super") return null;
    const page = await this.franchises.findAllPaginated(
      { page: 1, limit: 10_000 },
      { assignedAdminId: admin.sub },
    );
    return page.rows.map((row) => row.id);
  }

  /**
   * Franchises this admin OPERATIONALLY owns (`assignedAdminId === admin.sub`),
   * for EVERYONE including the super admin (whose region is the unstaffed states
   * that fall back to it). Returns `null` only when there is no admin (system
   * context). Unlike `listVisibleFranchiseIdsForAdmin`, the super admin is NOT
   * unrestricted here — use this for order/shipping/payment operations scoping.
   */
  async listOperationalFranchiseIdsForAdmin(
    admin?: AdminJwtPayload,
    regionAdminId?: number,
  ): Promise<string[] | null> {
    if (!admin) return null;
    // A super admin may VIEW another region via regionAdminId (read-only).
    // Ignored for staff, who are always scoped to their own assigned franchises.
    const targetAdminId =
      admin.adminRole === "super" && regionAdminId != null
        ? regionAdminId
        : admin.sub;
    const page = await this.franchises.findAllPaginated(
      { page: 1, limit: 10_000 },
      { assignedAdminId: targetAdminId },
    );
    return page.rows.map((row) => row.id);
  }

  franchiseContextForFranchisee(franchiseId: string, franchiseeId: number) {
    return this.franchiseNetwork.franchiseContextForFranchisee(
      franchiseId,
      franchiseeId,
    );
  }

  /**
   * Switcher feed for the franchisee portal: every franchise the franchisee
   * owns (any review status — Pending rows render disabled in the switcher),
   * slimmed to id/name/status. Rides the /franchisee/auth/me response so the
   * list survives page reloads without a dedicated fetch.
   */
  listFranchisesForFranchisee(franchiseeId: number) {
    return this.franchises.findAllForFranchiseeAsStatusSummary(franchiseeId);
  }

  listApplicationsForAdmin(
    ...args: Parameters<FranchiseNetworkService["listApplicationsForAdmin"]>
  ) {
    return this.franchiseNetwork.listApplicationsForAdmin(...args);
  }

  listAllForAdmin(
    ...args: Parameters<FranchiseNetworkService["listAllForAdmin"]>
  ) {
    return this.franchiseNetwork.listAllForAdmin(...args);
  }

  exportAllForAdminCsv(
    ...args: Parameters<FranchiseNetworkService["exportAllForAdminCsv"]>
  ) {
    return this.franchiseNetwork.exportAllForAdminCsv(...args);
  }

  listFranchiseesWithFranchises(
    ...args: Parameters<
      FranchiseNetworkService["listFranchiseesWithFranchises"]
    >
  ) {
    return this.franchiseNetwork.listFranchiseesWithFranchises(...args);
  }

  getApplicationDetailForAdmin(
    ...args: Parameters<FranchiseNetworkService["getApplicationDetailForAdmin"]>
  ) {
    return this.franchiseNetwork.getApplicationDetailForAdmin(...args);
  }

  countOperationalFranchises(admin?: AdminJwtPayload) {
    return this.franchiseNetwork.countOperationalFranchises(admin);
  }
}
