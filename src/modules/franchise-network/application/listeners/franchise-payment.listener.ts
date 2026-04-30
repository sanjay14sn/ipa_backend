import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { AgreementsService } from '../../../contracting/application/services/agreements.service';
import { DomainEvent } from '@shared/events/domain-events.enum';
import {
  PaymentVerifiedEvent,
  ReceivablesInitialPayableCollectedEvent,
} from '@shared/events/domain-events.classes';
import {
  AgreementType,
  PaymentType,
} from '@shared/enums/domain.enums';
import { FranchiseNetworkService } from '../services/franchise-network.service';

@Injectable()
export class FranchisePaymentListener {
  constructor(
    private readonly franchiseNetwork: FranchiseNetworkService,
    @Inject(forwardRef(() => AgreementsService))
    private readonly agreements: AgreementsService,
  ) {}

  /**
   * Sign-then-pay path: agreement already Signed with no paymentId; fee verifies later.
   * Link the payment and activate the franchise if applicable.
   */
  @OnEvent(DomainEvent.PAYMENT_VERIFIED, { async: true })
  async handleAgreementFeePaymentAfterSign(event: PaymentVerifiedEvent) {
    if (event.agreementId == null || !event.franchiseId) return;
    if (event.receivableItemId != null) return;
    if (
      event.paymentType !== PaymentType.FRANCHISE_FEE &&
      event.paymentType !== PaymentType.PROGRAM_FEE &&
      event.paymentType !== PaymentType.RENEWAL_FEE
    ) {
      return;
    }

    await this.agreements.linkPaymentOnVerifiedFeePayment({
      agreementId: event.agreementId,
      paymentId: event.paymentId,
      franchiseId: event.franchiseId,
      franchiseeId: event.franchiseeId,
    });

    const row = await this.agreements.getAgreementForPayment(
      event.agreementId,
      event.franchiseeId,
    );
    if (!row) return;
    if (
      row.franchiseId !== event.franchiseId ||
      row.franchiseeId !== event.franchiseeId
    ) {
      return;
    }
    if (row.paymentId !== event.paymentId) return;

    if (row.type === AgreementType.NEW_FRANCHISE) {
      await this.franchiseNetwork.activateFranchise(row.franchiseId);
    }
  }

  @OnEvent(DomainEvent.RECEIVABLES_INITIAL_PAYABLE_COLLECTED, { async: true })
  async handleReceivableInitialPayableCollected(
    event: ReceivablesInitialPayableCollectedEvent,
  ) {
    await this.franchiseNetwork.activateFromInitialPayableCollection(event);
  }
}
