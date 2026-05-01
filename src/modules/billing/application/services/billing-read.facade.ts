import { Injectable } from '@nestjs/common';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { FranchiseePaymentRepository } from '../../infrastructure/repositories/franchisee-payment.repository';
import { PaymentType } from '@shared/enums/domain.enums';
import { FranchiseRepository } from '@franchise-network/infrastructure/repositories/franchise.repository';

@Injectable()
export class BillingReadFacade {
  constructor(
    private readonly payments: FranchiseePaymentRepository,
    private readonly franchiseRepo: FranchiseRepository,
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

    const page = await this.franchiseRepo.findAllPaginated(
      { page: 1, limit: 10_000 },
      { assignedAdminId: admin.sub },
    );
    return this.payments.findAdminPaymentsPaginated(
      query,
      page.rows.map((franchise) => franchise.id),
    );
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
