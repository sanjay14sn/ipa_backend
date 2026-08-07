/**
 * The franchise-network context's cross-module READ contract.
 *
 * Deliberately IMPORT-FREE. That is the whole point: an adapter can implement
 * this without importing the module's composition root, so binding it creates no
 * module edge — which is what lets `FranchiseNetworkReadModule` declare
 * `imports: []` and be safely importable from any direction, including from
 * contexts that franchise-network itself depends on. Every `forwardRef` in this
 * codebase exists because that escape hatch did not.
 *
 * Enforced by the `index-contracts-is-leaf` rule (severity: error).
 *
 * Scope is read-only and deliberately narrow: exactly the eight methods other
 * contexts actually call today. Writes stay behind FranchiseNetworkModule.
 */

export const FRANCHISE_READER = Symbol('FRANCHISE_READER');

/**
 * The franchise fields other contexts consume. Structural, so the Sequelize
 * model satisfies it without a mapping layer — but callers see only this, and
 * the compiler stops them reaching for associations or write methods.
 */
export interface FranchiseView {
  id: string;
  name: string;
  type: string;
  status: string;
  address: string | null;
  city: string;
  state: string;
  code: string | null;
  stateCode: string | null;
  districtCode: string | null;
  pincode: string | null;
  franchiseeId: number;
  assignedAdminId: number | null;
  approvedAt: Date | null;
}

/** Mirrors shared-kernel's PaginatedResult shape without importing it. */
export interface PaginatedFranchises {
  rows: FranchiseView[];
  total: number;
  page: number;
  limit: number;
}

export interface FranchiseListQuery {
  page?: number;
  limit?: number;
  search?: string;
  [key: string]: unknown;
}

/**
 * The admin fields the scoping reads need. Declared structurally rather than
 * importing AdminJwtPayload from the auth layer — this file must stay
 * import-free (`index-contracts-is-leaf`), and a domain contract has no business
 * depending on the HTTP auth types anyway.
 */
export interface AdminScope {
  sub: number;
  adminRole: string;
}

/** A pending program request with no agreement yet — the switcher's "still waiting" list. */
export interface PendingProgramRequestView {
  id: number;
  franchiseId: string;
  programId: number;
  franchiseeId: number;
  status: string;
  requestedAt: Date;
  /** Eager-loaded for the switcher's label. */
  program?: { name: string } | null;
}

export interface FranchiseReader {
  /**
   * Program requests for this franchise that are still PENDING and have no
   * agreement attached. Read-only; the request lifecycle stays in
   * franchise-network.
   */
  listPendingProgramRequestsForFranchise(
    franchiseId: string,
  ): Promise<PendingProgramRequestView[]>;
  /** Franchises a staff admin may VIEW. `null` = unrestricted (super admin). */
  listVisibleFranchiseIdsForAdmin(
    admin?: AdminScope,
  ): Promise<string[] | null>;
  /**
   * Franchises this admin OPERATIONALLY owns — unlike the visibility read, the
   * super admin is NOT unrestricted here. Use for order/shipping/payment scoping.
   */
  listOperationalFranchiseIdsForAdmin(
    admin?: AdminScope,
    regionAdminId?: number,
  ): Promise<string[] | null>;
  /** The warehouse that fulfills this franchise's orders; falls back to central. */
  resolveWarehouseLocationIdForFranchise(franchiseId: string): Promise<number>;
  /** Advisory eager-uniqueness probe; write paths re-check in their transaction. */
  checkNameAvailability(
    name: string,
    opts?: { excludeId?: string; anyStatus?: boolean },
  ): Promise<{ available: boolean }>;
  findById(id: string): Promise<FranchiseView | null>;
  findByIds(ids: string[]): Promise<FranchiseView[]>;
  findByIdAndAdmin(id: string, adminId: number): Promise<FranchiseView | null>;
  findByIdAndFranchisee(
    id: string,
    franchiseeId: number,
  ): Promise<FranchiseView | null>;
  findFirstApprovedForFranchisee(
    franchiseeId: number,
  ): Promise<FranchiseView | null>;
  findAllForFranchisee(franchiseeId: number): Promise<FranchiseView[]>;
  findByAssignedAdmin(adminId: number): Promise<FranchiseView[]>;
  findAllPaginated(query: FranchiseListQuery): Promise<PaginatedFranchises>;
}
