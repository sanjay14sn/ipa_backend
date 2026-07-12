import { IsDateString, IsIn, IsInt, IsOptional, Min } from "class-validator";
import { Type } from "class-transformer";
import type { UnpaidItemsPolicy } from "@shared/enums/domain.enums";

/**
 * Admin-supplied terms for renewing a CI agreement. No re-signing (product
 * decision): a NEW agreement row is created ACTIVE with the predecessor's
 * signatories carried forward (inherited_from_agreement_id); a live
 * predecessor flips to SUPERSEDED in the same transaction.
 */
export class RenewCiAgreementDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  tenure: number;

  /** Date the new tenure counts from; expiresAt = effectiveDate + tenure. */
  @IsDateString()
  effectiveDate: string;

  /** What happens to unpaid training-fee items on the predecessor's plan (default carry). */
  @IsOptional()
  @IsIn(["carry", "cancel"])
  unpaidItemsPolicy?: UnpaidItemsPolicy;
}
