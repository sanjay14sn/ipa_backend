import { Injectable } from '@nestjs/common';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { FranchiseePaymentRepository } from '../../infrastructure/repositories/franchisee-payment.repository';
import { PaymentType } from '@shared/enums/domain.enums';
import { FranchiseNetworkReadFacade } from '@franchise-network/application/services/franchise-network-read.facade';

@Injectable()
export class BillingReadFacade {
  constructor(
    private readonly payments: FranchiseePaymentRepository,
    private readonly franchiseReads: FranchiseNetworkReadFacade,
  ) {}

  private isSuperAdmin(admin?: AdminJwtPayload): boolean {
    return admin?.adminRole === 'super';
  }

  findPaymentById(id: number) {
    return this.payments.findById(id);
  }

  async listAdminPayments(query: ListQueryDto, admin?: AdminJwtPayload) {
    if (!admin || this.isSuperAdmin(admin)) {
      return this.payments.findAdminPaymentsPaginated(query);
    }

    const visible = await this.franchiseReads.listVisibleFranchiseIdsForAdmin(admin);
    return this.payments.findAdminPaymentsPaginated(
      query,
      visible ?? undefined,
    );
  }

  async listFranchisePaymentSummaries(query: ListQueryDto, admin?: AdminJwtPayload) {
    if (!admin || this.isSuperAdmin(admin)) {
      return this.payments.findFranchisePaymentSummaries(query);
    }

    const visible = await this.franchiseReads.listVisibleFranchiseIdsForAdmin(admin);
    return this.payments.findFranchisePaymentSummaries(query, visible ?? undefined);
  }

  async findCompletedPaymentForAgreement(
    franchiseId: string,
    agreementId: number,
  ) {
    const types = [
      PaymentType.FRANCHISE_FEE,
      PaymentType.PROGRAM_FEE,
      PaymentType.RENEWAL_FEE,
    ];
    const rows =
      await this.payments.findCompletedFeesForAgreementResolution(
        franchiseId,
        types,
      );
    for (const row of rows) {
      if (row.agreementId === agreementId) return row;
      const d = row.acquirerData as { agreementId?: number } | null;
      if (d?.agreementId === agreementId) return row;
    }
    return null;
  }
}
