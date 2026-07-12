import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateIf,
} from "class-validator";
import { Type } from "class-transformer";
import type { UnpaidItemsPolicy } from "@shared/enums/domain.enums";

/**
 * Admin-supplied terms for renewing an EXPIRED FRANCHISE or PROGRAM agreement
 * (one endpoint for both kinds). Creates a new APPROVED row superseding the
 * predecessor; the franchisee signs + pays it through the standard flow. The
 * unpaid-items policy tells receivables what to do with the predecessor
 * plan's leftovers (carry onto the successor plan | cancel with reason).
 */
export class RenewAgreementDto {
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  franchiseFee: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  monthlyFee: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  royalty: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  materialCost: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  kitCost: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  ciShare: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  franchiseShare: number;

  @IsBoolean()
  gstFranchiseFee: boolean;

  @IsBoolean()
  gstRoyalty: boolean;

  @IsBoolean()
  gstMaterialCost: boolean;

  @IsBoolean()
  installment: boolean;

  /** Required when installment=true — the renewal plan derives from terms. */
  @ValidateIf((o) => o.installment === true)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  installmentMonths?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  downPayment?: number | null;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  tenure: number;

  /** What happens to unpaid items on the predecessor's plan. */
  @IsIn(["carry", "cancel"])
  unpaidItemsPolicy: UnpaidItemsPolicy;

  /** Required context when cancelling leftovers (recorded in the action ledger). */
  @ValidateIf((o) => o.unpaidItemsPolicy === "cancel")
  @IsString()
  cancelReason?: string;
}
