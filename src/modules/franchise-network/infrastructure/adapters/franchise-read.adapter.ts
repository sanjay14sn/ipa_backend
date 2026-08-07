import { Injectable } from "@nestjs/common";
import { FranchiseRepository } from "../repositories/franchise.repository";
import { AdminRepository } from "@platform-admin/infrastructure/repositories/admin.repository";
import { ProgramRequestRepository } from "../repositories/program-request.repository";
import type {
  AdminScope,
  PendingProgramRequestView,
  FranchiseListQuery,
  FranchiseReader,
  FranchiseView,
  PaginatedFranchises,
} from "../../index-contracts";

/**
 * The FRANCHISE_READER implementation.
 *
 * Depends on the repository ONLY — never on a franchise-network application
 * service. That constraint is what keeps FranchiseNetworkReadModule a leaf
 * (`imports: []`), and it is why the existing FranchiseNetworkReadFacade could
 * not simply be bound to the token: that facade injects FranchiseNetworkService
 * and AdminRepository, so exporting it would drag the whole module graph back in
 * and the cycle would reappear behind a token.
 *
 * Returns the Sequelize models directly. They structurally satisfy FranchiseView,
 * so there is no mapping layer to keep in sync — but callers are typed against
 * the narrow view and cannot reach associations or write methods through it.
 */
@Injectable()
export class FranchiseReadAdapter implements FranchiseReader {
  constructor(
    private readonly franchises: FranchiseRepository,
    // Warehouse resolution walks franchise -> assigned admin. AdminRepository is
    // itself repository-only, so the read module stays a leaf.
    private readonly admins: AdminRepository,
    private readonly programRequests: ProgramRequestRepository,
  ) {}

  findById(id: string): Promise<FranchiseView | null> {
    return this.franchises.findById(id);
  }

  findByIds(ids: string[]): Promise<FranchiseView[]> {
    return this.franchises.findByIds(ids);
  }

  findByIdAndAdmin(id: string, adminId: number): Promise<FranchiseView | null> {
    return this.franchises.findByIdAndAdmin(id, adminId);
  }

  findByIdAndFranchisee(
    id: string,
    franchiseeId: number,
  ): Promise<FranchiseView | null> {
    return this.franchises.findByIdAndFranchisee(id, franchiseeId);
  }

  findFirstApprovedForFranchisee(
    franchiseeId: number,
  ): Promise<FranchiseView | null> {
    return this.franchises.findFirstApprovedForFranchisee(franchiseeId);
  }

  findAllForFranchisee(franchiseeId: number): Promise<FranchiseView[]> {
    return this.franchises.findAllForFranchisee(franchiseeId);
  }

  findByAssignedAdmin(adminId: number): Promise<FranchiseView[]> {
    return this.franchises.findByAssignedAdmin(adminId);
  }

  findAllPaginated(query: FranchiseListQuery): Promise<PaginatedFranchises> {
    return this.franchises.findAllPaginated(query as never);
  }

  async listPendingProgramRequestsForFranchise(
    franchiseId: string,
  ): Promise<PendingProgramRequestView[]> {
    const rows =
      await this.programRequests.findPendingWithoutAgreementByFranchise(
        franchiseId,
      );
    return rows.map((row) => ({
      id: row.id,
      franchiseId: row.franchiseId,
      programId: row.programId,
      franchiseeId: row.franchiseeId,
      status: row.status,
      requestedAt: row.requestedAt,
      program: row.program ? { name: row.program.name } : null,
    }));
  }

  async listVisibleFranchiseIdsForAdmin(
    admin?: AdminScope,
  ): Promise<string[] | null> {
    if (!admin || admin.adminRole === "super") return null;
    const page = await this.franchises.findAllPaginated(
      { page: 1, limit: 10_000 } as never,
      { assignedAdminId: admin.sub },
    );
    return page.rows.map((row) => row.id);
  }

  async listOperationalFranchiseIdsForAdmin(
    admin?: AdminScope,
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
      { page: 1, limit: 10_000 } as never,
      { assignedAdminId: targetAdminId },
    );
    return page.rows.map((row) => row.id);
  }

  async resolveWarehouseLocationIdForFranchise(
    franchiseId: string,
  ): Promise<number> {
    const franchise = await this.franchises.findById(franchiseId);
    const assignedAdminId = franchise?.assignedAdminId ?? null;
    if (assignedAdminId == null) return 1;
    const admin = await this.admins.findById(assignedAdminId);
    return admin?.warehouseLocationId ?? 1;
  }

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
        !existing || (opts.excludeId != null && existing.id === opts.excludeId),
    };
  }
}
