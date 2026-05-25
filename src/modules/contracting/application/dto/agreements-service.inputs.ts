import { AgreementType } from "@shared/enums/domain.enums";

export interface CreateOrUpdateDraftWithTermsInput {
  franchiseId: string;
  franchiseeId: number;
  programId: number;
  franchiseFee: number;
  monthlyFee: number;
  materialCost: number;
  kitCost: number;
  royalty: number;
  ciShare: number;
  franchiseShare: number;
  gstFranchiseFee: boolean;
  gstRoyalty: boolean;
  gstMaterialCost: boolean;
  installment: boolean;
  tenure: number;
  adminId: number;
}

export interface AdminSetDraftAgreementTermsInput {
  programId: number;
  franchiseFee: number;
  monthlyFee: number;
  royalty: number;
  materialCost: number;
  kitCost: number;
  ciShare: number;
  franchiseShare: number;
  gstFranchiseFee: boolean;
  gstRoyalty: boolean;
  gstMaterialCost: boolean;
  installment: boolean;
  tenure: number;
}

export interface CreateDraftAgreementInput {
  type: AgreementType;
  franchiseId: string;
  franchiseeId: number;
  programId: number;
  title: string;
  notes?: string;
  createdBy: number;
}

export interface LinkPaymentOnVerifiedFeePaymentInput {
  agreementId: number;
  paymentId: number;
  franchiseId: string;
  franchiseeId: number;
}

export interface BulkCreateDraftAgreementsRow {
  franchiseId: string;
  franchiseeId: number;
  programId: number;
  title: string;
}

export interface CreateDraftAgreementApplicationInput {
  franchiseId: string;
  franchiseeId: number;
  programId: number;
  title: string;
}

export interface SubmitAgreementSignatureInput {
  agreementId: number;
  franchiseeId: number;
  /**
   * When true, sign using the franchisee's on-file signature
   * (`franchisee.franchiseeSignature`) — no `uploadedPath` required.
   * When false / omitted, the uploaded file at `uploadedPath` is persisted
   * to the franchisee record AND applied to this agreement.
   */
  useExisting?: boolean;
  uploadedPath?: string;
  /** Audit-trail metadata captured at the controller boundary. */
  signatureMethod?: "drawn" | "typed";
  consentVersion?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}
