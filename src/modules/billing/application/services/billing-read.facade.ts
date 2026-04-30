import { Injectable } from '@nestjs/common';
import { ListQueryDto } from '@shared/pagination/pagination.dto';
import { FranchiseePaymentRepository } from '../../infrastructure/repositories/franchisee-payment.repository';
import { PaymentType } from '@shared/enums/domain.enums';

@Injectable()
export class BillingReadFacade {
  constructor(private readonly payments: FranchiseePaymentRepository) {}

  findPaymentById(id: number) {
    return this.payments.findById(id);
  }

  listAdminPayments(query: ListQueryDto) {
    return this.payments.findAdminPaymentsPaginated(query);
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
