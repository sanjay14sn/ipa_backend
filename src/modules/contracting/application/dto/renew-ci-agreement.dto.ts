import { IsDateString, IsInt, Min } from "class-validator";
import { Type } from "class-transformer";

/**
 * Admin-supplied terms for renewing (extending) an Expired CI agreement.
 * No re-signing: the same agreement is bumped back to Valid with a fresh
 * expiry = effectiveDate + tenure months. The renewal is recorded in
 * metadata.renewals for audit.
 */
export class RenewCiAgreementDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  tenure: number;

  /** Date the new tenure counts from; expiresAt = effectiveDate + tenure. */
  @IsDateString()
  effectiveDate: string;
}
