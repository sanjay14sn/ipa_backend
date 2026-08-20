import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { FranchiseType } from "@shared/enums/domain.enums";

export const PAYMENT_MODES = [
  "cash",
  "upi",
  "bank-transfer",
  "razorpay",
  "cheque",
  "other",
] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

/**
 * Reference into a program's receivable plan. The admin tells us which item a
 * recorded payment is paying off; the orchestration service looks the matching
 * item up by (kind, sequenceNumber) inside the program's plan.
 *
 * `agreement-fee` is used for lump-sum (non-installment) agreements, where the
 * payment maps to the agreement itself rather than to a receivable item.
 */
export class PriorPaymentMatchDto {
  @IsIn(["down-payment", "installment", "agreement-fee"])
  kind: "down-payment" | "installment" | "agreement-fee";

  @IsOptional()
  @IsInt()
  @Min(1)
  sequenceNumber?: number;
}

export class PriorPaymentDto {
  @IsNumber()
  @IsPositive()
  amount: number;

  @IsDateString()
  paidAt: string;

  @IsIn(PAYMENT_MODES as unknown as string[])
  mode: PaymentMode;

  @IsOptional()
  @IsString()
  reference?: string;

  @ValidateNested()
  @Type(() => PriorPaymentMatchDto)
  matches: PriorPaymentMatchDto;
}

/**
 * Historical payment received for the agreement that is NOT being matched to a
 * specific receivable item. Used by the new "Paid / Unpaid" entry flow: the
 * admin enters how much has already been received (in any number of rows of
 * any amounts) and the receivable plan is generated for the remaining unpaid
 * portion only.
 */
export class AdvancePaymentDto {
  @IsNumber()
  @IsPositive()
  amount: number;

  @IsDateString()
  paidAt: string;

  @IsIn(PAYMENT_MODES as unknown as string[])
  mode: PaymentMode;

  @IsOptional()
  @IsString()
  reference?: string;
}

export class ProgramTermsDto {
  @IsNumber() @Min(0) franchiseFee: number;
  @IsNumber() @Min(0) kitCost: number;
  @IsNumber() @Min(0) materialCost: number;
  @IsNumber() @Min(0) monthlyFee: number;
  @IsNumber() @Min(0) ciShare: number;
  @IsNumber() @Min(0) franchiseShare: number;
  @IsNumber() @Min(0) royalty: number;
  @IsBoolean() gstFranchiseFee: boolean;
  @IsBoolean() gstRoyalty: boolean;
  @IsBoolean() gstMaterialCost: boolean;
  @IsInt() @Min(1) tenure: number;
}

export class ProgramSetupNoEmiDto {
  @IsBoolean() enabled: false;

  @IsOptional()
  @ValidateNested()
  @Type(() => PriorPaymentDto)
  lumpSumPayment?: PriorPaymentDto;
}

export class ProgramSetupWithEmiDto {
  @IsBoolean() enabled: true;

  @IsNumber()
  @Min(0)
  downPaymentAmount: number;

  @IsInt()
  @Min(1)
  installmentMonths: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PriorPaymentDto)
  priorPayments: PriorPaymentDto[];

  /**
   * Explicit due date (ISO yyyy-mm-dd) of the first receivable item.
   * Subsequent items are scheduled at monthly intervals from this date.
   * When omitted, item due dates remain unscheduled until the first
   * payment lands (legacy behavior).
   */
  @IsOptional()
  @IsDateString()
  firstDueDate?: string;
}

export class ProgramSetupDto {
  @IsInt()
  programId: number;

  @ValidateNested()
  @Type(() => ProgramTermsDto)
  terms: ProgramTermsDto;

  @IsDateString()
  signedAt: string;

  @IsBoolean()
  installmentEnabled: boolean;

  @IsOptional()
  @ValidateNested()
  @Type(() => ProgramSetupNoEmiDto)
  lumpSum?: ProgramSetupNoEmiDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => ProgramSetupWithEmiDto)
  emi?: ProgramSetupWithEmiDto;

  /**
   * Historical payments already received for this program. Each entry becomes
   * a FranchiseePayment linked to the agreement (with no receivable item
   * linkage). The receivable plan's principal is computed as
   * `franchiseFee - sum(advancePayments) - emi.downPaymentAmount`.
   */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AdvancePaymentDto)
  advancePayments?: AdvancePaymentDto[];
}

export class NewFranchiseeIdentityDto {
  @IsString() @IsNotEmpty() name: string;
  @IsDateString() dob: string;
  @IsOptional() @IsString() bloodGroup?: string;
  @IsString() @IsNotEmpty() communicationAddress: string;
  @IsString() @IsNotEmpty() city: string;
  @IsString() @IsNotEmpty() state: string;
  @IsString() @IsNotEmpty() pincode: string;
  @IsString() @IsNotEmpty() phone: string;
  @IsEmail() email: string;
  @IsOptional() @IsString() education?: string;
  @IsOptional() @IsString() occupation?: string;
  @IsOptional() @IsString() reference?: string;
  /** Admin-chosen portal password (no auto-generation). */
  @IsString() @MinLength(8) @MaxLength(72) password: string;
}

export class FranchiseeSelectorDto {
  @IsIn(["existing", "new"])
  mode: "existing" | "new";

  @IsOptional()
  @IsInt()
  franchiseeId?: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => NewFranchiseeIdentityDto)
  newFranchisee?: NewFranchiseeIdentityDto;
}

export class FranchiseInputDto {
  @IsString() @IsNotEmpty() name: string;
  @IsEnum(FranchiseType) type: FranchiseType;
  @IsString() @IsNotEmpty() city: string;
  @IsString() @IsNotEmpty() state: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() pincode?: string;
  /**
   * Whether the franchise kit is already dispatched for this existing franchise.
   * Applies to the primary (NEW_FRANCHISE) agreement. Defaults to true — existing
   * franchises usually already have their kit; setting it does NOT generate a kit
   * order. When false, the franchisee can't re-order kit items until an admin
   * dispatches the kit.
   */
  @IsOptional() @IsBoolean() materialsDispatched?: boolean;
}

export class SetupExistingFranchiseDto {
  @ValidateNested()
  @Type(() => FranchiseeSelectorDto)
  franchisee: FranchiseeSelectorDto;

  @ValidateNested()
  @Type(() => FranchiseInputDto)
  franchise: FranchiseInputDto;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ProgramSetupDto)
  programs: ProgramSetupDto[];
}

export interface SetupExistingFranchiseResult {
  franchiseeId: number;
  franchiseId: string;
  franchiseCode: string;
  agreementIds: number[];
  receivablePlanIds: number[];
}
