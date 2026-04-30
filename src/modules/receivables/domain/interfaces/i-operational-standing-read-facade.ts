export interface IOperationalStandingReadFacade {
  getOperationalStandingForFranchise(input: {
    franchiseId: string;
    franchiseeId: number;
  }): Promise<{
    standing: string | null;
    holdReason: string | null;
    restrictedToPaymentPortal: boolean;
  }>;
}

