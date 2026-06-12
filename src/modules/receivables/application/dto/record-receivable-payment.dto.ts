import { IsDateString, IsIn, IsOptional, IsString } from "class-validator";

export const RECEIVABLE_PAYMENT_MODES = [
  "cash",
  "upi",
  "bank-transfer",
  "cheque",
  "other",
] as const;
export type ReceivablePaymentMode = (typeof RECEIVABLE_PAYMENT_MODES)[number];

export class RecordReceivablePaymentDto {
  @IsDateString()
  paidAt: string;

  @IsIn(RECEIVABLE_PAYMENT_MODES as unknown as string[])
  mode: ReceivablePaymentMode;

  @IsOptional()
  @IsString()
  reference?: string;
}
