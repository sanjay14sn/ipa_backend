import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import { AgreementStatus } from "@shared/enums/domain.enums";
import type { FranchiseeJwtPayload } from "./auth.types";
import {
  CONTRACTING_READER,
  type ContractingReader,
} from "@contracting/index-contracts";

/**
 * Gates franchisee-facing operational endpoints (orders, students, CI, …)
 * behind the franchise's main agreement status. Fail-closed: an unexpected
 * state denies access rather than silently allowing it.
 *
 * Post-refactor the agreement IS the lifecycle, so portal access is driven
 * by `agreement.status` directly — NOT by receivable-plan standing. The plan
 * still tracks installment progress for the dashboard, but it doesn't lock
 * the portal. Concretely:
 *
 *   - No main (NEW_FRANCHISE/RENEWAL) agreement → deny (draft creation is
 *     transactional with the application, so a legit franchisee always has one).
 *   - `Draft` / `Approved`               → deny (must sign + pay first).
 *   - `Valid` / `Suspended`              → allow.
 *   - `Void`                             → deny (terminated).
 *   - `Expired`                          → deny (renew to restore access).
 *   - any unknown status                 → deny (default-deny).
 *   - facade unresolvable                → 503 (retried on the next request,
 *     never cached as a permanent failure).
 *
 * This deliberately replaces the previous plan-standing check, which broke
 * once a second receivable plan (e.g. a program installment plan) could
 * exist alongside the franchise plan — the wrong plan would drive the gate
 * and lock the franchisee out of every existing program.
 */
@Injectable()
export class FranchiseOperationalAccessGuard implements CanActivate {
  private contracting: ContractingReader | undefined;

  constructor(private readonly moduleRef: ModuleRef) {}

  /**
   * Resolved lazily by TOKEN rather than by concrete class.
   *
   * This guard is applied from many modules, so it cannot take a constructor
   * dependency that only some of them import. What changed is WHAT it resolves:
   * it used to reach for ContractingReadFacade — an application service, i.e.
   * infrastructure importing a business module's internals. Now it resolves the
   * CONTRACTING_READER token, whose contract lives in an import-free leaf. The
   * layering inversion is gone even though the lookup stays lazy.
   */
  private getContractingReader() {
    if (this.contracting !== undefined) {
      return this.contracting;
    }
    try {
      this.contracting = this.moduleRef.get<ContractingReader>(
        CONTRACTING_READER,
        { strict: false },
      );
    } catch {
      // Leave `undefined` so the next request retries the resolve — a
      // transient failure must not be cached for the process lifetime.
    }
    return this.contracting;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context
      .switchToHttp()
      .getRequest<{ user?: FranchiseeJwtPayload }>();
    const user = req.user;
    if (!user || user.role !== "franchisee" || !user.franchiseId) {
      return true;
    }

    const contracting = this.getContractingReader();
    if (!contracting) {
      throw new ServiceUnavailableException(
        "Operational access check unavailable",
      );
    }

    const agreement = await contracting.getMainAgreementForFranchise(
      user.franchiseId,
    );
    if (!agreement) {
      throw new ForbiddenException(
        "No franchise agreement on file. Contact the admin.",
      );
    }

    const status = agreement.status as AgreementStatus;
    if (status === AgreementStatus.Active) return true;
    if (status === AgreementStatus.Suspended) return true;

    if (
      status === AgreementStatus.Approved ||
      status === AgreementStatus.Draft
    ) {
      throw new ForbiddenException(
        "Complete the franchise sign-and-pay flow to unlock operational access.",
      );
    }

    if (status === AgreementStatus.Void) {
      throw new ForbiddenException(
        "This franchise agreement has been voided. Contact the admin.",
      );
    }

    if (status === AgreementStatus.Expired) {
      throw new ForbiddenException(
        "This franchise agreement has expired. Renew to restore access.",
      );
    }

    // Default-deny: an unrecognized status must never grant access.
    throw new ForbiddenException(
      "Franchise agreement is not in an operational state.",
    );
  }
}
