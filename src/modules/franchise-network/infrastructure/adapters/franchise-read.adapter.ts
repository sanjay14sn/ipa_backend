import { Injectable } from "@nestjs/common";
import { FranchiseRepository } from "../repositories/franchise.repository";
import type {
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
  constructor(private readonly franchises: FranchiseRepository) {}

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
}
