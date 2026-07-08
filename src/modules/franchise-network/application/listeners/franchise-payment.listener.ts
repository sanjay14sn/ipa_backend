import { Inject, Injectable, forwardRef } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { AgreementsService } from "../../../contracting/application/services/agreements.service";
import { DomainEvent } from "@shared/events/domain-events.enum";
import {
  PaymentVerifiedEvent,
  ReceivablesInitialPayableCollectedEvent,
} from "@shared/events/domain-events.classes";
import {
  AgreementStatus,
  AgreementType,
  PaymentType,
} from "@shared/enums/domain.enums";
import { FranchiseNetworkService } from "../services/franchise-network.service";
import { ProgramRequestService } from "../services/program-request.service";

@Injectable()
export class FranchisePaymentListener {
  constructor(
    private readonly franchiseNetwork: FranchiseNetworkService,
    @Inject(forwardRef(() => AgreementsService))
    private readonly agreements: AgreementsService,
    private readonly programRequests: ProgramRequestService,
  ) {}

  /**
   * Sign-then-pay path: agreement already Signed with no paymentId; fee verifies later.
   * Link the payment and activate the franchise if applicable.
   */
  @OnEvent(DomainEvent.PAYMENT_VERIFIED, { async: true, suppressErrors: false })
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
    } else if (row.type === AgreementType.NEW_PROGRAM) {
      // Mirror the franchise activation rule for program agreements: only after
      // payment is verified does the program request flip to Active.
      await this.programRequests.markActiveOnPaymentVerified(
        row.id,
        row.franchiseeId,
      );
    }
  }

  @OnEvent(DomainEvent.RECEIVABLES_INITIAL_PAYABLE_COLLECTED, { async: true, suppressErrors: false })
  async handleReceivableInitialPayableCollected(
    event: ReceivablesInitialPayableCollectedEvent,
  ) {
    // Installment payments — both franchise and program — never reach
    // `handleAgreementFeePaymentAfterSign` because the receivableItemId is
    // set on the PaymentVerified event, so that listener short-circuits.
    // The agreement therefore needs to be flipped here, using the
    // installment-aware activation method (no agreement-level paymentId).
    const agreement = await this.agreements.getAgreementForPayment(
      event.agreementId,
      event.franchiseeId,
    );
    if (!agreement) return;
    if (
      agreement.type !== AgreementType.NEW_FRANCHISE &&
      agreement.type !== AgreementType.NEW_PROGRAM
    ) {
      return;
    }

    // Flip an Approved+signed installment agreement to Valid. If it is already
    // Valid (earlier handler or manual override) skip to the bookkeeping below.
    if (agreement.status === AgreementStatus.Approved && agreement.signed) {
      await this.agreements.activateAgreementOnInstallmentInitialPayment({
        agreementId: agreement.id,
        franchiseId: agreement.franchiseId,
        franchiseeId: agreement.franchiseeId,
      });
    } else if (agreement.status !== AgreementStatus.Valid) {
      return;
    }

    // The agreement is now Valid. Activate the franchise AFTER the flip so the
    // derived valid-agreement count is current when FRANCHISE_ACTIVATED fires;
    // for a program agreement, flip the program request to active instead.
    if (agreement.type === AgreementType.NEW_FRANCHISE) {
      await this.franchiseNetwork.activateFromInitialPayableCollection(event);
    } else {
      await this.programRequests.markActiveOnPaymentVerified(
        agreement.id,
        agreement.franchiseeId,
      );
    }
  }
}
