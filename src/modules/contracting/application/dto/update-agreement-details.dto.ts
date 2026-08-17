import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from "class-validator";
import { Type } from "class-transformer";

/**
 * Admin edit of an agreement. Staff admins: only while unsigned (DRAFT, or
 * APPROVED before any required signature). Superadmin: any lifecycle point
 * except SUPERSEDED/VOID, including the lifecycle dates below. Sparse PATCH:
 * absent fields keep their current value. Issued identity (kind, origin,
 * franchise/franchisee pointers, programId, referenceCode) is deliberately
 * not editable; the entity enforces the gates.
 */
export class UpdateAgreementDetailsDto {
  @IsOptional() @IsString() @IsNotEmpty() title?: string;
  /** Blankable — an empty string clears the notes. */
  @IsOptional() @IsString() notes?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  tenure?: number;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) franchiseFee?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) monthlyFee?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) royalty?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) materialCost?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) kitCost?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) ciShare?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) franchiseShare?: number;

  @IsOptional() @IsBoolean() gstFranchiseFee?: boolean;
  @IsOptional() @IsBoolean() gstRoyalty?: boolean;
  @IsOptional() @IsBoolean() gstMaterialCost?: boolean;

  @IsOptional() @IsBoolean() installment?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  installmentMonths?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  downPayment?: number;

  // ── lifecycle dates: superadmin only (entity rejects them otherwise) ──────

  /** Rewrites the franchisee's captured signing date; agreement must be signed. */
  @IsOptional() @IsDateString() signedAt?: string;
  /** Adjustable once the agreement has entered force. */
  @IsOptional() @IsDateString() activatedAt?: string;
  /** Explicit expiry; when absent, a signedAt/tenure change re-derives it. */
  @IsOptional() @IsDateString() expiresAt?: string;
}
