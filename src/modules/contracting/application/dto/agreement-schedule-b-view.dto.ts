export interface AgreementScheduleBLevelView {
  months: number;
  termFees: number;
  franchiseShare: number;
  ciShare: number;
  ipaShare: number;
}

export interface AgreementScheduleBView {
  effectiveDate: string;
  franchiseeName: string;
  franchiseeAddress: string;
  centreName: string;
  centreAddress: string;
  franchiseFee: number;
  gstFranchiseFee: boolean;
  tenureMonths: number;
  kitCost: number;
  materialCost: number;
  gstMaterialCost: boolean;
  gstRoyaltyInclusive: boolean;
  level1: AgreementScheduleBLevelView;
  level2: AgreementScheduleBLevelView;
  franchisorSignatory: string;
  presenceWitnessName: string;
  presenceWitnessAddress: string;
}
