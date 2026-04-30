export interface IReceivableItemReadFacade {
  getAgreementInitialPayableItem(input: {
    agreementId: number;
    franchiseeId: number;
  }): Promise<{
    receivableItemId: number;
    amount: number;
    label: string;
    kind: string;
    agreementId: number;
    franchiseId: string;
  } | null>;
}

