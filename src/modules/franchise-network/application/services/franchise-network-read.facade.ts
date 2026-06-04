import { Injectable } from "@nestjs/common";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { FranchiseRepository } from "../../infrastructure/repositories/franchise.repository";
import { FranchiseNetworkService } from "./franchise-network.service";

@Injectable()
export class FranchiseNetworkReadFacade {
  constructor(
    private readonly franchises: FranchiseRepository,
    private readonly franchiseNetwork: FranchiseNetworkService,
  ) {}

  findById(franchiseId: string) {
    return this.franchises.findById(franchiseId);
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

  franchiseContextForFranchisee(franchiseId: string, franchiseeId: number) {
    return this.franchiseNetwork.franchiseContextForFranchisee(
      franchiseId,
      franchiseeId,
    );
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
