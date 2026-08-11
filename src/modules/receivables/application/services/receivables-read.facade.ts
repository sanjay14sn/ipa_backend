import { Injectable } from "@nestjs/common";
import { ReceivablePlanService } from "./receivable-plan.service";

@Injectable()
export class ReceivablesReadFacade {
  constructor(private readonly plans: ReceivablePlanService) {}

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

  // ── CI training-fee surface (ci-training / admin back-fill port) ───────────

  getTrainingPlanForInstructor(courseInstructorId: number) {
    return this.plans.getTrainingPlanForInstructor(courseInstructorId);
  }

  /** Per-agreement variant — multi-franchise CI agreement detail views. */
  getTrainingPlanForAgreement(agreementId: number) {
    return this.plans.getTrainingPlanForAgreement(agreementId);
  }

  getPayableTrainingFeeItem(input: {
    receivableItemId: number;
    courseInstructorId: number;
  }) {
    return this.plans.getPayableTrainingFeeItem(input);
  }

  replaceTrainingPlan(
    input: Parameters<ReceivablePlanService["replaceTrainingPlan"]>[0],
  ) {
    return this.plans.replaceTrainingPlan(input);
  }

  bulkWaiveTrainingFeesThroughLevel(input: {
    courseInstructorId: number;
    throughLevel: number;
    adminId: number;
    reason: string;
  }) {
    return this.plans.bulkWaiveTrainingFeesThroughLevel(input);
  }

  createPlanFromTerms(
    agreement: Parameters<ReceivablePlanService["createPlanFromTerms"]>[0],
    opts?: Parameters<ReceivablePlanService["createPlanFromTerms"]>[1],
  ) {
    return this.plans.createPlanFromTerms(agreement, opts);
  }

  /** Contracting port: resync the derived fee plan after an unsigned-agreement edit. */
  rebuildPlanForEditedTerms(
    agreement: Parameters<ReceivablePlanService["rebuildPlanForEditedTerms"]>[0],
    opts: Parameters<ReceivablePlanService["rebuildPlanForEditedTerms"]>[1],
  ) {
    return this.plans.rebuildPlanForEditedTerms(agreement, opts);
  }

  /** Admin back-fill port (franchise-setup wizard) — see ReceivablePlanService. */
  createBackfillPlan(
    input: Parameters<ReceivablePlanService["createBackfillPlan"]>[0],
    opts: Parameters<ReceivablePlanService["createBackfillPlan"]>[1],
  ) {
    return this.plans.createBackfillPlan(input, opts);
  }

  recordManualPayment(input: {
    itemId: number;
    paidAt: Date;
    mode: string;
    reference: string | null;
    adminId: number;
  }) {
    return this.plans.recordManualPayment(input);
  }
}
