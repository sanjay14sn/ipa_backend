export interface IAgreementReceivableSummaryReadFacade {
  getAgreementPaymentSummary(
    agreementId: number,
    franchiseeId: number,
  ): Promise<Record<string, unknown> | null>;
}

