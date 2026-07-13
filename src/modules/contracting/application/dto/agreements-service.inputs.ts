import { AgreementSignatoryRole } from "@shared/enums/domain.enums";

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
  /** Required (>=1) when installment=true — plans derive from terms. */
  installmentMonths?: number | null;
  downPayment?: number | null;
  tenure: number;
  adminId: number;
}

export interface CreateDraftAgreementApplicationInput {
  franchiseId: string;
  franchiseeId: number;
  programId: number;
  title: string;
}

export interface SubmitAgreementSignatureInput {
  agreementId: number;
  /** Which party is signing (FRANCHISEE for franchise/program + CI countersign; COURSE_INSTRUCTOR for CI first-sign). */
  role: AgreementSignatoryRole;
  /** franchisee.id or course_instructor.id, per role. */
  signerId: number;
  /**
   * When true, sign using the party's on-file signature — no `uploadedPath`
   * required. When false / omitted, the uploaded file at `uploadedPath` is
   * persisted to the party's record AND applied to this agreement.
   */
  useExisting?: boolean;
  uploadedPath?: string;
  /** Audit-trail metadata captured at the controller boundary. */
  signatureMethod?: "drawn" | "typed";
  consentVersion?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}
