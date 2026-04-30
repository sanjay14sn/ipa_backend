import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { FranchiseeJwtPayload } from './auth.types';
import { ReceivablesReadFacade } from '../../modules/receivables/application/services/receivables-read.facade';

@Injectable()
export class FranchiseOperationalAccessGuard implements CanActivate {
  private receivablesFacade: ReceivablesReadFacade | null | undefined;

  constructor(private readonly moduleRef: ModuleRef) {}

  private getReceivablesFacade() {
    if (this.receivablesFacade !== undefined) {
      return this.receivablesFacade;
    }
    try {
      this.receivablesFacade = this.moduleRef.get(ReceivablesReadFacade, {
        strict: false,
      });
    } catch {
      this.receivablesFacade = null;
    }
    return this.receivablesFacade;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<{ user?: FranchiseeJwtPayload }>();
    const user = req.user;
    if (!user || user.role !== 'franchisee' || !user.franchiseId) {
      return true;
    }

    const receivables = this.getReceivablesFacade();
    if (!receivables) return true;

    const standing = await receivables.getOperationalStandingForFranchise({
      franchiseId: user.franchiseId,
      franchiseeId: user.sub,
    });
    if (!standing.restrictedToPaymentPortal) {
      return true;
    }

    throw new ForbiddenException(
      standing.holdReason ??
        'Operational access is restricted until the agreement payment/compliance requirement is cleared',
    );
  }
}
