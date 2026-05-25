import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import { AgreementStatus } from "@shared/enums/domain.enums";
import type { FranchiseeJwtPayload } from "./auth.types";
import { ContractingReadFacade } from "../../modules/contracting/application/services/contracting-read.facade";

/**
 * Gates franchisee-facing operational endpoints (orders, students, CI, …)
 * behind the franchise's main agreement status.
 *
 * Post-refactor the agreement IS the lifecycle, so portal access is driven
 * by `agreement.status` directly — NOT by receivable-plan standing. The plan
 * still tracks installment progress for the dashboard, but it doesn't lock
 * the portal. Concretely:
 *
 *   - No NEW_FRANCHISE agreement yet     → allow (different flow handles it).
 *   - `Draft` / `Approved`               → restrict (must sign + pay first).
 *   - `Valid` / `Suspended`              → allow.
 *   - `Void`                             → restrict (terminated).
 *
 * This deliberately replaces the previous plan-standing check, which broke
 * once a second receivable plan (e.g. a program installment plan) could
 * exist alongside the franchise plan — the wrong plan would drive the gate
 * and lock the franchisee out of every existing program.
 */
@Injectable()
export class FranchiseOperationalAccessGuard implements CanActivate {
  private contracting: ContractingReadFacade | null | undefined;

  constructor(private readonly moduleRef: ModuleRef) {}

  private getContractingFacade() {
    if (this.contracting !== undefined) {
      return this.contracting;
    }
    try {
      this.contracting = this.moduleRef.get(ContractingReadFacade, {
        strict: false,
      });
    } catch {
      this.contracting = null;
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

    const contracting = this.getContractingFacade();
    // Fail open if the facade can't be resolved — better to let the request
    // through than to wedge the entire portal on infra hiccups.
    if (!contracting) return true;

    const agreement = await contracting.getMainAgreementForFranchise(
      user.franchiseId,
    );
    if (!agreement) return true;

    const status = agreement.status as AgreementStatus;
    if (status === AgreementStatus.Valid) return true;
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

    return true;
  }
}
