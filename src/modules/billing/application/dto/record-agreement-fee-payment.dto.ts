import { IsDateString, IsIn, IsOptional, IsString } from "class-validator";

/**
 * Must stay in lockstep with receivables' RECEIVABLE_PAYMENT_MODES and the
 * frontend PAYMENT_MODES list — both admin offline-record dialogs share one
 * mode vocabulary (cross-module import of the receivables DTO is off-limits).
 */
export const MANUAL_FEE_PAYMENT_MODES = [
  "cash",
  "upi",
  "bank-transfer",
  "cheque",
  "other",
] as const;
export type ManualFeePaymentMode = (typeof MANUAL_FEE_PAYMENT_MODES)[number];

export class RecordAgreementFeePaymentDto {
  @IsDateString()
  paidAt: string;

  @IsIn(MANUAL_FEE_PAYMENT_MODES as unknown as string[])
  mode: ManualFeePaymentMode;

  @IsOptional()
  @IsString()
  reference?: string;
}
