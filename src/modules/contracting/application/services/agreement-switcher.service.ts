import { Inject, Injectable, forwardRef } from "@nestjs/common";
import { AgreementStatus, AgreementType } from "@shared/enums/domain.enums";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { ErrorException } from "@shared/errors/error-exception";
import { AgreementRepository } from "../../infrastructure/repositories/agreement.repository";
import { FranchiseRepository } from "../../../franchise-network/infrastructure/repositories/franchise.repository";
import { ProgramRequestService } from "../../../franchise-network/application/services/program-request.service";
import {
  SwitcherLifecycleStatus,
  toLifecycleStatus,
} from "./agreement-lifecycle.mapper";

/**
 * One row in the franchisee/admin agreement switcher.
 *
 * Two shapes share this type — the discriminator is `kind`:
 *  - `agreement`  → backed by an `agreements` row (most rows look like this).
 *  - `request`    → a `Pending` program request that has no agreement yet
 *                   (admin hasn't drafted terms / approved yet).
 *
 * `lifecycleStatus` is the single user-facing status — derived, not stored.
 */
export type AgreementSwitcherItem = {
  kind: "agreement" | "request";
  agreementId: number | null;
  programRequestId: number | null;
  franchiseId: string;
  programId: number | null;
  programName: string | null;
  programCode: string | null;
  /** Null when the row is request-backed (no agreement → no type yet). */
  agreementType: AgreementType | null;
  /**
   * User-facing status: either "Pending" (program request with no agreement
   * yet) or the agreement's own status (Draft / Approved / Valid / Suspended
   * / Void). After the refactor the agreement IS the lifecycle.
   */
  lifecycleStatus: SwitcherLifecycleStatus;
  /** Signature flag — true once franchisee has signed (independent of status). */
  signed: boolean;
  title: string | null;
  tenureMonths: number | null;
  /** Tenure-end date for signed agreements, draft expiry placeholder otherwise. */
  expiresAt: Date | null;
  signedAt: Date | null;
  createdAt: Date | null;
};

@Injectable()
export class AgreementSwitcherService {
  constructor(
    private readonly agreementRepo: AgreementRepository,
    private readonly franchiseRepo: FranchiseRepository,
    @Inject(forwardRef(() => ProgramRequestService))
    private readonly programRequests: ProgramRequestService,
  ) {}

  /** Franchisee variant: scoped to the caller's franchisee id as well as the franchise id. */
  async listForFranchisee(
    franchiseId: string,
    franchiseeId: number,
  ): Promise<AgreementSwitcherItem[]> {
    const franchise = await this.franchiseRepo.findById(franchiseId);
    if (!franchise || franchise.franchiseeId !== franchiseeId) {
      throw new ErrorException("FORBIDDEN");
    }
    return this.buildFeed(franchiseId, franchiseeId);
  }

  /** Admin variant: scoped to a single franchise; admin access check honours assignment. */
  async listForAdmin(
    franchiseId: string,
    admin: AdminJwtPayload,
  ): Promise<AgreementSwitcherItem[]> {
    const franchise = await this.franchiseRepo.findById(franchiseId);
    if (!franchise) throw new ErrorException("NOT_FOUND");
    const isSuper = admin.adminRole === "super";
    if (!isSuper && franchise.assignedAdminId !== admin.sub) {
      throw new ErrorException("FORBIDDEN");
    }
    return this.buildFeed(franchiseId);
  }

  private async buildFeed(
    franchiseId: string,
    franchiseeId?: number,
  ): Promise<AgreementSwitcherItem[]> {
    const [agreements, pendingRequests] = await Promise.all([
      this.agreementRepo.findAllForFranchiseSwitcher(franchiseId, franchiseeId),
      this.programRequests.listPendingWithoutAgreementForFranchise(franchiseId),
    ]);

    const agreementItems: AgreementSwitcherItem[] = agreements
      // CI agreements aren't part of the program-scope switcher.
      .filter((row) => row.type !== AgreementType.CI_AGREEMENT)
      .map((row) => ({
        kind: "agreement" as const,
        agreementId: row.agreementId,
        programRequestId: null,
        franchiseId: row.franchiseId,
        programId: row.programId,
        programName: row.programName,
        programCode: row.programCode,
        agreementType: row.type,
        lifecycleStatus:
          toLifecycleStatus({
            agreementStatus: row.status,
            paymentLinked: row.paymentLinked,
          }) ?? AgreementStatus.Approved,
        signed: row.signed,
        title: row.title,
        tenureMonths: row.tenure,
        expiresAt: row.expiresAt,
        signedAt: row.franchiseeSignedAt,
        createdAt: row.createdAt,
      }));

    const requestItems: AgreementSwitcherItem[] = pendingRequests.map(
      (row) => ({
        kind: "request" as const,
        agreementId: null,
        programRequestId: row.id,
        franchiseId: row.franchiseId,
        programId: row.programId,
        programName: row.program?.name ?? null,
        programCode: null,
        agreementType: null,
        lifecycleStatus: "Pending" as const,
        signed: false,
        title: row.program?.name
          ? `Program Request — ${row.program.name}`
          : null,
        tenureMonths: null,
        expiresAt: null,
        signedAt: null,
        createdAt: row.requestedAt,
      }),
    );

    // Newest first; merge keeping request items at top if they share createdAt.
    return [...agreementItems, ...requestItems].sort((a, b) => {
      const aTime = a.createdAt?.getTime() ?? 0;
      const bTime = b.createdAt?.getTime() ?? 0;
      return bTime - aTime;
    });
  }
}
