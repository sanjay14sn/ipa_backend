import { Injectable } from "@nestjs/common";
import { ReceivablePlanService } from "./receivable-plan.service";
import { ReceivableTemplateService } from "./receivable-template.service";

@Injectable()
export class ReceivablesReadFacade {
  constructor(
    private readonly templates: ReceivableTemplateService,
    private readonly plans: ReceivablePlanService,
  ) {}

  getApprovalReadiness(input: {
    sourceDraftId: string;
    franchiseeId: number;
    franchiseFeePrincipal: number;
  }) {
    return this.templates.getApprovalReadiness(input);
  }

  getAgreementPaymentSummary(agreementId: number, franchiseeId: number) {
    return this.plans.getAgreementPaymentSummary(agreementId, franchiseeId);
  }

  getAgreementPaymentSummaryFull(agreementId: number, franchiseeId: number) {
    return this.plans.getAgreementPaymentSummaryFull(agreementId, franchiseeId);
  }

  getAgreementPaymentSummaryForAdmin(agreementId: number) {
    return this.plans.getAgreementPaymentSummaryForAdmin(agreementId);
  }

  getCompactSummaryForAgreement(agreementId: number, franchiseeId: number) {
    return this.plans.getCompactSummaryForAgreement(agreementId, franchiseeId);
  }

  getCompactSummariesForAgreementIds(agreementIds: number[]) {
    return this.plans.getCompactSummariesForAgreementIds(agreementIds);
  }

  getSummariesForAgreementIds(agreementIds: number[]) {
    return this.plans.getSummariesForAgreementIds(agreementIds);
  }

  getCompactSummariesForFranchiseIds(franchiseIds: string[]) {
    return this.plans.getCompactSummariesForFranchiseIds(franchiseIds);
  }

  getAgreementInitialPayableItem(input: {
    agreementId: number;
    franchiseeId: number;
  }) {
    return this.plans.getAgreementInitialPayableItem(input);
  }

  getNextPayableItemForAgreement(input: {
    agreementId: number;
    franchiseeId: number;
  }) {
    return this.plans.getNextPayableItemForAgreement(input);
  }

  getPayableItemById(input: {
    receivableItemId: number;
    franchiseeId: number;
  }) {
    return this.plans.getPayableItemById(input);
  }

  getOperationalStandingForFranchise(input: {
    franchiseId: string;
    franchiseeId: number;
  }) {
    return this.plans.getOperationalStandingForFranchise(input);
  }

  assertReadyForApproval(input: {
    sourceDraftId: string;
    franchiseeId: number;
    franchiseFeePrincipal: number;
  }) {
    return this.templates.assertReadyForApproval(input);
  }
}
